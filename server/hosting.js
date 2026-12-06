import { Resolver } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { domainToASCII } from "node:url";
import { z } from "zod";
import { requireCondition as check } from "./validation.js";

const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const reserved = new Set(["www", "admin", "api", "mail", "support", "subscribe", "status"]);
const dns = new Resolver({ timeout: 2200, tries: 2 });

export function siteHostname(value) {
  if (typeof value !== "string" || value.length > 254 || !/^[a-z0-9.-]+$/i.test(value.trim())) return "";
  const host = domainToASCII(value.trim().replace(/\.$/, "").toLowerCase());
  const parts = host.split(".");
  return host.length <= 253 && parts.length > 1 && parts.every((part) => label.test(part)) && /[a-z]/.test(parts.at(-1)) ? host : "";
}

export function clinicHosting({ db, environment, centralOrigin, find, subscription, audit, txt = (name) => dns.resolveTxt(name) }) {
  const raw = environment.CLINIC_SITE_BASE_DOMAIN;
  const base = siteHostname(raw);
  if (raw && !base) throw new Error("CLINIC_SITE_BASE_DOMAIN must contain a valid hostname.");
  const central = centralOrigin ? new URL(centralOrigin).hostname : "";
  const enabled = !!(base && central);
  db.exec(
    "CREATE TABLE IF NOT EXISTS clinic_domains (slug TEXT PRIMARY KEY REFERENCES tenants(slug), host TEXT NOT NULL, proof TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0);" +
    "CREATE UNIQUE INDEX IF NOT EXISTS clinic_verified_host ON clinic_domains(host) WHERE verified>0;",
  );
  const read = db.prepare("SELECT * FROM clinic_domains WHERE slug=?");
  const byHost = db.prepare("SELECT slug FROM clinic_domains WHERE host=? AND verified>0");
  const staffUrl = (slug) => centralOrigin + "/c/" + slug + "/#roles";
  const fallbackUrl = (slug) => centralOrigin + "/c/" + slug + "/";
  const covered = (tenant) => !!tenant?.active && subscription.canPublish(tenant.slug);
  const labelAllowed = (slug) => !reserved.has(slug) && (!enabled || slug + "." + base !== central);
  function resolveHost(value) {
    const host = siteHostname(value);
    if (!enabled || !host || host === central) return null;
    if (host.endsWith("." + base)) {
      const slug = host.slice(0, -base.length - 1);
      return labelAllowed(slug) && label.test(slug) ? find(slug) || null : null;
    }
    const match = byHost.get(host);
    return match ? find(match.slug) || null : null;
  }
  function details(slug) {
    const record = read.get(slug);
    const subdomain = enabled && labelAllowed(slug) ? slug + "." + base : null;
    return {
      enabled,
      fallbackUrl: fallbackUrl(slug),
      subdomain,
      publishable: covered(find(slug)),
      domain: record ? {
        host: record.host,
        verified: !!record.verified,
        txtName: "_evolix-verify." + record.host,
        txtValue: record.proof,
        target: central,
      } : null,
      subscription: subscription.status(slug),
    };
  }
  function ownerRoutes(app, slug, auth, owner) {
    app.get("/api/website", auth, owner, (_req, res) => res.json(details(slug)));
    app.put("/api/website/domain", auth, owner, (req, res) => {
      check(enabled, "Clinic hosting is not configured.", 503);
      const host = siteHostname(z.object({ host: z.string().trim().max(254) }).parse(req.body).host);
      check(host && host !== central && host !== base && !host.endsWith("." + base), "Enter the clinic's own domain, without a protocol or path.", 400);
      const existing = read.get(slug);
      if (existing?.host === host) return res.json(details(slug));
      check(!byHost.get(host), "That domain is already connected.", 409);
      db.prepare("INSERT INTO clinic_domains VALUES(?,?,?,0) ON CONFLICT(slug) DO UPDATE SET host=excluded.host,proof=excluded.proof,verified=0").run(slug, host, "evolix-" + randomBytes(20).toString("hex"));
      audit(req.user.username, "Requested a clinic website domain for " + slug);
      res.json(details(slug));
    });
    app.post("/api/website/domain/verify", auth, owner, async (req, res) => {
      const record = read.get(slug);
      check(enabled && record, "Add a domain first.", 400);
      let records;
      try {
        records = await txt("_evolix-verify." + record.host);
      } catch {
        records = [];
      }
      check(records.some((parts) => parts.join("") === record.proof), "The verification TXT record was not found. Check the DNS instructions and try again.", 409);
      const match = byHost.get(record.host);
      check(!match || match.slug === slug, "That domain is already connected.", 409);
      const result = db.prepare("UPDATE clinic_domains SET verified=? WHERE slug=? AND host=? AND proof=?").run(Date.now(), slug, record.host, record.proof);
      check(result.changes === 1, "The domain changed. Verify the current domain.", 409);
      audit(req.user.username, "Verified a clinic website domain for " + slug);
      res.json(details(slug));
    });
    app.delete("/api/website/domain", auth, owner, (req, res) => {
      if (db.prepare("DELETE FROM clinic_domains WHERE slug=?").run(slug).changes)
        audit(req.user.username, "Disconnected a clinic website domain for " + slug);
      res.json(details(slug));
    });
  }
  return { enabled, labelAllowed, resolveHost, covered, ownerRoutes, staffUrl, details };
}

