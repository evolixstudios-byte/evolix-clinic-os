import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createPlatform } from "../server/platform.js";

test("the dedicated clinic starts with its own name, portrait and protected owner setup", async () => {
  const dir = await mkdtemp(join(tmpdir(), "evolix-shabbir-"));
  const setupToken = randomBytes(24).toString("hex");
  const platform = createPlatform({
    defaultDatabase: join(dir, "clinic.sqlite"),
    environment: { CLINIC_PROFILE: "dr-shabbir", SETUP_TOKEN: setupToken },
  });
  const server = platform.app.listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const clinic = origin + "/c/dr-shabbir";
  const setup = (token) => fetch(clinic + "/api/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test owner", username: "test-owner", password: randomBytes(18).toString("hex"), setupToken: token }),
  });
  try {
    const root = await fetch(origin, { redirect: "manual" });
    assert.equal(root.headers.get("location"), "/c/dr-shabbir/");
    assert.equal((await fetch(origin + "/c/city-care/")).status, 404);
    const site = await (await fetch(clinic + "/api/public")).json();
    assert.equal(site.settings.clinic, "Badshah Clinic");
    assert.equal(site.settings.doctor, "Dr. Shabbir");
    assert.equal(site.settings.portrait, "/images/dr-shabbir.png");
    assert.equal(site.settings.qualification, "MBBS");
    assert.equal(site.settings.disableOnlineBooking, true);
    assert.deepEqual(site.visits, []);
    assert.equal((await setup("wrong")).status, 403);
    const owner = await setup(setupToken);
    assert.equal(owner.status, 201);
    assert.equal((await owner.json()).user.role, "owner");
    assert.equal((await setup(setupToken)).status, 409);
  } finally {
    await new Promise((done) => server.close(done));
    platform.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("platform onboarding isolates staff sessions, patient records and patient-facing routes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "evolix-platform-"));
  const platform = createPlatform({
    defaultDatabase: join(dir, "legacy.sqlite"),
    environment: {},
  });
  const server = platform.app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const password = "Synthetic-only-platform-test-442!";
  async function call(path, body, cookie) {
    const r = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: r.status,
      body: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  try {
    assert.equal((await call("/admin/api/clinics")).status, 401);
    const admin = await call("/admin/api/setup", {
      name: "Platform Owner",
      username: "admin",
      password,
    });
    assert.equal(admin.status, 201);
    const alpha = await call(
      "/admin/api/clinics",
      { slug: "alpha", name: "Clinic Alpha" },
      admin.cookie,
    );
    const beta = await call(
      "/admin/api/clinics",
      { slug: "beta", name: "Clinic Beta" },
      admin.cookie,
    );
    assert.equal(alpha.status, 201);
    assert.equal(beta.status, 201);
    assert.equal(
      (
        await call(
          "/admin/api/clinics",
          { slug: "alpha", name: "Duplicate" },
          admin.cookie,
        )
      ).status,
      409,
    );
    const alphaOwner = await call("/c/alpha/api/setup", {
      name: "Owner A",
      username: "owner",
      password,
      setupToken: alpha.body.setupToken,
    });
    const betaOwner = await call("/c/beta/api/setup", {
      name: "Owner B",
      username: "owner",
      password,
      setupToken: beta.body.setupToken,
    });
    assert.equal(alphaOwner.status, 201);
    assert.equal(betaOwner.status, 201);
    assert.equal(
      (await call("/c/beta/api/state", undefined, alphaOwner.cookie)).status,
      401,
    );
    const wrongScope =
      betaOwner.cookie.split("=")[0] + "=" + alphaOwner.cookie.split("=")[1];
    assert.equal(
      (await call("/c/beta/api/state", undefined, wrongScope)).status,
      401,
    );
    assert.equal(
      (await call("/admin/api/clinics", undefined, alphaOwner.cookie)).status,
      401,
    );
    assert.equal(
      (await call("/c/alpha/api/state", undefined, admin.cookie)).status,
      401,
    );
    const receptionData = {
      name: "Reception",
      username: "frontdesk",
      password,
      role: "reception",
    };
    await call("/c/alpha/api/staff", receptionData, alphaOwner.cookie);
    await call("/c/beta/api/staff", receptionData, betaOwner.cookie);
    const frontdesk = await call("/c/alpha/api/login", {
      username: "frontdesk",
      password,
    });
    assert.equal(
      (
        await call(
          "/c/alpha/api/forms/patient",
          {
            data: {
              name: "Private Alpha Patient",
              age: 33,
              phone: "9000000012",
            },
          },
          frontdesk.cookie,
        )
      ).status,
      200,
    );
    const b = await call("/c/beta/api/login", {
      username: "frontdesk",
      password,
    });
    assert.deepEqual(
      (await call("/c/beta/api/state", undefined, b.cookie)).body.patients,
      [],
    );
    assert.equal(
      (await call("/c/alpha/api/public")).body.settings.clinic,
      "Clinic Alpha",
    );
    assert.equal(
      (await call("/c/beta/api/public")).body.settings.clinic,
      "Clinic Beta",
    );
    assert.equal((await call("/c/alpha/api/tour/start", {})).status, 404);
    assert.equal(
      (
        await call(
          "/admin/api/clinics/alpha/status",
          { active: false },
          admin.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (await call("/c/alpha/api/state", undefined, frontdesk.cookie)).status,
      503,
    );
    assert.equal(
      (await call("/c/beta/api/state", undefined, b.cookie)).status,
      200,
    );
    assert.equal(
      (
        await call(
          "/admin/api/clinics/alpha/status",
          { active: true },
          admin.cookie,
        )
      ).status,
      200,
    );
    assert.equal(
      (await call("/c/alpha/api/state", undefined, frontdesk.cookie)).status,
      401,
    );
    assert.equal(
      (await call("/admin/api/clinics/alpha/setup-token", {}, admin.cookie))
        .status,
      409,
    );
  } finally {
    await new Promise((r) => server.close(r));
    platform.close();
    await rm(dir, { recursive: true, force: true });
  }
});
