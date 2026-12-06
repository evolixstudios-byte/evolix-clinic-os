import express from "express";
import { rateLimit } from "express-rate-limit";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { tokenHash } from "./app.js";
import { requireCondition as check } from "./validation.js";

const checkoutTTL = 86_400;
const providerId = /^sub_[a-zA-Z0-9]+$/;
const providerPlan = /^plan_[a-zA-Z0-9]+$/;
const checkoutHosts = new Set(["rzp.io", "razorpay.com", "www.razorpay.com"]);
const charge = z.object({
  event: z.literal("subscription.charged"),
  payload: z.object({
    subscription: z.object({ entity: z.object({
      id: z.string().regex(providerId),
      plan_id: z.string().regex(providerPlan),
      current_end: z.number().int().positive(),
      paid_count: z.number().int().positive(),
    }) }),
    payment: z.object({ entity: z.object({ status: z.literal("captured") }) }),
  }),
});

export function clinicSubscriptions({ db, environment, config, find, hasOwner, audit, clinicInput, pageFile, fetchProvider = fetch }) {
  const key = environment.RAZORPAY_KEY_ID;
  const secret = environment.RAZORPAY_KEY_SECRET;
  const webhookSecret = environment.RAZORPAY_WEBHOOK_SECRET;
  const planId = environment.RAZORPAY_PLAN_ID || "";
  const cycles = Number(environment.RAZORPAY_BILLING_CYCLES || 12);
  if ([key, secret, webhookSecret, planId].some(Boolean) &&
      !(key && secret && webhookSecret && providerPlan.test(planId) && Number.isInteger(cycles) && cycles >= 1 && cycles <= 120))
    throw new Error("Configure the Razorpay key, secret, subscription plan, webhook secret and billing cycles together.");
  if (key && !(config.publicOrigin && environment.CLINIC_SITE_BASE_DOMAIN))
    throw new Error("Configure the platform origin and clinic website base domain before enabling paid signup.");
  const enabled = !!key;
  const cookie = config.production ? "__Host-evolix_signup" : "evolix_signup";
  db.exec(
    "CREATE TABLE IF NOT EXISTS clinic_signups (slug TEXT PRIMARY KEY, name TEXT NOT NULL, session_hash TEXT UNIQUE NOT NULL, plan_id TEXT NOT NULL, provider_id TEXT UNIQUE, checkout TEXT NOT NULL DEFAULT '', expires INTEGER NOT NULL, paid_until INTEGER NOT NULL DEFAULT 0);" +
    "CREATE TABLE IF NOT EXISTS clinic_billing_events (id TEXT PRIMARY KEY);",
  );
  const signup = db.prepare("SELECT * FROM clinic_signups WHERE slug=?");
  const bySession = db.prepare("SELECT * FROM clinic_signups WHERE session_hash=?");
  const bySub = db.prepare("SELECT * FROM clinic_signups WHERE provider_id=?");
  const paid = (row) => (row?.paid_until || 0) > Date.now();
  const status = (slug) => {
    const row = signup.get(slug);
    return row ? { active: paid(row), paidUntil: row.paid_until || null } : null;
  };
  async function request(path, body) {
    let response;
    try {
      response = await fetchProvider("https://api.razorpay.com/v1/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
          ...(body ? { "content-type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      check(false, "The payment provider is unavailable. Please try again.", 502);
    }
    check(response.ok, "The payment provider could not complete the request.", 502);
    return response.json();
  }
  let cachedPlan;
  async function plan() {
    if (cachedPlan?.expires > Date.now()) return cachedPlan.value;
    const remote = await request("plans/" + planId);
    check(remote?.id === planId && remote.item?.currency === "INR" && Number.isInteger(remote.item.amount) && remote.item.amount > 0 &&
      Number.isInteger(remote.interval) && remote.interval > 0 && ["daily", "weekly", "monthly", "quarterly", "yearly"].includes(remote.period),
      "The clinic subscription plan is unavailable.", 502);
    const value = { name: remote.item.name || "Clinic website", amount: remote.item.amount, period: remote.period, interval: remote.interval, cycles };
    cachedPlan = { value, expires: Date.now() + 60_000 };
    return value;
  }
  function sessionRow(req) {
    const raw = req.get("Cookie")?.split(";").map((part) => part.trim()).find((part) => part.startsWith(cookie + "="))?.slice(cookie.length + 1);
    return raw && /^[a-f0-9]{64}$/.test(raw) ? bySession.get(tokenHash(raw)) : null;
  }
  function response(row) {
    if (!row) return null;
    const tenant = find(row.slug);
    const canResume = row.expires > Date.now() && !row.paid_until;
    return {
      slug: row.slug,
      name: row.name,
      checkoutUrl: canResume ? row.checkout : "",
      state: tenant ? (paid(row) ? "ready" : "expired") : canResume ? "awaiting-payment" : "expired",
      hasOwner: tenant ? hasOwner(tenant) : false,
      siteUrl: tenant ? "/c/" + row.slug + "/" : "",
    };
  }
  function install(app, availableSlug) {
    const routes = express.Router();
    routes.use((req, res, next) => {
      res.set({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      });
      if (req.method === "POST") {
        const origin = req.get("Origin");
        check((!origin || origin === (config.publicOrigin || req.protocol + "://" + req.get("Host"))) &&
          req.get("Sec-Fetch-Site") !== "cross-site", "Use the Evolix signup page.", 403);
        check(req.is("application/json"), "Use application/json.", 415);
      }
      next();
    });
    routes.use("/api", rateLimit({ windowMs: 60_000, limit: 45, standardHeaders: "draft-8", legacyHeaders: false }), express.json({ limit: "10kb" }));
    routes.get("/", (_req, res) => res.sendFile(pageFile));
    routes.get("/api/state", async (req, res) => {
      const row = sessionRow(req);
      res.json({ plan: enabled && !row ? await plan() : null, signup: response(row) });
    });
    const startLimit = rateLimit({ windowMs: 60 * 60_000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false });
    routes.post("/api/start", startLimit, async (req, res) => {
      check(enabled, "Online subscriptions are not configured.", 503);
      const data = clinicInput.parse(req.body);
      await plan();
      const previous = sessionRow(req);
      if (previous?.slug === data.slug && (previous.expires > Date.now() || previous.paid_until))
        return res.json(response(previous));
      check(availableSlug(data.slug) && !find(data.slug), "This website address is already in use.", 409);
      const reservation = signup.get(data.slug);
      if (reservation) {
        check(!reservation.paid_until && reservation.provider_id && reservation.expires <= Date.now(), "This website address is already in use.", 409);
        const old = await request("subscriptions/" + reservation.provider_id);
        check(old.id === reservation.provider_id && old.paid_count === 0 &&
          ["expired", "cancelled"].includes(old.status), "This website address is already in use.", 409);
        const result = db.prepare("DELETE FROM clinic_signups WHERE slug=? AND session_hash=? AND paid_until=0").run(data.slug, reservation.session_hash);
        check(result.changes === 1, "This website address is already in use.", 409);
      }
      const browserKey = randomBytes(32).toString("hex");
      const expires = Math.floor(Date.now() / 1000) + checkoutTTL;
      db.prepare("INSERT INTO clinic_signups(slug,name,session_hash,plan_id,expires) VALUES(?,?,?,?,?)").run(
        data.slug, data.name, tokenHash(browserKey), planId, expires * 1000,
      );
      try {
        const created = await request("subscriptions", { plan_id: planId, total_count: cycles, quantity: 1, customer_notify: false, expire_by: expires, notes: { evolix_clinic: data.slug } });
        const url = new URL(created.short_url);
        check(providerId.test(created.id || "") && url.protocol === "https:" && checkoutHosts.has(url.hostname) &&
          !url.username && !url.password && !url.port, "The payment page could not be opened.", 502);
        db.prepare("UPDATE clinic_signups SET provider_id=?,checkout=? WHERE slug=?").run(created.id, url.href, data.slug);
      } catch (error) {
        db.prepare("DELETE FROM clinic_signups WHERE slug=? AND provider_id IS NULL").run(data.slug);
        throw error;
      }
      res.cookie(cookie, browserKey, { httpOnly: true, sameSite: "lax", secure: config.production, path: "/", maxAge: 7 * 24 * 60 * 60 * 1000 });
      res.status(201).json(response(signup.get(data.slug)));
    });
    routes.post("/api/owner-code", startLimit, (req, res) => {
      const row = sessionRow(req);
      const tenant = row && find(row.slug);
      check(paid(row) && tenant?.active, "Complete the clinic subscription first.", 403);
      check(!hasOwner(tenant), "The clinic already has an owner. Sign in to manage it.", 409);
      const code = randomBytes(24).toString("hex");
      db.prepare("UPDATE tenants SET setup_hash=? WHERE slug=?").run(tokenHash(code), row.slug);
      res.json({ url: "/c/" + row.slug + "/#roles", code });
    });
    app.use("/subscribe", routes);
    app.post("/webhooks/razorpay/subscriptions", express.raw({ type: "application/json", limit: "80kb" }), (req, res) => {
      if (!enabled) return res.sendStatus(404);
      const signature = req.get("X-Razorpay-Signature") || "";
      check(Buffer.isBuffer(req.body) && /^[a-f0-9]{64}$/i.test(signature), "Invalid payment signature.", 401);
      const mac = createHmac("sha256", webhookSecret).update(req.body).digest();
      check(timingSafeEqual(mac, Buffer.from(signature, "hex")), "Invalid payment signature.", 401);
      let data;
      try {
        data = JSON.parse(req.body.toString("utf8"));
      } catch {
        return res.sendStatus(400);
      }
      if (data?.event !== "subscription.charged") return res.sendStatus(204);
      const parsed = charge.safeParse(data);
      if (!parsed.success) return res.sendStatus(422);
      const event = req.get("X-Razorpay-Event-Id") || "";
      check(/^[\w-]{1,150}$/.test(event), "Missing payment event identifier.", 400);
      if (db.prepare("SELECT 1 FROM clinic_billing_events WHERE id=?").get(event)) return res.sendStatus(204);
      const provider = parsed.data.payload.subscription.entity;
      const row = bySub.get(provider.id);
      if (!row || row.plan_id !== provider.plan_id) return res.sendStatus(204);
      db.exec("BEGIN IMMEDIATE");
      try {
        const recorded = db.prepare("INSERT OR IGNORE INTO clinic_billing_events VALUES(?)").run(event);
        if (recorded.changes) {
          db.prepare("UPDATE clinic_signups SET paid_until=max(paid_until,?) WHERE slug=?").run(provider.current_end * 1000, row.slug);
          if (!find(row.slug)) {
            db.prepare("INSERT INTO tenants(slug,name,setup_hash,created) VALUES(?,?,?,?)").run(
              row.slug, row.name, tokenHash(randomBytes(24).toString("hex")), new Date().toISOString(),
            );
            audit("subscription", "Provisioned clinic " + row.slug);
          }
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      res.sendStatus(204);
    });
  }
  function hasReservation(slug) {
    return !!signup.get(slug);
  }
  return { install, status, hasReservation, canPublish: (slug) => status(slug)?.active ?? true };
}

