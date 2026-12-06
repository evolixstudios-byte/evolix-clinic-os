import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createHmac } from "node:crypto";
import { openDatabase } from "../server/database.js";
import { channels } from "../server/channels.js";

test("verified provider repeats create one message or callback and accept delivery updates", async () => {
  const app = express(),
    store = openDatabase(":memory:"),
    sent = [];
  const env = {
    WHATSAPP_GRAPH_VERSION: "v25.0",
    WHATSAPP_PHONE_ID: "1234",
    WHATSAPP_TOKEN: "example",
    WHATSAPP_APP_SECRET: "example-secret",
    WHATSAPP_VERIFY_TOKEN: "verify",
    TWILIO_AUTH_TOKEN: "voice-test",
    RECEPTION_TRANSFER_NUMBER: "+919000000099",
  };
  const origin = "https://clinic.example.com";
  const integration = channels(app, store, env, origin, async (url, d) => {
    sent.push(JSON.parse(d.body));
    return new Response(JSON.stringify({ messages: [{ id: "message-out" }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  const http = app.listen(0, "127.0.0.1");
  await new Promise((r) => http.once("listening", r));
  const base = "http://127.0.0.1:" + http.address().port;
  async function webhook(value, valid = true) {
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            { value: { ...value, metadata: { phone_number_id: "1234" } } },
          ],
        },
      ],
    });
    return fetch(base + "/webhooks/whatsapp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hub-Signature-256": valid
          ? "sha256=" +
            createHmac("sha256", env.WHATSAPP_APP_SECRET)
              .update(body)
              .digest("hex")
          : "invalid",
      },
      body,
    });
  }
  try {
    const booking = {
      messages: [
        { id: "incoming-1", from: "919123456789", text: { body: "book" } },
      ],
    };
    assert.equal((await webhook(booking, false)).status, 403);
    assert.equal((await webhook(booking)).status, 200);
    assert.equal((await webhook(booking)).status, 200);
    await integration.tick();
    await integration.tick();
    assert.equal(sent.length, 1);
    assert.match(sent[0].text.body, /#book/);
    assert.equal(store.read().messages[0].status, "accepted");
    assert.equal(
      (
        await webhook({
          statuses: [{ id: "message-out", status: "delivered" }],
        })
      ).status,
      200,
    );
    assert.equal(store.read().messages[0].status, "delivered");
    await webhook({
      messages: [
        { id: "incoming-2", from: "919123456789", text: { body: "stop" } },
      ],
    });
    assert.deepEqual(store.read().contactStops, ["9123456789"]);
    const form = { CallSid: "CA-sample", Digits: "2", From: "+919123456780" };
    const signature = createHmac("sha1", env.TWILIO_AUTH_TOKEN)
      .update(
        origin +
          "/webhooks/voice" +
          Object.keys(form)
            .sort()
            .map((k) => k + form[k])
            .join(""),
      )
      .digest("base64");
    for (let i = 0; i < 2; i++) {
      const r = await fetch(base + "/webhooks/voice", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Twilio-Signature": signature,
        },
        body: new URLSearchParams(form),
      });
      assert.equal(r.status, 200);
      assert.match(await r.text(), /callback request/);
    }
    assert.equal(store.read().callbacks.length, 1);
  } finally {
    await new Promise((r) => http.close(r));
    store.close();
  }
});
