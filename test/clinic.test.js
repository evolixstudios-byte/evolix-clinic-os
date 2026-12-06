import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClinic } from "../server/app.js";

let clinic, server, base, dir, owner;
const password = "Test-password-593!";
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
async function request(path, method = "GET", body, cookie) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    body: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
}
async function login(username) {
  const r = await request("/api/login", "POST", { username, password });
  assert.equal(r.status, 200);
  return r.cookie;
}
async function form(name, data, id = "", cookie = owner) {
  return request("/api/forms/" + name, "POST", { data, id }, cookie);
}
async function action(name, args = [], cookie = owner) {
  return request("/api/actions/" + name, "POST", { args }, cookie);
}
const booking = () => ({
  name: "Integration Patient",
  phone: "9876543210",
  age: "30",
  gender: "Female",
  date: today(),
  time: "14:30",
  doctor: "Dr. Aarav Mehta",
  source: "Reception",
});
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "evolix-test-"));
  clinic = createClinic({ dbPath: join(dir, "clinic.sqlite") });
  server = clinic.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  clinic.close();
  await rm(dir, { recursive: true, force: true });
});
test("private records require authentication and public data has no patients", async () => {
  assert.equal((await request("/api/state")).status, 401);
  const r = await request("/api/public");
  assert.deepEqual(r.body.patients, []);
  assert.equal((await request("/api/status")).body.setupRequired, true);
});
test("first-run setup creates one owner and cannot be repeated", async () => {
  assert.equal(
    (
      await request("/api/setup", "POST", {
        name: "Owner",
        username: "owner",
        password: "short",
      })
    ).status,
    400,
  );
  const r = await request("/api/setup", "POST", {
    name: "Owner",
    username: "owner",
    password,
    demo: false,
  });
  assert.equal(r.status, 201);
  owner = r.cookie;
  assert.equal(
    (
      await request("/api/setup", "POST", {
        name: "Other",
        username: "other",
        password,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await request("/api/login", "POST", {
        username: "owner",
        password: "wrong",
      })
    ).status,
    401,
  );
});
test("owner provisions role accounts and duplicate accounts fail", async () => {
  for (const role of [
    "reception",
    "doctor",
    "nurse",
    "pharmacy",
    "lab",
    "accounts",
    "evolix",
  ]) {
    assert.equal(
      (
        await request(
          "/api/staff",
          "POST",
          { name: role, username: role, password, role },
          owner,
        )
      ).status,
      201,
    );
  }
  assert.equal(
    (
      await request(
        "/api/staff",
        "POST",
        { name: "Duplicate", username: "doctor", password, role: "doctor" },
        owner,
      )
    ).status,
    409,
  );
  assert.equal((await request("/api/staff")).status, 401);
});
let reception, doctor, visit;
test("reception books a patient; invalid and duplicate appointments are rejected", async () => {
  reception = await login("reception");
  doctor = await login("doctor");
  assert.equal(
    (await form("book", { ...booking(), phone: "invalid" }, "", reception))
      .status,
    400,
  );
  assert.equal(
    (await form("book", { ...booking(), date: "2026-02-30" }, "", reception))
      .status,
    400,
  );
  const r = await form("book", booking(), "", reception);
  assert.equal(r.status, 200);
  visit = r.body.result.id;
  assert.equal((await form("book", booking(), "", reception)).status, 409);
  assert.equal((await action("start", [visit], reception)).status, 403);
  assert.equal(
    (await request("/api/staff", "GET", undefined, reception)).status,
    403,
  );
});
test("check-in allocates unique tokens and serializes the active encounter", async () => {
  assert.equal((await action("checkin", [visit], reception)).status, 400);
  let r = await action("checkin", [visit, "verified"], reception);
  assert.equal(r.status, 200);
  assert.equal(r.body.result.token, "A-001");
  assert.equal(
    (await action("checkin", [visit, "verified"], reception)).status,
    409,
  );
  const second = await form(
    "book",
    {
      ...booking(),
      name: "Second Patient",
      phone: "9876543211",
      time: "15:00",
    },
    "",
    reception,
  );
  assert.equal(
    (await action("checkin", [second.body.result.id, "verified"], reception))
      .body.result.token,
    "A-002",
  );
  assert.equal((await action("callNext", [], reception)).status, 200);
  assert.equal(
    (await action("call", [second.body.result.id], reception)).status,
    409,
  );
  assert.equal((await action("start", [visit], doctor)).status, 200);
  assert.equal((await action("cancel", [visit], reception)).status, 409);
});
test("nurse observations reach doctor, and clinical fields are hidden from reception", async () => {
  const nurse = await login("nurse");
  assert.equal(
    (
      await form(
        "vitals",
        { bp: "120/80", pulse: "72", weight: "60", temp: "37" },
        visit,
        nurse,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await form(
        "consult",
        { notes: "Private clinical note", complaint: "Review", bp: "120/80" },
        visit,
        doctor,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, doctor)).body.visits.find(
      (v) => v.id === visit,
    ).notes,
    "Private clinical note",
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, reception)).body.visits.find(
      (v) => v.id === visit,
    ).notes,
    undefined,
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, await login("evolix"))).body
      .visits.length,
    0,
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, owner)).body.patients.length,
    0,
  );
});
test("doctor can update allergies without exposing them to reception", async () => {
  assert.equal(
    (
      await form(
        "consult",
        { allergies: "Test allergy", notes: "Private clinical note" },
        visit,
        doctor,
      )
    ).status,
    200,
  );
  const clinical = (await request("/api/state", "GET", undefined, doctor)).body;
  const patient = clinical.visits.find((v) => v.id === visit).patient;
  assert.equal(
    clinical.patients.find((p) => p.id === patient).allergies,
    "Test allergy",
  );
  const administrative = (
    await request("/api/state", "GET", undefined, reception)
  ).body;
  assert.equal(
    administrative.patients.find((p) => p.id === patient).allergies,
    undefined,
  );
});
test("prescriptions, lab results, inventory and payments complete one encounter", async () => {
  const pharmacy = await login("pharmacy"),
    lab = await login("lab"),
    accounts = await login("accounts");
  assert.equal(
    (
      await form(
        "stock",
        {
          name: "Test medicine",
          batch: "B1",
          expiry: "2030-12-01",
          price: "12.50",
          qty: "10",
        },
        "",
        pharmacy,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await form(
        "rx",
        { name: "Test medicine", qty: "2", instructions: "Test instructions" },
        visit,
        doctor,
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await form(
        "rx",
        { name: "Test medicine", qty: "-1", instructions: "Invalid" },
        visit,
        doctor,
      )
    ).status,
    400,
  );
  const ordered = await form(
    "lab",
    { name: "Test investigation", price: "100" },
    visit,
    doctor,
  );
  assert.equal(ordered.status, 200);
  const billingPending = (await request("/api/state", "GET", undefined, accounts))
    .body.visits.find((row) => row.id === visit);
  assert.equal(billingPending.serviceStatus.labPending, 1);
  assert.deepEqual(billingPending.lab, []);
  const lid = ordered.body.result.lab.at(-1).id;
  assert.equal(
    (await form("labResult", { result: "Test result" }, visit + "|" + lid, lab))
      .status,
    200,
  );
  assert.equal((await action("verifyLab", [visit, lid], lab)).status, 200);
  assert.equal((await action("complete", [visit], doctor)).status, 200);
  assert.equal(
    (await form("book", { ...booking(), time: "17:30" }, visit, reception))
      .status,
    409,
  );
  assert.equal((await action("dispense", [visit], pharmacy)).status, 200);
  assert.equal((await action("dispense", [visit], pharmacy)).status, 409);
  const before = await request("/api/state", "GET", undefined, accounts);
  const v = before.body.visits.find((v) => v.id === visit);
  assert.equal(v.serviceStatus.labPending, 0);
  const total = v.charges.reduce((n, c) => n + c.amount, 0);
  assert.equal(total, 625);
  assert.equal((await action("checkout", [visit], reception)).status, 409);
  assert.equal(
    (
      await form(
        "payment",
        { amount: total + 1, method: "Cash" },
        visit,
        accounts,
      )
    ).status,
    400,
  );
  assert.equal(
    (await form("payment", { amount: total, method: "Cash" }, visit, accounts))
      .status,
    200,
  );
  assert.equal((await action("checkout", [visit], reception)).status, 200);
  assert.equal(
    (await form("payment", { amount: 1, method: "Cash" }, visit, accounts))
      .status,
    409,
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, pharmacy)).body.stock[0].qty,
    8,
  );
});
test("public booking persists while public display reveals tokens only", async () => {
  const future = new Date(today() + "T12:00:00Z");
  future.setUTCDate(future.getUTCDate() + 1);
  const online = { ...booking(), date: future.toISOString().slice(0, 10) };
  assert.equal(
    (
      await request("/api/book", "POST", {
        ...online,
        time: "20:00",
        privacyAccepted: true,
      })
    ).status,
    409,
  );
  assert.equal((await request("/api/book", "POST", online)).status, 400);
  const r = await request("/api/book", "POST", {
    ...online,
    name: "Online Patient",
    phone: "9876543212",
    time: "16:30",
    source: "AI call",
    privacyAccepted: true,
  });
  assert.equal(r.status, 201);
  assert.ok(r.body.id);
  assert.equal(r.body.state, undefined);
  assert.equal(
    (
      await request("/api/book", "POST", {
        ...online,
        time: "16:30",
        privacyAccepted: true,
      })
    ).status,
    409,
  );
  const publicState = (await request("/api/public")).body;
  assert.ok(!JSON.stringify(publicState).includes("Integration Patient"));
  assert.ok(!JSON.stringify(publicState).includes("Private clinical note"));
  assert.equal(
    (await request("/api/availability?date=" + today())).status,
    200,
  );
});
test("anonymous booking records consent without changing an existing patient’s contact preferences", async () => {
  const patient = (
    await request("/api/state", "GET", undefined, reception)
  ).body.patients.find((p) => p.phone === "9876543210");
  assert.equal(
    (
      await form(
        "patient",
        { ...patient, consent: true, promo: true },
        patient.id,
        reception,
      )
    ).status,
    200,
  );
  const future = new Date(today() + "T12:00:00Z");
  future.setUTCDate(future.getUTCDate() + 1);
  const booked = await request("/api/book", "POST", {
    ...booking(),
    date: future.toISOString().slice(0, 10),
    time: "17:00",
    consent: false,
    promo: false,
    privacyAccepted: true,
  });
  assert.equal(booked.status, 201);
  const state = (await request("/api/state", "GET", undefined, reception)).body;
  assert.equal(state.patients.find((p) => p.id === patient.id).consent, true);
  assert.equal(state.patients.find((p) => p.id === patient.id).promo, true);
  const visit = state.visits.find((v) => v.id === booked.body.id);
  assert.equal(visit.contactConsent, false);
  assert.equal(visit.bookingPrivacy.noticeVersion, "appointment-v1");
  assert.ok(visit.bookingPrivacy.acceptedAt);
});
test("patient portal codes are single use and kiosk retries reprint the same token", async () => {
  const report = await request(
    "/api/portal/issue",
    "POST",
    { visit, verified: true },
    doctor,
  );
  assert.equal(report.status, 403);
  const r = await request(
    "/api/portal/issue",
    "POST",
    { visit, verified: true },
    reception,
  );
  assert.equal(r.status, 201);
  const record = await request("/api/portal/access", "POST", {
    code: r.body.code,
  });
  assert.equal(record.status, 200);
  assert.equal(record.body.receipt.paid, 625);
  assert.equal(record.body.reference, visit);
  assert.equal(record.body.notes, undefined);
  assert.equal(
    (await request("/api/portal/access", "POST", { code: r.body.code })).status,
    404,
  );
  assert.equal(
    (await form("clinicModules", { enableKiosk: true })).status,
    200,
  );
  const opened = await form(
    "book",
    { ...booking(), name: "Kiosk Test", phone: "9876543299", time: "16:00" },
    "",
    reception,
  );
  const data = { reference: opened.body.result.id, phone: "9876543299" };
  assert.equal(
    (
      await request("/api/kiosk/checkin", "POST", {
        ...data,
        phone: "9876500000",
      })
    ).status,
    404,
  );
  const ticket = await request("/api/kiosk/checkin", "POST", data);
  assert.equal(ticket.status, 200);
  assert.deepEqual(
    (await request("/api/kiosk/checkin", "POST", data)).body,
    ticket.body,
  );
  assert.equal(ticket.body.name, undefined);
});
test("state persists on disk, audit records have actors, and logout revokes access", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const disk = new DatabaseSync(join(dir, "clinic.sqlite"));
  assert.ok(disk.prepare("SELECT count(*) AS n FROM visits").get().n >= 3);
  disk.close();
  const state = (await request("/api/state", "GET", undefined, owner)).body;
  assert.ok(state.events.some((e) => e.actor === "doctor"));
  const loggedOut = await request("/api/logout", "POST", {}, reception);
  assert.equal(loggedOut.status, 200);
  assert.equal(
    (await request("/api/state", "GET", undefined, reception)).status,
    401,
  );
});
test("cross-origin writes, malformed requests and unknown operations fail safely", async () => {
  assert.equal(
    (
      await fetch(base + "/api/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://attacker.invalid",
        },
        body: "{}",
      })
    ).status,
    403,
  );
  assert.equal((await action("reset", [], owner)).status, 403);
  assert.equal(
    (
      await form("settings", {
        clinic: "",
        doctor: "Dr",
        fee: -1,
        room: "1",
        language: "en-IN",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        "/api/staff",
        "POST",
        { name: "x", username: "x", password, role: "root" },
        owner,
      )
    ).status,
    400,
  );
});
test("staff access can be revoked and reset without changing other accounts", async () => {
  let nurse = await login("nurse");
  const team = (await request("/api/staff", "GET", undefined, owner)).body;
  const uid = team.find((u) => u.username === "nurse").id;
  assert.equal(
    (await request("/api/staff/" + uid, "PATCH", { active: false }, owner))
      .status,
    200,
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, nurse)).status,
    401,
  );
  assert.equal(
    (await request("/api/login", "POST", { username: "nurse", password }))
      .status,
    401,
  );
  assert.equal(
    (await request("/api/staff/" + uid, "PATCH", { active: true }, owner))
      .status,
    200,
  );
  nurse = await login("nurse");
  assert.equal(
    (
      await request(
        "/api/password",
        "POST",
        { current: "wrong", password: "Changed-password-864!" },
        nurse,
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        "/api/password",
        "POST",
        { current: password, password: "Changed-password-864!" },
        nurse,
      )
    ).status,
    200,
  );
  assert.equal(
    (await request("/api/state", "GET", undefined, nurse)).status,
    401,
  );
  assert.equal(
    (await request("/api/staff/" + uid, "PATCH", { password }, owner)).status,
    200,
  );
  await login("nurse");
  const self = team.find((u) => u.username === "owner").id;
  assert.equal(
    (await request("/api/staff/" + self, "PATCH", { active: false }, owner))
      .status,
    400,
  );
  assert.equal(
    (await request("/api/health", "GET", undefined, owner)).body.database,
    "ok",
  );
});
test("optional sample records and sessions survive closing and reopening the database", async () => {
  const path = join(dir, "sample.sqlite");
  let sample = createClinic({ dbPath: path });
  let listener = sample.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => listener.once("listening", resolve));
  let url = "http://127.0.0.1:" + listener.address().port;
  const created = await fetch(url + "/api/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Sample owner",
      username: "sampleowner",
      password,
      demo: true,
    }),
  });
  assert.equal(created.status, 201);
  const cookie = created.headers.get("set-cookie").split(";")[0];
  await created.json();
  await new Promise((resolve) => listener.close(resolve));
  sample.close();
  sample = createClinic({ dbPath: path });
  listener = sample.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => listener.once("listening", resolve));
  url = "http://127.0.0.1:" + listener.address().port;
  try {
    const response = await fetch(url + "/api/state", {
      headers: { Cookie: cookie },
    });
    assert.equal(response.status, 200);
    const saved = await response.json();
    assert.equal(saved.metrics.patients, 5);
    assert.equal(saved.visits.length, 5);
    assert.equal(saved.patients.length, 0);
    assert.equal(saved.settings.clinic, "City Care Clinic");
    assert.ok(
      saved.events.some((e) => e.text.includes("fictional sample data")),
    );
    assert.equal(
      (await (await fetch(url + "/api/status")).json()).setupRequired,
      false,
    );
  } finally {
    await new Promise((resolve) => listener.close(resolve));
    sample.close();
  }
});
