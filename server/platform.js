import express from "express";
import { rateLimit } from "express-rate-limit";
import { z, ZodError } from "zod";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync } from "node:fs";
import {
  createClinic,
  hashPassword,
  verifyPassword,
  tokenHash,
} from "./app.js";
import { readConfig } from "./config.js";
import { createEncryptedBackup } from "./backups.js";
import { clinicHosting, siteHostname } from "./hosting.js";
import { clinicSubscriptions } from "./subscriptions.js";
import {
  account,
  credentials,
  HttpError,
  requireCondition as check,
} from "./validation.js";

const publicFiles = fileURLToPath(new URL("../public", import.meta.url));
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const clinicInput = z.object({
  slug: z.string().trim().toLowerCase().min(3).max(45).regex(slugPattern),
  name: z.string().trim().min(2).max(120),
});
const adminInput = account.omit({ role: true });
const adminCookie = (production) =>
  production ? "__Host-evolix_platform" : "evolix_platform";
const profiles = {
  "dr-shabbir": {
    slug: "dr-shabbir",
    name: "Badshah Clinic",
    previousName: "Dr. Shabbir Clinic",
    settings: {
      doctor: "Dr. Shabbir",
      portrait: "/images/dr-shabbir.png",
      qualification: "MBBS",
      heroImage: "/images/badshah-clinic-hero.webp",
      disableOnlineBooking: true,
      fee: 0,
      room: "1",
    },
  },
};
const timestamp = () => new Date().toISOString();

export function createPlatform({
  defaultDatabase = resolve("./data/clinic.sqlite"),
  environment = process.env,
  resolveSiteTxt,
  fetchBilling,
} = {}) {
  const config = readConfig(environment);
  const profileName = environment.CLINIC_PROFILE;
  if (profileName && !Object.hasOwn(profiles, profileName)) throw Error("Unknown clinic profile.");
  const profile = profiles[profileName];
  const defaultSlug = profile?.slug || "city-care";
  if (profile && config.setupToken.length < 32) throw Error("A SETUP_TOKEN of at least 32 characters is required for the dedicated clinic.");
  const providerKeys =
    /^(?:WHATSAPP_(?:GRAPH_VERSION|PHONE_ID|TOKEN|APP_SECRET|VERIFY_TOKEN|TEMPLATE_[A-Z_]+)|TWILIO_AUTH_TOKEN|RECEPTION_TRANSFER_NUMBER)$/;
  const providerFile = environment.TENANT_CHANNELS_FILE;
  const channelsByClinic = providerFile
    ? z
        .record(
          z.string().regex(slugPattern),
          z.record(z.string().regex(providerKeys), z.string().max(4000)),
        )
        .parse(JSON.parse(readFileSync(providerFile, "utf8")))
    : {};
  const root = dirname(resolve(defaultDatabase));
  mkdirSync(join(root, "clinics"), { recursive: true });
  const db = new DatabaseSync(join(root, "platform.sqlite"));
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS tenants (slug TEXT PRIMARY KEY, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, setup_hash TEXT NOT NULL DEFAULT '', created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS administrators (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, administrator TEXT NOT NULL REFERENCES administrators(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, actor TEXT NOT NULL, event TEXT NOT NULL, at TEXT NOT NULL);
  `);
  if (profile && !db.prepare("SELECT 1 FROM tenants WHERE slug=?").get(defaultSlug) && db.prepare("SELECT 1 FROM tenants LIMIT 1").get()) {
    db.close();
    throw Error("Use a separate database directory for the dedicated clinic.");
  }
  db.prepare(
    "INSERT OR IGNORE INTO tenants(slug,name,setup_hash,created) VALUES(?,?,?,?)",
  ).run(
    defaultSlug,
    profile?.name || "City Care Clinic",
    profile ? "" : tokenHash(randomBytes(24).toString("hex")),
    timestamp(),
  );
  if (profile) db.prepare("UPDATE tenants SET name=? WHERE slug=? AND name=?")
    .run(profile.name, profile.slug, profile.previousName);
  const app = express(),
    admin = express.Router(),
    mounted = new Map();
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);
  const find = (slug) =>
    db.prepare("SELECT * FROM tenants WHERE slug=?").get(slug);
  const findAdmin = () =>
    db.prepare("SELECT id FROM administrators LIMIT 1").get();
  const audit = (actor, event) =>
    db
      .prepare("INSERT INTO audit(actor,event,at) VALUES(?,?,?)")
      .run(actor, event, timestamp());
  const subscriptions = clinicSubscriptions({
    db, environment, config, find, audit, clinicInput,
    hasOwner: (tenant) => useClinic(tenant).provisioningStatus().hasOwner,
    pageFile: join(publicFiles, "subscribe.html"),
    fetchProvider: fetchBilling,
  });
  const hosting = clinicHosting({
    db, environment, find, audit, subscription: subscriptions,
    centralOrigin: config.publicOrigin, txt: resolveSiteTxt,
  });
  function useClinic(tenant) {
    if (!mounted.has(tenant.slug)) {
      const isDefault = tenant.slug === defaultSlug;
      const path = isDefault
        ? defaultDatabase
        : join(root, "clinics", "clinic-" + tenant.slug + ".sqlite");
      const scopedEnv = isDefault
        ? { ...environment }
        : Object.fromEntries(
            Object.entries(environment).filter(
              ([key]) => !providerKeys.test(key),
            ),
          );
      Object.assign(
        scopedEnv,
        Object.hasOwn(channelsByClinic, tenant.slug)
          ? channelsByClinic[tenant.slug]
          : {},
      );
      scopedEnv.BACKUP_DIRECTORY = join(
        resolve(config.backupDirectory),
        tenant.slug,
      );
      mounted.set(
        tenant.slug,
        createClinic({
          dbPath: path,
          environment: scopedEnv,
          clinicName: tenant.name,
          clinicProfile: isDefault ? profile?.settings : undefined,
          previousClinicName: isDefault ? profile?.previousName : undefined,
          cookieSuffix: "_" + tenant.slug,
          allowTour: false,
          websiteHosting: hosting,
          clinicSlug: tenant.slug,
          clinicBase: "/c/" + tenant.slug,
          setupTokenDigest: () =>
            find(tenant.slug).setup_hash ||
            (config.setupToken ? tokenHash(config.setupToken) : ""),
        }),
      );
    }
    return mounted.get(tenant.slug);
  }
  function clinicRecord(t) {
    const { hasOwner, activeStaff } = useClinic(t).provisioningStatus();
    return {
      slug: t.slug,
      name: t.name,
      active: !!t.active,
      hasOwner,
      activeStaff,
      created: t.created,
      url: "/c/" + t.slug + "/",
      website: hosting.details(t.slug).subdomain,
      subscription: subscriptions.status(t.slug),
    };
  }
  function openSession(res, user) {
    const key = randomBytes(32).toString("hex"),
      duration = 8 * 60 * 60 * 1000;
    db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
      tokenHash(key),
      user.id,
      Date.now() + duration,
    );
    res.cookie(adminCookie(config.production), key, {
      httpOnly: true,
      sameSite: "strict",
      secure: config.production,
      path: "/",
      maxAge: duration,
    });
  }
  function newAdmin(d, password) {
    const user = { id: randomUUID(), name: d.name, username: d.username };
    db.prepare("INSERT INTO administrators VALUES(?,?,?,?)").run(
      user.id,
      user.name,
      user.username,
      password,
    );
    return user;
  }
  app.disable("x-powered-by");
  app.get("/healthz", (req, res) => res.json({ status: "ok" }));
  app.get("/internal/tls-allowed", (req, res) => {
    res.sendStatus(hosting.covered(hosting.resolveHost(req.query.domain)) ? 204 : 404);
  });
  const canonicalHost = config.publicOrigin ? new URL(config.publicOrigin).host : "";
  const publicReads = new Set(["/", "/api/status", "/api/public", "/api/availability", "/styles.css", "/redesign.css", "/evolix-theme.css", "/stitch-workspaces.css", "/badshah-website.css", "/favicon.svg", "/views.js", "/experience.js", "/operations.js", "/app.js", "/fonts/plus-jakarta-sans.ttf", "/fonts/Inter.ttf", "/fonts/SourceCodePro.ttf", "/images/evolix-clinic-reception.webp", "/images/dr-shabbir.png", "/images/badshah-clinic-hero.webp"]);
  const publicWrites = new Set(["/api/book", "/api/portal/access", "/api/kiosk/checkin"]);
  if (environment.LAN_PREVIEW_ONLY === "1") app.use((req, res, next) => {
    const address = req.socket.remoteAddress;
    if (address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1") return next();
    if (!["GET", "HEAD"].includes(req.method)) return res.sendStatus(403);
    const prefix = "/c/" + defaultSlug;
    const page = req.path === prefix ? "/" : req.path.startsWith(prefix + "/") ? req.path.slice(prefix.length) : "";
    if (page && page !== "/api/availability" && publicReads.has(page)) {
      req.clinicSite = { preview: true };
      return next();
    }
    if (req.path === "/" || (publicReads.has(req.path) && !req.path.startsWith("/api/"))) return next();
    return res.sendStatus(403);
  });
  if (canonicalHost) app.use((req, res, next) => {
    const host = (req.get("Host") || "").toLowerCase();
    if (host === canonicalHost) return next();
    const domain = siteHostname(host.split(":")[0]);
    const tenant = hosting.resolveHost(domain);
    if (!tenant) return res.sendStatus(404);
    if (!hosting.covered(tenant)) return res.status(503).json({ error: "This clinic website is unavailable." });
    const allowed = ["GET", "HEAD"].includes(req.method) ? publicReads : req.method === "POST" ? publicWrites : null;
    if (!allowed?.has(req.path)) return res.sendStatus(404);
    req.clinicSite = {
      origin: (config.production ? "https://" : req.protocol + "://") + host,
      staffUrl: hosting.staffUrl(tenant.slug),
    };
    return useClinic(tenant).app(req, res, next);
  });
  subscriptions.install(app, hosting.labelAllowed);
  app.use(
    "/admin",
    (req, res, next) => {
      res.set({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
      });
      if (config.production)
        res.set("Strict-Transport-Security", "max-age=31536000");
      if (req.method === "POST") {
        const origin = req.get("Origin");
        check(
          (!origin ||
            origin ===
              (config.publicOrigin ||
                req.protocol + "://" + req.get("Host"))) &&
            req.get("Sec-Fetch-Site") !== "cross-site",
          "Requests must come from the admin site.",
          403,
        );
        check(req.is("application/json"), "Use application/json.", 415);
      }
      next();
    },
    admin,
  );
  admin.get("/", (req, res) =>
    res.sendFile(join(publicFiles, "platform.html")),
  );
  admin.use(
    "/api",
    rateLimit({
      windowMs: 60_000,
      limit: 90,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Please try again in a minute." },
    }),
    express.json({ limit: "20kb" }),
    (req, res, next) => {
      const prefix = adminCookie(config.production) + "=";
      const token = req
        .get("Cookie")
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(prefix))
        ?.slice(prefix.length);
      if (token && /^[a-f0-9]{64}$/.test(token)) {
        req.platformSession = tokenHash(token);
        req.platformUser = db
          .prepare(
            "SELECT a.id,a.name,a.username FROM sessions s JOIN administrators a ON a.id=s.administrator WHERE s.hash=? AND s.expires>?",
          )
          .get(req.platformSession, Date.now());
      }
      next();
    },
  );
  const authenticated = (req, res, next) => {
    check(req.platformUser, "Sign in as a platform administrator.", 401);
    next();
  };
  const throttle = rateLimit({
    windowMs: 15 * 60_000,
    limit: 12,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many attempts. Try again later." },
  });
  admin.get("/api/status", (req, res) =>
    res.json({
      user: req.platformUser || null,
      setupRequired: !findAdmin(),
      setupTokenRequired: !!config.setupToken,
    }),
  );
  admin.post("/api/setup", throttle, async (req, res) => {
    check(!findAdmin(), "Platform administrator setup is complete.");
    if (config.setupToken)
      check(
        timingSafeEqual(
          Buffer.from(
            tokenHash(
              typeof req.body?.setupToken === "string"
                ? req.body.setupToken
                : "",
            ),
          ),
          Buffer.from(tokenHash(config.setupToken)),
        ),
        "A valid platform setup token is required.",
        403,
      );
    const d = adminInput.parse(req.body),
      pass = await hashPassword(d.password);
    check(!findAdmin(), "Platform administrator setup is complete.");
    const user = newAdmin(d, pass);
    audit(user.username, "Platform administrator initialized");
    openSession(res, user);
    res.status(201).json({ user });
  });
  admin.post("/api/login", throttle, async (req, res) => {
    const d = credentials.parse(req.body),
      user = db
        .prepare("SELECT * FROM administrators WHERE username=?")
        .get(d.username);
    const valid = await verifyPassword(
      d.password,
      user?.password || "0".repeat(32) + ":" + "0".repeat(128),
    );
    check(user && valid, "Username or password is incorrect.", 401);
    openSession(res, user);
    audit(user.username, "Signed in to platform");
    res.json({
      user: { id: user.id, name: user.name, username: user.username },
    });
  });
  admin.post("/api/logout", authenticated, (req, res) => {
    db.prepare("DELETE FROM sessions WHERE hash=?").run(req.platformSession);
    res.clearCookie(adminCookie(config.production), {
      httpOnly: true,
      sameSite: "strict",
      secure: config.production,
      path: "/",
    });
    res.json({ ok: true });
  });
  admin.get("/api/clinics", authenticated, (req, res) =>
    res.json(
      db
        .prepare("SELECT * FROM tenants ORDER BY created,slug")
        .all()
        .map(clinicRecord),
    ),
  );
  admin.get("/api/audit", authenticated, (req, res) =>
    res.json(
      db
        .prepare("SELECT actor,event,at FROM audit ORDER BY id DESC LIMIT 30")
        .all(),
    ),
  );
  admin.post("/api/clinics", authenticated, (req, res) => {
    const d = clinicInput.parse(req.body);
    check(hosting.labelAllowed(d.slug) && !find(d.slug) && !subscriptions.hasReservation(d.slug), "This clinic address is already in use.");
    const token = randomBytes(24).toString("hex");
    db.prepare(
      "INSERT INTO tenants(slug,name,setup_hash,created) VALUES(?,?,?,?)",
    ).run(d.slug, d.name, tokenHash(token), timestamp());
    audit(req.platformUser.username, "Created clinic " + d.slug);
    res.status(201).json({ ...clinicRecord(find(d.slug)), setupToken: token });
  });
  admin.post("/api/clinics/:slug/setup-token", authenticated, (req, res) => {
    const t = find(req.params.slug);
    check(t, "Clinic not found.", 404);
    check(
      !useClinic(t).provisioningStatus().hasOwner,
      "This clinic already has an owner.",
    );
    const token = randomBytes(24).toString("hex");
    db.prepare("UPDATE tenants SET setup_hash=? WHERE slug=?").run(
      tokenHash(token),
      t.slug,
    );
    audit(req.platformUser.username, "Renewed owner setup token for " + t.slug);
    res.json({ url: "/c/" + t.slug + "/#roles", setupToken: token });
  });
  admin.post("/api/clinics/:slug/status", authenticated, (req, res) => {
    const d = z.object({ active: z.boolean() }).parse(req.body),
      t = find(req.params.slug);
    check(t, "Clinic not found.", 404);
    db.prepare("UPDATE tenants SET active=? WHERE slug=?").run(
      Number(d.active),
      t.slug,
    );
    if (!d.active) useClinic(t).revokeSessions();
    audit(
      req.platformUser.username,
      (d.active ? "Activated " : "Suspended ") + "clinic " + t.slug,
    );
    res.json(clinicRecord(find(t.slug)));
  });
  admin.use("/api", (req, res) =>
    res.status(404).json({ error: "Platform API route not found." }),
  );

  app.get("/", (req, res) => res.redirect(302, "/c/" + defaultSlug + "/"));
  app.use("/c/:slug", (req, res, next) => {
    const t = find(req.params.slug);
    if (!t) return res.status(404).json({ error: "Clinic not found." });
    if (!t.active)
      return res
        .status(503)
        .json({ error: "This clinic workspace is suspended." });
    if (!subscriptions.canPublish(t.slug) && (req.path === "/api/book" || req.path === "/api/availability"))
      return res.status(503).json({ error: "Online booking is unavailable for this clinic." });
    return useClinic(t).app(req, res, next);
  });
  // Maintain existing provider callback URLs for the first clinic.
  app.use((req, res, next) =>
    req.path.startsWith("/webhooks/") && find(defaultSlug).active
      ? useClinic(find(defaultSlug)).app(req, res, next)
      : next(),
  );
  app.use(express.static(publicFiles, { index: false }));
  app.use((err, req, res, next) => {
    if (err instanceof HttpError)
      return res.status(err.status).json({ error: err.message });
    if (err instanceof ZodError)
      return res
        .status(400)
        .json({
          error: err.issues
            .map((e) => e.path.join(".") + ": " + e.message)
            .join(". "),
        });
    if (err.type === "entity.too.large")
      return res.status(413).json({ error: "Request is too large." });
    if (err instanceof SyntaxError && "body" in err)
      return res.status(400).json({ error: "The JSON request is invalid." });
    console.error("Platform request failed:", err.code || err.name);
    res.status(500).json({ error: "Unable to complete this request." });
  });
  return {
    app,
    config,
    close() {
      for (const clinic of mounted.values()) clinic.close();
      db.close();
    },
    async backup() {
      await createEncryptedBackup(
        db,
        join(config.backupDirectory, "platform"),
        config.backupKey,
      );
      for (const t of db.prepare("SELECT * FROM tenants").all())
        await useClinic(t).backup();
    },
    async deliverNotifications() {
      const slugs = new Set([defaultSlug, ...Object.keys(channelsByClinic)]);
      await Promise.all(
        [...slugs].map((slug) => {
          const t = find(slug);
          return t?.active ? useClinic(t).deliverNotifications() : null;
        }),
      );
    },
  };
}
