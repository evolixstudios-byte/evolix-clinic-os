import { Router } from "express";
import { randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { book, submitForm, performAction } from "./workflow.js";
import { HttpError, requireCondition as check, today } from "./validation.js";

export const tourSteps = [
  [
    "Appointment booked",
    "Patient website",
    "A patient chooses an available slot and receives a booking reference.",
  ],
  [
    "Arrival & identity",
    "Reception",
    "Reception confirms two identifiers, checks the patient in and issues a queue token.",
  ],
  [
    "Nursing assessment",
    "Nursing",
    "Observations are recorded against the same encounter for the doctor to review.",
  ],
  [
    "Consultation & orders",
    "Doctor",
    "The doctor reviews allergies, saves the consultation, prescribes a medicine and orders an investigation.",
  ],
  [
    "Results & review",
    "Laboratory → Doctor",
    "The lab submits and verifies a report. The doctor acknowledges the verified result.",
  ],
  [
    "Medicine dispensing",
    "Pharmacy",
    "The pharmacist verifies the prescription, dispenses six units and posts the charge once.",
  ],
  [
    "Invoice & payment",
    "Billing",
    "Consultation, investigation and pharmacy charges come together. Two payments settle the invoice.",
  ],
  [
    "Checkout & follow-up",
    "Reception",
    "The balance is zero, the visit is closed and a receipt is ready. The record remains available.",
  ],
];
export function tourRouter(production) {
  const router = Router(),
    sessions = new Map(),
    cookie = production ? "__Host-evolix_tour" : "evolix_tour";
  const ttl = 30 * 60 * 1000;
  const read = (req) => {
    const key = req.headers.cookie
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    const session = sessions.get(key);
    if (!session || session.expires < Date.now())
      throw new HttpError(
        404,
        "Start a new walkthrough. This session has expired.",
      );
    return session;
  };
  const snapshot = (s) => {
    const visit = s.state.visits[0],
      total =
        Math.round(visit.charges.reduce((n, c) => n + c.amount, 0) * 100) / 100;
    return structuredClone({
      step: s.step,
      steps: tourSteps,
      visit,
      patient: s.state.patients[0],
      stock: s.state.stock,
      total,
      balance: Math.round((total - visit.paid) * 100) / 100,
    });
  };
  const respond = (res, session, status = 200) =>
    res
      .status(status)
      .json({ ...snapshot(session), history: session.snapshots });
  router.post(
    "/start",
    rateLimit({
      windowMs: 60000,
      limit: 10,
      message: {
        error: "Please wait a minute before starting another walkthrough.",
      },
    }),
    (req, res) => {
      for (const [key, session] of sessions)
        if (session.expires < Date.now()) sessions.delete(key);
      check(
        sessions.size < 200,
        "The walkthrough is busy. Please try again shortly.",
        503,
      );
      const state = {
        settings: {
          clinic: "Evolix Care",
          fee: 500,
          doctor: "Dr. Aarav Mehta",
          room: "02",
          language: "en-IN",
        },
        patients: [],
        visits: [],
        stock: [
          {
            id: "TOUR-MED",
            name: "Walkthrough medicine",
            batch: "SAMPLE-01",
            expiry: "2099-12-31",
            price: 12.5,
            qty: 100,
          },
        ],
        history: [],
        messages: [],
        events: [],
        announcement: null,
      };
      book(state, {
        name: "Aditi Sharma",
        phone: "9000000099",
        age: 32,
        gender: "Female",
        date: today(),
        time: "10:00",
        doctor: state.settings.doctor,
        source: "Website",
        consent: true,
      });
      const session = {
          state,
          step: 0,
          expires: Date.now() + ttl,
          snapshots: [],
        },
        token = randomBytes(24).toString("hex");
      session.snapshots.push(snapshot(session));
      sessions.set(token, session);
      res.cookie(cookie, token, {
        httpOnly: true,
        sameSite: "strict",
        secure: production,
        maxAge: ttl,
        path: "/",
      });
      respond(res, session, 201);
    },
  );
  router.get("/", (req, res) => respond(res, read(req)));
  router.post("/next", (req, res) => {
    const d = z
        .object({ step: z.number().int().min(0).max(7) })
        .parse(req.body),
      session = read(req);
    check(
      d.step === session.step && session.step < 7,
      "This step has already advanced. Refresh the walkthrough.",
    );
    const s = structuredClone(session.state),
      v = s.visits[0],
      step = session.step + 1;
    if (step === 1) performAction(s, "checkin", [v.id, "verified"]);
    if (step === 2)
      submitForm(
        s,
        "vitals",
        { bp: "120/80", pulse: "72", weight: "62", temp: "36.8" },
        v.id,
      );
    if (step === 3) {
      performAction(s, "start", [v.id]);
      submitForm(
        s,
        "consult",
        {
          complaint: "Scheduled review — fictional visit",
          notes:
            "Demonstration consultation. No medical advice or real treatment.",
          allergies: "None reported in this fictional example",
          followup: today(),
          bp: v.bp,
          pulse: v.pulse,
          weight: v.weight,
          temp: v.temp,
        },
        v.id,
      );
      submitForm(
        s,
        "rx",
        {
          name: s.stock[0].name,
          qty: 6,
          instructions:
            "Demonstration instructions only — not a real prescription.",
        },
        v.id,
      );
      submitForm(s, "lab", { name: "Sample investigation", price: 350 }, v.id);
      performAction(s, "complete", [v.id]);
    }
    if (step === 4) {
      submitForm(
        s,
        "labResult",
        {
          result:
            "Synthetic report for the product walkthrough. No clinical interpretation.",
        },
        v.id + "|" + v.lab[0].id,
      );
      performAction(s, "verifyLab", [v.id, v.lab[0].id]);
      performAction(s, "reviewLab", [v.id, v.lab[0].id]);
    }
    if (step === 5) performAction(s, "dispense", [v.id]);
    if (step === 6) {
      submitForm(s, "payment", { amount: 500, method: "Cash" }, v.id);
      submitForm(
        s,
        "payment",
        { amount: 425, method: "UPI", reference: "DEMO-PAYMENT" },
        v.id,
      );
    }
    if (step === 7) performAction(s, "checkout", [v.id]);
    session.state = s;
    session.step = step;
    session.expires = Date.now() + ttl;
    session.snapshots.push(snapshot(session));
    respond(res, session);
  });
  return router;
}
