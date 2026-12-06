import express from "express";
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { today } from "./validation.js";

const equal = (lhs, rhs) =>
  timingSafeEqual(
    createHash("sha256").update(lhs).digest(),
    createHash("sha256").update(rhs).digest(),
  );
const at = () => new Date().toISOString();
const indiaNumber = (value) =>
  /^(?:\+?91)?([6-9]\d{9})$/.exec(value || "")?.[1];
const kinds = {
  Appointment: "APPOINTMENT",
  Rescheduled: "RESCHEDULED",
  Cancellation: "CANCELLATION",
  "Upcoming appointment": "REMINDER",
  Checkout: "CHECKOUT",
  "Lab report": "REPORT",
  "Follow-up due": "FOLLOWUP",
  "Missed appointment": "NO_SHOW",
};
export function queueNotice(s, v, kind, dueAt = at()) {
  const patient = s.patients.find((p) => p.id === v.patient);
  if (patient?.serviceOptOutAt || !(v.contactConsent ?? patient?.consent))
    return;
  const key = [
    v.id,
    kind,
    v.date,
    v.time,
    kind === "Follow-up due" ? dueAt : "",
  ].join("|");
  if (s.messages.some((message) => message.key === key)) return;
  s.messages.unshift({
    id: randomUUID(),
    key,
    visit: v.id,
    patient: v.patient,
    kind,
    dueAt,
    status: "queued",
    at: at(),
  });
}
export function channels(
  app,
  store,
  env,
  origin,
  send = fetch,
  clinicBase = "",
) {
  const { db } = store;
  const wa =
    /^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION || "") &&
    /^\d+$/.test(env.WHATSAPP_PHONE_ID || "") &&
    env.WHATSAPP_TOKEN &&
    env.WHATSAPP_APP_SECRET &&
    env.WHATSAPP_VERIFY_TOKEN &&
    origin.startsWith("https:");
  const voice =
    env.TWILIO_AUTH_TOKEN &&
    /^\+[1-9]\d{7,14}$/.test(env.RECEPTION_TRANSFER_NUMBER || "") &&
    origin.startsWith("https:");
  db.exec(
    "CREATE TABLE IF NOT EXISTS channel_events(id TEXT PRIMARY KEY, at TEXT NOT NULL)",
  );
  const remember = (id) =>
    typeof id === "string" &&
    id.length <= 300 &&
    db.prepare("INSERT OR IGNORE INTO channel_events VALUES(?,?)").run(id, at())
      .changes > 0;
  function callback(state, phone, source) {
    if (
      !phone ||
      state.callbacks.some((c) => c.phone === phone && c.status === "open")
    )
      return;
    state.callbacks.push({
      id: randomUUID(),
      phone,
      name: "Caller",
      source,
      status: "open",
      at: at(),
    });
    store.audit("Reception callback created via " + source, source);
  }
  const vars = { messaging_product: "whatsapp" };
  async function whatsapp(body) {
    return send(
      "https://graph.facebook.com/" +
        env.WHATSAPP_GRAPH_VERSION +
        "/" +
        env.WHATSAPP_PHONE_ID +
        "/messages",
      {
        method: "POST",
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: "Bearer " + env.WHATSAPP_TOKEN,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...vars, ...body }),
      },
    );
  }
  app.get("/webhooks/whatsapp", (req, res) => {
    if (!wa) return res.sendStatus(404);
    if (
      req.query["hub.mode"] !== "subscribe" ||
      typeof req.query["hub.verify_token"] !== "string" ||
      !equal(req.query["hub.verify_token"], env.WHATSAPP_VERIFY_TOKEN) ||
      !/^\d+$/.test(req.query["hub.challenge"] || "")
    )
      return res.sendStatus(403);
    res.type("text/plain").send(req.query["hub.challenge"]);
  });
  app.post(
    "/webhooks/whatsapp",
    express.raw({ type: "application/json", limit: "100kb" }),
    async (req, res) => {
      if (!wa) return res.sendStatus(404);
      if (
        !Buffer.isBuffer(req.body) ||
        !equal(
          req.get("X-Hub-Signature-256") || "",
          "sha256=" +
            createHmac("sha256", env.WHATSAPP_APP_SECRET)
              .update(req.body)
              .digest("hex"),
        )
      )
        return res.sendStatus(403);
      let body;
      try {
        body = JSON.parse(req.body);
      } catch {
        return res.sendStatus(400);
      }
      if (body.object !== "whatsapp_business_account")
        return res.sendStatus(400);
      store.transaction(() => {
        const s = store.read();
        for (const entry of body.entry || [])
          for (const change of entry.changes || []) {
            const v = change.value;
            if (v?.metadata?.phone_number_id !== env.WHATSAPP_PHONE_ID)
              continue;
            for (const report of v.statuses || []) {
              const m = s.messages.find(
                (m) => m.providerId && m.providerId === report.id,
              );
              if (
                m &&
                ["sent", "delivered", "read", "failed"].includes(report.status)
              ) {
                const order = [
                  "queued",
                  "accepted",
                  "sent",
                  "delivered",
                  "read",
                ];
                if (
                  report.status === "failed"
                    ? !["delivered", "read"].includes(m.status)
                    : order.indexOf(report.status) > order.indexOf(m.status)
                )
                  m.status = report.status;
              }
            }
            for (const message of v.messages || []) {
              const phone = indiaNumber(message.from);
              if (!phone || !remember("WA:" + message.id)) continue;
              const answer = String(message.text?.body || "")
                .trim()
                .toLowerCase();
              if (["stop", "unsubscribe", "बंद"].includes(answer)) {
                for (const p of s.patients.filter((p) => p.phone === phone)) {
                  p.consent = false;
                  p.promo = false;
                  p.serviceOptOutAt = at();
                }
                (s.contactStops ||= []).push(phone);
                store.audit(
                  "WhatsApp service and promotion opt-out recorded",
                  "WhatsApp",
                );
              } else if (["book", "appointment", "बुक"].includes(answer)) {
                s.messages.unshift({
                  id: randomUUID(),
                  to: phone,
                  kind: "Booking link",
                  at: at(),
                  dueAt: at(),
                  status: "queued",
                });
              } else callback(s, phone, "WhatsApp");
            }
          }
        store.write(s);
      });
      res.sendStatus(200);
    },
  );
  app.post(
    "/webhooks/voice",
    express.urlencoded({ extended: false, limit: "20kb" }),
    (req, res) => {
      if (!voice) return res.sendStatus(404);
      if (
        !req.body ||
        Object.values(req.body).some((x) => typeof x !== "string")
      )
        return res.sendStatus(400);
      const providerPath =
        (req.originalUrl.startsWith("/c/") ? clinicBase : "") +
        "/webhooks/voice";
      const url = origin + providerPath;
      const signature = createHmac("sha1", env.TWILIO_AUTH_TOKEN)
        .update(
          url +
            Object.keys(req.body)
              .sort()
              .map((k) => k + req.body[k])
              .join(""),
        )
        .digest("base64");
      if (!equal(req.get("X-Twilio-Signature") || "", signature))
        return res.sendStatus(403);
      let response;
      if (req.body.Digits === "1")
        response = "<Dial>" + env.RECEPTION_TRANSFER_NUMBER + "</Dial>";
      else if (req.body.Digits === "2") {
        const phone = indiaNumber(req.body.From);
        if (phone)
          store.transaction(() => {
            const s = store.read();
            if (remember("VOICE:" + req.body.CallSid))
              callback(s, phone, "Telephone");
            store.write(s);
          });
        response = phone
          ? "<Say>Thank you. Reception will review your callback request.</Say>"
          : "<Say>We could not identify your number. Please call reception directly.</Say>";
      } else
        response =
          '<Gather input="dtmf" numDigits="1" action="' +
          providerPath +
          '" method="POST"><Say>This is the automated clinic receptionist. Press 1 to speak to reception. Press 2 to request a callback. For a medical emergency, contact your local emergency service.</Say></Gather><Say>Please call again or visit the clinic website.</Say>';
      res
        .type("application/xml")
        .send(
          '<?xml version="1.0" encoding="UTF-8"?><Response>' +
            response +
            "</Response>",
        );
    },
  );

  async function tick() {
    if (!wa) return;
    const job = store.transaction(() => {
      const s = store.read(),
        now = at();
      const reminderHours = Number(s.settings.reminderHours ?? 24);
      if (reminderHours > 0)
        for (const v of s.visits.filter(
          (v) => v.status === "confirmed" && v.date >= today(),
        )) {
          const visitTime = Date.parse(v.date + "T" + v.time + ":00+05:30");
          if (
            visitTime > Date.now() &&
            visitTime - Date.now() <= reminderHours * 3600000
          )
            queueNotice(s, v, "Upcoming appointment");
        }
      for (const m of s.messages.filter(
        (m) =>
          m.status === "sending" &&
          Date.now() - Date.parse(m.attemptAt) > 60_000,
      ))
        m.status = "delivery unknown";
      const m = s.messages
        .slice()
        .reverse()
        .find(
          (m) =>
            m.status === "queued" &&
            m.dueAt <= now &&
            (m.kind === "Booking link" ||
              /^[a-z][a-z0-9_]*$/.test(
                env["WHATSAPP_TEMPLATE_" + kinds[m.kind]] || "",
              )),
        );
      if (!m) {
        store.write(s);
        return;
      }
      const p = s.patients.find((p) => p.id === m.patient),
        v = s.visits.find((v) => v.id === m.visit),
        phone = indiaNumber(m.to || p?.phone);
      if (
        !phone ||
        s.contactStops?.includes(phone) ||
        (m.kind !== "Booking link" &&
          (!v || p?.serviceOptOutAt || !(v.contactConsent ?? p?.consent))) ||
        (m.kind === "Upcoming appointment" &&
          (v.status !== "confirmed" ||
            Date.parse(v.date + "T" + v.time + ":00+05:30") <= Date.now()))
      ) {
        m.status = "suppressed";
        store.write(s);
        return;
      }
      m.status = "sending";
      m.attemptAt = now;
      m.attempts = (m.attempts || 0) + 1;
      store.write(s);
      return { ...m, phone };
    });
    if (!job) return;
    let status = "delivery unknown",
      providerId;
    try {
      const content =
        job.kind === "Booking link"
          ? {
              type: "text",
              text: {
                body:
                  "Book an appointment at " +
                  origin +
                  clinicBase +
                  "/#book. Reply with a question to request help from reception.",
              },
            }
          : {
              type: "template",
              template: {
                name: env["WHATSAPP_TEMPLATE_" + kinds[job.kind]],
                language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || "en" },
              },
            };
      const r = await whatsapp({ to: "91" + job.phone, ...content });
      if (r.ok) {
        providerId = (await r.json()).messages?.[0]?.id;
        status = providerId ? "accepted" : "delivery unknown";
      } else
        status =
          r.status === 429 && job.attempts < 4
            ? "queued"
            : r.status < 500
              ? "failed"
              : "delivery unknown";
    } catch {
      /* A timed out request may have reached the provider. Leave it for reconciliation. */
    }
    store.transaction(() => {
      const s = store.read(),
        m = s.messages.find((m) => m.id === job.id);
      m.status = status;
      m.providerId = providerId;
      if (status === "queued")
        m.dueAt = new Date(Date.now() + 60_000 * job.attempts).toISOString();
      store.write(s);
    });
  }
  return { whatsapp: Boolean(wa), voice: Boolean(voice), tick };
}
