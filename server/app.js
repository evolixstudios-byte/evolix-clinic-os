import express from "express";
import { rateLimit } from "express-rate-limit";
import { z, ZodError } from "zod";
import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./database.js";
import {
  account,
  setup,
  credentials,
  date,
  HttpError,
  requireCondition as check,
  today,
} from "./validation.js";
import {
  permissions,
  book,
  submitForm,
  performAction,
  projectState,
  publicState,
} from "./workflow.js";
import { demoData } from "./demo.js";
import { tourRouter } from "./tour.js";
import { availableSlots } from "./appointments.js";
import { readConfig } from "./config.js";
import { createEncryptedBackup } from "./backups.js";
import { installPortal } from "./portal.js";
import { channels } from "./channels.js";

const derive = promisify(scrypt);
export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return (
    salt + ":" + Buffer.from(await derive(password, salt, 64)).toString("hex")
  );
}
export async function verifyPassword(password, hash) {
  const [salt, expected] = hash.split(":");
  return timingSafeEqual(
    Buffer.from(await derive(password, salt, 64)),
    Buffer.from(expected, "hex"),
  );
}
export const tokenHash = (value) =>
  createHash("sha256").update(value).digest("hex");
const safeUser = ({ id, name, username, role, active }) => ({
  id,
  name,
  username,
  role,
  active: !!active,
});
export function createClinic({
  dbPath = "./data/clinic.sqlite",
  environment = process.env,
  clinicName,
  clinicProfile,
  previousClinicName,
  cookieSuffix = "",
  setupTokenDigest,
  allowTour = true,
  clinicBase = "",
  websiteHosting,
  clinicSlug,
} = {}) {
  const config = readConfig(environment);
  const store = openDatabase(dbPath),
    { db } = store,
    app = express();
  const production = config.production;
  const cookieName =
    (production ? "__Host-evolix_session" : "evolix_session") + cookieSuffix;
  const setupDigest = () =>
    setupTokenDigest
      ? setupTokenDigest()
      : config.setupToken && tokenHash(config.setupToken);
  if (clinicName) {
    const saved = store.read().settings;
    const firstSetup = saved.clinic === "City Care Clinic" && !db.prepare("SELECT 1 FROM users LIMIT 1").get();
    if (firstSetup || saved.clinic === previousClinicName)
      db.prepare("UPDATE metadata SET data=? WHERE key='settings'").run(
        JSON.stringify(firstSetup ? { ...saved, ...clinicProfile, clinic: clinicName } : { ...clinicProfile, ...saved, clinic: clinicName }),
      );
  }
  if (config.trustProxy) app.set("trust proxy", config.trustProxy);
  // A tenant router is built once when its clinic is provisioned.
  const throttle = (options) =>
    rateLimit({ ...options, validate: { creationStack: !cookieSuffix } });
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "same-origin",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    });
    // The retained prototype uses inline style attributes; scripts remain external under CSP.
    if (production) res.set("Strict-Transport-Security", "max-age=31536000");
    if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const origin = req.get("origin");
      if (
        (origin &&
          origin !==
              (req.clinicSite?.origin || config.publicOrigin || `${req.protocol}://${req.get("host")}`)) ||
        req.get("sec-fetch-site") === "cross-site"
      )
        return res
          .status(403)
          .json({ error: "Cross-origin requests are not allowed." });
      if (
        !req.is("application/json") &&
        !(
          req.path === "/webhooks/voice" &&
          req.is("application/x-www-form-urlencoded")
        )
      )
        return res.status(415).json({ error: "Use application/json." });
    }
    next();
  });
  const integration = channels(
    app,
    store,
    environment,
    config.publicOrigin,
    fetch,
    clinicBase,
  );
  app.use(
    "/api",
    throttle({
      windowMs: 60000,
      limit: 300,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: "Too many requests. Please try again in a minute." },
    }),
  );
  const loginLimit = throttle({
    windowMs: 15 * 60000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many failed sign-in attempts. Please try later." },
  });
  const bookingLimit = throttle({
    windowMs: 15 * 60000,
    limit: 15,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many booking requests. Please try later." },
  });
  app.use(express.json({ limit: "800kb" }));
  app.use("/api", (req, res, next) => {
    const raw = req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(cookieName + "="))
      ?.slice(cookieName.length + 1);
    if (raw && /^[a-f0-9]{64}$/.test(raw)) {
      req.sessionHash = tokenHash(raw);
      req.user = db
        .prepare(
          "SELECT u.* FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>? AND u.active=1",
        )
        .get(req.sessionHash, Date.now());
    }
    next();
  });
  function session(res, user) {
    const token = randomBytes(32).toString("hex");
    db.prepare("DELETE FROM sessions WHERE expires<?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(
      tokenHash(token),
      user.id,
      Date.now() + 12 * 60 * 60000,
    );
    res.cookie(cookieName, token, {
      httpOnly: true,
      sameSite: "strict",
      secure: production,
      maxAge: 12 * 60 * 60000,
      path: "/",
    });
  }
  function auth(req, res, next) {
    if (!req.user) return res.status(401).json({ error: "Please sign in." });
    next();
  }
  function owner(req, res, next) {
    if (req.user.role !== "owner")
      return res
        .status(403)
        .json({ error: "Only the clinic owner can manage staff." });
    next();
  }
  websiteHosting?.ownerRoutes(app, clinicSlug, auth, owner);
  app.get("/api/status", (req, res) =>
    res.json({
      setupRequired: !db.prepare("SELECT id FROM users LIMIT 1").get(),
      setupTokenRequired: !req.clinicSite && !!setupDigest(),
      allowTour,
      websiteManagement: !!websiteHosting && !req.clinicSite,
      user: req.user && !req.clinicSite ? safeUser(req.user) : null,
    }),
  );
  app.post("/api/setup", loginLimit, async (req, res) => {
    const expected = setupDigest();
    if (expected)
      check(
        timingSafeEqual(
          Buffer.from(
            tokenHash(
              req.get("X-Setup-Token") ||
                (typeof req.body?.setupToken === "string"
                  ? req.body.setupToken
                  : ""),
            ),
          ),
          Buffer.from(expected),
        ),
        "A valid server setup token is required.",
        403,
      );
    check(
      !db.prepare("SELECT id FROM users LIMIT 1").get(),
      "The clinic has already been set up.",
      409,
    );
    const d = setup.parse(req.body),
      hash = await hashPassword(d.password);
    const user = {
      id: randomUUID(),
      name: d.name,
      username: d.username,
      role: "owner",
      active: 1,
    };
    store.transaction(() => {
      check(
        !db.prepare("SELECT id FROM users LIMIT 1").get(),
        "The clinic has already been set up.",
        409,
      );
      db.prepare(
        "INSERT INTO users(id,name,username,role,password_hash) VALUES (?,?,?,?,?)",
      ).run(user.id, user.name, user.username, user.role, hash);
      if (allowTour && d.demo) store.write(demoData());
      store.audit(
        "Clinic setup completed" +
          (allowTour && d.demo ? " with fictional sample data" : ""),
        user.username,
      );
    });
    session(res, user);
    res.status(201).json({ user: safeUser(user) });
  });
  app.post("/api/login", loginLimit, async (req, res) => {
    const d = credentials.parse(req.body),
      user = db
        .prepare("SELECT * FROM users WHERE username=? AND active=1")
        .get(d.username);
    const valid = await verifyPassword(
      d.password,
      user?.password_hash ||
        "00000000000000000000000000000000:" + "00".repeat(64),
    );
    check(user && valid, "Username or password is incorrect.", 401);
    session(res, user);
    store.audit("Signed in", user.username);
    res.json({ user: safeUser(user) });
  });
  app.post("/api/logout", (req, res) => {
    if (req.sessionHash)
      db.prepare("DELETE FROM sessions WHERE token_hash=?").run(
        req.sessionHash,
      );
    res.clearCookie(cookieName, {
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: production,
    });
    res.json({ ok: true });
  });
  app.post("/api/password", auth, loginLimit, async (req, res) => {
    const d = z
      .object({
        current: z.string().max(128),
        password: account.shape.password,
      })
      .parse(req.body);
    check(
      await verifyPassword(d.current, req.user.password_hash),
      "Current password is incorrect.",
      400,
    );
    const hash = await hashPassword(d.password);
    store.transaction(() => {
      db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
        hash,
        req.user.id,
      );
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(req.user.id);
      store.audit("Password changed", req.user.username);
    });
    session(res, req.user);
    res.json({ ok: true });
  });
  app.get("/api/state", auth, (req, res) =>
    res.json(projectState(store.read(), req.user)),
  );
  app.get("/api/staff", auth, owner, (req, res) =>
    res.json(
      db
        .prepare("SELECT id,name,username,role,active FROM users ORDER BY name")
        .all()
        .map(safeUser),
    ),
  );
  app.post("/api/staff", auth, owner, async (req, res) => {
    const d = account.parse(req.body),
      hash = await hashPassword(d.password),
      uid = randomUUID();
    store.transaction(() => {
      check(
        !db.prepare("SELECT id FROM users WHERE username=?").get(d.username),
        "Username is already in use.",
      );
      db.prepare(
        "INSERT INTO users(id,name,username,role,password_hash) VALUES (?,?,?,?,?)",
      ).run(uid, d.name, d.username, d.role, hash);
      store.audit(
        "Staff account created: " + d.username + " (" + d.role + ")",
        req.user.username,
      );
    });
    res.status(201).json({
      id: uid,
      name: d.name,
      username: d.username,
      role: d.role,
      active: true,
    });
  });
  app.patch("/api/staff/:id", auth, owner, async (req, res) => {
    const d = z
      .object({
        active: z.boolean().optional(),
        password: account.shape.password.optional(),
      })
      .refine((d) => d.active !== undefined || d.password !== undefined)
      .parse(req.body);
    const hash = d.password ? await hashPassword(d.password) : null;
    store.transaction(() => {
      const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.params.id);
      check(u, "Staff account not found.", 404);
      check(
        !(u.id === req.user.id && d.active === false),
        "You cannot disable your own account.",
        400,
      );
      if (d.active !== undefined)
        db.prepare("UPDATE users SET active=? WHERE id=?").run(
          Number(d.active),
          u.id,
        );
      if (hash)
        db.prepare("UPDATE users SET password_hash=? WHERE id=?").run(
          hash,
          u.id,
        );
      if (d.active === false || hash)
        db.prepare("DELETE FROM sessions WHERE user_id=?").run(u.id);
      store.audit("Staff access updated: " + u.username, req.user.username);
    });
    res.json({ ok: true });
  });
  for (const kind of ["forms", "actions"])
    app.post("/api/" + kind + "/:name", auth, (req, res) => {
      const { name } = req.params;
      check(
        permissions[req.user.role][kind].includes(name),
        "Action is not permitted in your workspace.",
        403,
      );
      const d =
        kind === "forms"
          ? z
              .object({
                id: z.string().max(100).default(""),
                data: z.record(z.string(), z.unknown()),
              })
              .parse(req.body)
          : z
              .object({
                args: z
                  .array(z.union([z.string().max(100), z.number().int()]))
                  .max(3)
                  .default([]),
              })
              .parse(req.body);
      const response = store.transaction(() => {
        const state = store.read();
        if (kind === "forms" && ["clinician", "clinicModules"].includes(name)) {
          const username =
            name === "clinician" ? d.data.username : d.data.primaryUsername;
          if (username)
            check(
              typeof username === "string" &&
                db
                  .prepare(
                    "SELECT id FROM users WHERE username=? AND role='doctor' AND active=1",
                  )
                  .get(username.trim().toLowerCase()),
              "Choose an active doctor account.",
              400,
            );
        }
        const result =
          kind === "forms"
            ? submitForm(state, name, d.data, d.id, req.user)
            : performAction(state, name, d.args, req.user);
        store.write(state);
        store.audit(
          name + (result?.id ? " " + result.id : ""),
          req.user.username,
        );
        const projected = projectState(store.read(), req.user);
        const safe = result?.id
          ? [
              ...projected.visits,
              ...projected.patients,
              ...projected.stock,
            ].find((x) => x.id === result.id)
          : { ok: true };
        return { state: projected, result: safe || { ok: true } };
      });
      res.json(response);
    });
  app.get("/api/public", (req, res) => {
    const site = publicState(store.read());
    if (clinicProfile) {
      site.settings.qualification = clinicProfile.qualification;
      site.settings.heroImage = clinicProfile.heroImage;
    }
    if (req.clinicSite?.staffUrl) site.settings.staffUrl = req.clinicSite.staffUrl;
    if (req.clinicSite?.preview) {
      site.settings.preview = true;
      site.settings.disableOnlineBooking = true;
      site.visits = [];
      site.announcement = null;
    }
    res.json(site);
  });
  installPortal(app, store, production, auth);
  if (allowTour) app.use("/api/tour", tourRouter(production));
  app.post("/api/kiosk/checkin", bookingLimit, (req, res) => {
    const d = z
      .object({
        reference: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^V[A-F0-9]{4,16}$/),
        phone: z.string().regex(/^\d{10}$/),
      })
      .parse(req.body);
    const ticket = store.transaction(() => {
      const state = store.read();
      check(
        state.settings.enableKiosk,
        "This clinic uses reception check-in.",
        403,
      );
      const v = state.visits.find(
        (v) => v.id === d.reference && v.date === today(),
      );
      const p = v && state.patients.find((p) => p.id === v.patient);
      check(
        p?.phone === d.phone && !["cancelled", "no-show"].includes(v.status),
        "No matching appointment for today. Ask reception for help.",
        404,
      );
      if (!v.token) {
        performAction(state, "checkin", [v.id, "verified"]);
        store.write(state);
        store.audit("Kiosk check-in " + v.id, "kiosk");
      }
      return {
        token: v.token,
        room: v.room || state.settings.room,
        clinic: state.settings.clinic,
      };
    });
    res.json(ticket);
  });
  app.get("/api/availability", (req, res) => {
    const day = date.parse(req.query.date),
      state = store.read();
    res.json({
      date: day,
      slots: state.settings.disableOnlineBooking
        ? []
        : availableSlots(
            state,
            day,
            typeof req.query.doctor === "string"
              ? req.query.doctor
              : state.settings.doctor,
          ),
      booked: state.visits
        .filter(
          (v) =>
            v.date === day &&
            v.doctor === state.settings.doctor &&
            !["cancelled", "no-show"].includes(v.status),
        )
        .map((v) => v.time),
    });
  });
  app.post("/api/book", bookingLimit, (req, res) => {
    check(
      db.prepare("SELECT id FROM users LIMIT 1").get(),
      "The clinic is not accepting bookings yet.",
      503,
    );
    const v = store.transaction(() => {
      const state = store.read();
      check(
        req.body.privacyAccepted === true || req.body.privacyAccepted === "on",
        "Please accept the appointment privacy notice.",
        400,
      );
      const requestedDate = date.parse(req.body.date);
      check(
        !state.settings.disableOnlineBooking,
        "Online booking is closed. Contact reception.",
        403,
      );
      check(
        availableSlots(state, requestedDate, req.body.doctor).includes(
          req.body.time,
        ),
        "Choose an available appointment time.",
        409,
      );
      const v = book(
        state,
        {
          ...req.body,
          source: "Website",
          promo: false,
          visitType:
            req.body.visitType === "Follow-up" ? "Follow-up" : "Consultation",
        },
        "",
        true,
      );
      store.write(state);
      store.audit("Online booking " + v.id, "public");
      return v;
    });
    res.status(201).json({ id: v.id, date: v.date, time: v.time });
  });
  app.get("/api/health", auth, (req, res) =>
    res.json({
      application: "ready",
      database: db.prepare("PRAGMA quick_check").get().quick_check,
      date: today(),
      storage: "SQLite",
      version: "1.0.0",
    }),
  );
  app.get("/healthz", (req, res) => res.json({ status: "ok" }));
  app.get("/api/readiness", auth, owner, (req, res) =>
    res.json({
      production: config.production,
      https: config.publicOrigin.startsWith("https:"),
      bootstrapProtected: !!config.setupToken,
      whatsapp: integration.whatsapp,
      voice: integration.voice,
      encryptedBackups: /^[a-f0-9]{64}$/i.test(config.backupKey),
      lastBackup: JSON.parse(
        db.prepare("SELECT data FROM metadata WHERE key='lastBackup'").get()
          ?.data || "null",
      ),
    }),
  );
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "API endpoint not found." }),
  );
  app.use(
    express.static(fileURLToPath(new URL("../public", import.meta.url)), {
      index: "index.html",
    }),
  );
  app.use((error, req, res, next) => {
    if (error instanceof ZodError)
      return res.status(400).json({
        error: error.issues
          .map(
            (e) =>
              (e.path.join(".") ? e.path.join(".") + ": " : "") + e.message,
          )
          .join("; "),
      });
    if (error instanceof HttpError)
      return res.status(error.status).json({ error: error.message });
    if (error.type === "entity.too.large")
      return res
        .status(413)
        .json({ error: "Attachment or request is too large." });
    if (error instanceof SyntaxError && "body" in error)
      return res.status(400).json({ error: "Request contains invalid JSON." });
    if (
      error.code?.startsWith("ERR_SQLITE") &&
      /UNIQUE constraint/.test(error.message)
    )
      return res
        .status(409)
        .json({ error: "This record already exists. Refresh and try again." });
    console.error("Request failed:", error.code || error.name);
    res
      .status(500)
      .json({ error: "Unable to save the record. Please try again." });
  });
  return {
    app,
    deliverNotifications: integration.tick,
    config,
    provisioningStatus: () => ({
      hasOwner: !!db
        .prepare("SELECT id FROM users WHERE role='owner' LIMIT 1")
        .get(),
      activeStaff: db
        .prepare("SELECT count(*) AS count FROM users WHERE active=1")
        .get().count,
    }),
    revokeSessions: () => db.exec("DELETE FROM sessions"),
    close: store.close,
    backup: async () => {
      const path = await createEncryptedBackup(
        db,
        config.backupDirectory,
        config.backupKey,
      );
      db.prepare(
        "INSERT INTO metadata VALUES('lastBackup',?) ON CONFLICT(key) DO UPDATE SET data=excluded.data",
      ).run(JSON.stringify(new Date().toISOString()));
      return path;
    },
  };
}
