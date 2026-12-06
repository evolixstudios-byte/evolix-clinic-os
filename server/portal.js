import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { requireCondition as check } from "./validation.js";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const code = z.string().regex(/^[a-f0-9]{32}$/);
export function installPortal(app, store, production, auth) {
  const { db } = store;
  db.exec(
    `CREATE TABLE IF NOT EXISTS portal_codes(code TEXT PRIMARY KEY, visit TEXT NOT NULL REFERENCES visits(id), expires INTEGER NOT NULL);`,
  );
  app.post("/api/portal/issue", auth, (req, res) => {
    check(
      req.user.role === "reception",
      "Reception issues portal access after verifying identity.",
      403,
    );
    const { visit, verified } = z
      .object({ visit: z.string().max(50), verified: z.literal(true) })
      .parse(req.body);
    const secret = randomBytes(16).toString("hex");
    store.transaction(() => {
      const v = store.read().visits.find((v) => v.id === visit);
      check(
        v?.token && verified,
        "Check the patient in and confirm their identity first.",
        400,
      );
      db.prepare("DELETE FROM portal_codes WHERE expires<? OR visit=?").run(
        Date.now(),
        visit,
      );
      db.prepare("INSERT INTO portal_codes VALUES(?,?,?)").run(
        hash(secret),
        visit,
        Date.now() + 15 * 60_000,
      );
      store.audit("Patient portal code issued for " + visit, req.user.username);
    });
    res.status(201).json({ code: secret, expiresIn: 15 });
  });
  app.post("/api/portal/access", (req, res) => {
    const entered = code.parse(req.body.code);
    const viewed = store.transaction(() => {
      const grant = db
        .prepare("SELECT visit FROM portal_codes WHERE code=? AND expires>?")
        .get(hash(entered), Date.now());
      check(grant, "This access code is invalid or has expired.", 404);
      const state = store.read(),
        v = state.visits.find((v) => v.id === grant.visit);
      check(v, "Visit could not be found.", 404);
      const patient = state.patients.find((p) => p.id === v.patient);
      db.prepare("DELETE FROM portal_codes WHERE code=?").run(hash(entered));
      store.audit("Patient accessed portal visit " + v.id, "patient portal");
      return {
        clinic: state.settings.clinic,
        patient: patient.name,
        reference: v.id,
        date: v.date,
        doctor: v.doctor,
        receipt: v.checkout
          ? {
              number: v.invoice,
              charges: v.charges.map(({ name, amount }) => ({ name, amount })),
              paid: v.paid,
            }
          : null,
        followup: v.followup,
        followupInstructions: v.followupInstructions,
        reports: v.lab
          .filter((l) => l.status === "verified" && l.reviewedAt)
          .map(({ name, result, units, referenceRange, attachment }) => ({
            name,
            result,
            units,
            referenceRange,
            attachment,
          })),
        prescription: v.signedAt
          ? {
              approvedBy: v.signedBy,
              items: v.rx.map(
                ({
                  name,
                  qty,
                  instructions,
                  dose,
                  frequency,
                  route,
                  duration,
                }) => ({
                  name,
                  qty,
                  instructions,
                  dose,
                  frequency,
                  route,
                  duration,
                }),
              ),
              attachment: v.attachment,
            }
          : null,
      };
    });
    res.json(viewed);
  });
}
