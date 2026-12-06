import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
import { createPlatform } from "../server/platform.js";

test("a paid clinic gets a hosted site and ownership-verified aliases without exposing staff routes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "evolix-hosting-"));
  const central = "platform.evolix.test";
  const hosted = "olive-clinic.sites.evolix.test";
  const alias = "appointments.oliveclinic.test";
  const signingKey = "isolated-razorpay-webhook-secret";
  const proof = new Map();
  let remoteCreates = 0;
  const platform = createPlatform({
    defaultDatabase: join(dir, "clinic.sqlite"),
    environment: {
      PUBLIC_ORIGIN: "https://" + central,
      CLINIC_SITE_BASE_DOMAIN: "sites.evolix.test",
      RAZORPAY_KEY_ID: "rzp_test_evolix",
      RAZORPAY_KEY_SECRET: "isolated-provider-key",
      RAZORPAY_PLAN_ID: "plan_Test",
      RAZORPAY_WEBHOOK_SECRET: signingKey,
    },
    resolveSiteTxt: async (name) => proof.get(name) || [],
    fetchBilling: async (url, options) => {
      if (url.endsWith("/plans/plan_Test"))
        return Response.json({ id: "plan_Test", period: "monthly", interval: 1, item: { name: "Clinic site", currency: "INR", amount: 99000 } });
      assert.ok(url.endsWith("/subscriptions"));
      assert.equal(options.method, "POST");
      assert.equal(JSON.parse(options.body).plan_id, "plan_Test");
      remoteCreates++;
      return Response.json({ id: "sub_Test", short_url: "https://rzp.io/rzp/test-checkout" }, { status: 201 });
    },
  });
  const server = platform.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  async function api(path, { host = central, method = "GET", body, cookie, headers } = {}) {
    const payload = body ? typeof body === "string" ? body : JSON.stringify(body) : undefined;
    return new Promise((resolve, reject) => {
      const req = request(base + path, {
        method,
        agent: false,
        headers: { host, ...(cookie ? { cookie } : {}), ...(payload ? { "content-type": "application/json", "content-length": Buffer.byteLength(payload) } : {}), ...headers },
      }, (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => text += chunk);
        res.on("end", () => resolve({
          status: res.statusCode,
          data: res.headers["content-type"]?.includes("application/json") ? JSON.parse(text) : text,
          cookie: res.headers["set-cookie"]?.[0]?.split(";")[0],
        }));
        res.on("error", reject);
      });
      req.on("error", (error) => reject(new Error(method + " " + host + path, { cause: error })));
      req.end(payload);
    });
  }
  async function webhook(eventType, eventId, valid = true) {
    const body = JSON.stringify({
      event: eventType,
      payload: {
        subscription: { entity: { id: "sub_Test", plan_id: "plan_Test", current_end: Math.floor(Date.now() / 1000) + 86400, paid_count: 1 } },
        payment: { entity: { status: "captured" } },
      },
    });
    const signature = valid ? createHmac("sha256", signingKey).update(body).digest("hex") : "0".repeat(64);
    return api("/webhooks/razorpay/subscriptions", { method: "POST", body, headers: { "x-razorpay-signature": signature, "x-razorpay-event-id": eventId } });
  }
  try {
    assert.equal((await api("/subscribe/api/state")).data.plan.amount, 99000);
    const body = { name: "Olive Clinic", slug: "olive-clinic" };
    const order = await api("/subscribe/api/start", { method: "POST", body });
    assert.equal(order.status, 201);
    assert.equal(order.data.checkoutUrl, "https://rzp.io/rzp/test-checkout");
    assert.equal((await api("/subscribe/api/start", { method: "POST", body, cookie: order.cookie })).status, 200);
    assert.equal(remoteCreates, 1);
    assert.equal((await api("/", { host: hosted })).status, 404);
    assert.equal((await webhook("subscription.authenticated", "authorization")).status, 204);
    assert.equal((await webhook("subscription.charged", "wrong-signature", false)).status, 401);
    assert.equal((await api("/subscribe/api/owner-code", { method: "POST", body: {}, cookie: order.cookie })).status, 403);
    assert.equal((await webhook("subscription.charged", "original-charge")).status, 204);
    assert.equal((await webhook("subscription.charged", "original-charge")).status, 204);
    assert.equal((await api("/subscribe/api/state", { cookie: order.cookie })).data.signup.state, "ready");
    const setup = await api("/subscribe/api/owner-code", { method: "POST", body: {}, cookie: order.cookie });
    assert.equal(setup.status, 200);
    const owner = await api("/c/olive-clinic/api/setup", { method: "POST", body: {
      name: "Olive Owner", username: "olive-owner", password: "Isolated-test-123!", setupToken: setup.data.code,
    } });
    assert.equal(owner.status, 201);
    assert.equal((await api("/subscribe/api/owner-code", { method: "POST", body: {}, cookie: order.cookie })).status, 409);
    assert.equal((await api("/c/olive-clinic/api/website", { cookie: owner.cookie })).data.subdomain, hosted);
    assert.equal((await api("/api/public", { host: hosted })).data.settings.clinic, "Olive Clinic");
    assert.equal((await api("/api/public", { host: hosted })).data.settings.staffUrl, "https://" + central + "/c/olive-clinic/#roles");
    assert.equal((await api("/api/state", { host: hosted, cookie: owner.cookie })).status, 404);
    assert.equal((await api("/admin/", { host: hosted })).status, 404);
    assert.equal((await api("/c/city-care/api/public", { host: hosted })).status, 404);
    assert.equal((await api("/c/city-care/api/website", { cookie: owner.cookie })).status, 401);
    const domain = api.bind(null, "/c/olive-clinic/api/website/domain");
    assert.equal((await domain({ method: "PUT", cookie: owner.cookie, body: { host: hosted } })).status, 400);
    const configured = await domain({ method: "PUT", cookie: owner.cookie, body: { host: alias } });
    assert.equal(configured.status, 200);
    assert.equal((await api("/api/public", { host: alias })).status, 404);
    assert.equal((await api("/internal/tls-allowed?domain=" + alias)).status, 404);
    const verify = () => api("/c/olive-clinic/api/website/domain/verify", { method: "POST", cookie: owner.cookie, body: {} });
    assert.equal((await verify()).status, 409);
    proof.set(configured.data.domain.txtName, [[configured.data.domain.txtValue]]);
    assert.equal((await verify()).data.domain.verified, true);
    assert.equal((await api("/internal/tls-allowed?domain=" + alias)).status, 204);
    assert.equal((await api("/api/public", { host: alias })).data.settings.clinic, "Olive Clinic");
    const crossOrigin = await api("/api/book", { host: alias, method: "POST", headers: { origin: "https://other.test" }, body: {} });
    assert.equal(crossOrigin.status, 403);
    assert.equal((await api("/api/book", { host: alias, method: "POST", headers: { origin: "http://" + alias }, body: {} })).status, 400);
    assert.equal((await domain({ method: "DELETE", cookie: owner.cookie, body: {} })).status, 200);
    assert.equal((await api("/api/public", { host: alias })).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    platform.close();
    await rm(dir, { recursive: true, force: true });
  }
});

