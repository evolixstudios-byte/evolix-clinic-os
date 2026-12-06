import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createClinic } from "../server/app.js";

let clinic, server, base;
async function req(path, body, cookie) {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: r.status,
    body: await r.json(),
    cookie: r.headers.get("set-cookie")?.split(";")[0],
  };
}
before(async () => {
  clinic = createClinic({ dbPath: ":memory:" });
  server = clinic.app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  await new Promise((r) => server.close(r));
  clinic.close();
});
test("the clinic serves the live site and excludes the retired design preview", async () => {
  const homepage = await fetch(base + "/");
  assert.equal(homepage.status, 200);
  assert.match(await homepage.text(), /stitch-workspaces\.css/);

  const preview = await fetch(base + "/design-preview.html");
  assert.equal(preview.status, 404);
  await preview.text();
});
test("the public walkthrough completes the real workflow without touching clinic records", async () => {
  const started = await req("/api/tour/start", {});
  assert.equal(started.status, 201);
  assert.equal(started.body.step, 0);
  assert.equal(started.body.visit.status, "confirmed");
  const cookie = started.cookie;
  for (let step = 0; step < 7; step++) {
    const next = await req("/api/tour/next", { step }, cookie);
    assert.equal(next.status, 200);
    assert.equal(next.body.step, step + 1);
    if (step === 2) assert.equal(next.body.visit.status, "completed");
    if (step === 3) assert.ok(next.body.visit.lab[0].reviewedAt);
    if (step === 4) assert.equal(next.body.stock[0].qty, 94);
    if (step === 6) {
      assert.equal(next.body.visit.paid, 925);
      assert.equal(next.body.visit.checkout, true);
    }
  }
  assert.equal((await req("/api/tour/next", { step: 0 }, cookie)).status, 409);
  assert.equal((await req("/api/tour/next", { step: 1 })).status, 404);
  assert.equal((await req("/api/public")).body.visits.length, 0);
  assert.equal((await req("/api/status")).body.setupRequired, true);
});
test("public availability returns selectable times and rejects invalid dates", async () => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const tomorrow = new Date(today + "T12:00:00Z");
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const day = tomorrow.toISOString().slice(0, 10);
  const response = await req("/api/availability?date=" + day);
  assert.equal(response.status, 200);
  assert.ok(response.body.slots.length > 0);
  assert.ok(response.body.slots.every((s) => /^\d\d:\d\d$/.test(s)));
  assert.equal((await req("/api/availability?date=2026-02-30")).status, 400);
});
