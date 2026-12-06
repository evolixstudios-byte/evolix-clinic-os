import { test } from "node:test";
import assert from "node:assert/strict";
import { availableSlots } from "../server/appointments.js";
import {
  book,
  submitForm,
  performAction,
  projectState,
  publicState,
} from "../server/workflow.js";
import { today } from "../server/validation.js";

const actor = (role, username = role) => ({ role, username });
const clinic = () => ({
  settings: { doctor: "Dr. One", room: "01", fee: 500, language: "en-IN" },
  visits: [],
  patients: [],
  stock: [],
  messages: [],
  history: [],
  events: [],
});
const appointment = (
  s,
  doctor = "Dr. One",
  name = "Test Patient",
  time = "10:00",
) =>
  book(s, { doctor, name, date: today(), time, age: 30, phone: "9000000011" });
const arrive = (s, v) => performAction(s, "checkin", [v.id, "verified"]);

test("doctor schedules and room queues are independent and clinical records are scoped", () => {
  const s = clinic();
  const added = {
    name: "Dr. Two",
    room: "02",
    username: "second",
    fee: 600,
    opens: "09:00",
    closes: "17:00",
    slotMinutes: 30,
    breakStart: "12:00",
    breakEnd: "13:00",
    leave: [],
  };
  submitForm(s, "clinician", added, "");
  const tomorrow = new Date(today() + "T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const slots = availableSlots(
    s,
    tomorrow.toISOString().slice(0, 10),
    "Dr. Two",
  );
  assert.ok(slots.includes("09:00") && !slots.includes("12:30"));
  const one = appointment(s),
    two = appointment(s, "Dr. Two", "Second Patient");
  arrive(s, one);
  arrive(s, two);
  performAction(s, "start", [one.id], actor("doctor"));
  performAction(s, "start", [two.id], actor("doctor", "second"));
  assert.equal(two.charges[0].amount, 600);
  assert.throws(
    () => performAction(s, "complete", [one.id], actor("doctor", "second")),
    { status: 403 },
  );
  assert.deepEqual(
    projectState(s, actor("doctor", "second")).patients.map((p) => p.name),
    ["Second Patient"],
  );
  assert.equal(
    publicState(s).visits.find((v) => v.token === two.token).room,
    "02",
  );
  assert.ok(!JSON.stringify(publicState(s)).includes("second"));
});
test("optional nursing gates calls and signed consultations retain amendments", () => {
  const s = clinic();
  s.settings.requireNursing = true;
  const v = appointment(s);
  arrive(s, v);
  assert.throws(() => performAction(s, "start", [v.id], actor("doctor")));
  submitForm(s, "vitals", { bp: "120/80", spo2: "97" }, v.id, actor("nurse"));
  performAction(s, "start", [v.id], actor("doctor"));
  assert.throws(() =>
    submitForm(
      s,
      "finalize",
      { notes: "Draft", next: true },
      v.id,
      actor("doctor"),
    ),
  );
  submitForm(
    s,
    "finalize",
    { notes: "Original", approved: true },
    v.id,
    actor("doctor"),
  );
  submitForm(
    s,
    "amend",
    { notes: "Correction", reason: "Added clarification" },
    v.id,
    actor("doctor"),
  );
  assert.equal(v.notes, "Original");
  assert.equal(v.amendments[0].notes, "Correction");
});
test("partial dispensing charges only actual quantities and safe retries do not repeat effects", () => {
  const s = clinic(),
    v = appointment(s);
  arrive(s, v);
  performAction(s, "start", [v.id]);
  for (const batch of ["A", "B"])
    submitForm(
      s,
      "stock",
      { name: "Sample", batch, expiry: "2099-01-01", price: 20, qty: 10 },
      "",
    );
  submitForm(
    s,
    "rx",
    { name: "Sample", qty: 5, dose: "Sample", instructions: "Demo only" },
    v.id,
  );
  performAction(s, "complete", [v.id]);
  const d = {
    line: 0,
    batch: s.stock[1].id,
    qty: 2,
    requestId: "sample-dispense-123",
  };
  submitForm(s, "dispensing", d, v.id, actor("pharmacy"));
  submitForm(s, "dispensing", d, v.id, actor("pharmacy"));
  assert.equal(s.stock[1].qty, 8);
  assert.equal(v.rx[0].dispensedQty, 2);
  assert.equal(v.charges.at(-1).amount, 40);
});
test("advance, discount and refund reconcile without changing lab completion", () => {
  const s = clinic(),
    v = appointment(s);
  submitForm(
    s,
    "payment",
    { amount: 200, method: "Cash", requestId: "advance-test-12345" },
    v.id,
    actor("accounts"),
  );
  submitForm(
    s,
    "payment",
    { amount: 200, method: "Cash", requestId: "advance-test-12345" },
    v.id,
    actor("accounts"),
  );
  assert.equal(v.paid, 200);
  arrive(s, v);
  performAction(s, "start", [v.id]);
  submitForm(s, "lab", { name: "Fictional report", price: 100 }, v.id);
  performAction(s, "complete", [v.id]);
  submitForm(
    s,
    "discount",
    { amount: 50, reason: "Approved concession" },
    v.id,
    actor("accounts"),
  );
  submitForm(
    s,
    "payment",
    { amount: 350, method: "Cash" },
    v.id,
    actor("accounts"),
  );
  performAction(s, "checkout", [v.id]);
  const l = v.lab[0];
  const technician = actor("lab");
  performAction(s, "collectLab", [v.id, l.id], technician);
  submitForm(
    s,
    "labResult",
    { result: "Fictional result", units: "units" },
    v.id + "|" + l.id,
    technician,
  );
  performAction(s, "verifyLab", [v.id, l.id], technician);
  submitForm(
    s,
    "refund",
    { amount: 50, method: "Cash", reason: "Payment correction" },
    v.id,
    actor("accounts"),
  );
  assert.equal(v.paid, 500);
  assert.equal(v.checkout, true);
  assert.equal(l.status, "verified");
  assert.ok(l.accession);
});
