import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readConfig } from "../server/config.js";
import {
  createEncryptedBackup,
  restoreEncryptedBackup,
} from "../server/backups.js";
import { createClinic } from "../server/app.js";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

test("production refuses incomplete deployment settings", () => {
  assert.throws(() => readConfig({ NODE_ENV: "production" }), /PUBLIC_ORIGIN/);
  assert.throws(
    () =>
      readConfig({
        NODE_ENV: "production",
        PUBLIC_ORIGIN: "http://clinic.example.com",
      }),
    /HTTPS/,
  );
  assert.throws(
    () =>
      readConfig({
        NODE_ENV: "production",
        PUBLIC_ORIGIN: "https://clinic.example.com",
      }),
    /SETUP_TOKEN/,
  );
  assert.throws(
    () =>
      readConfig({
        NODE_ENV: "production",
        PUBLIC_ORIGIN: "https://clinic.example.com",
        SETUP_TOKEN: "x".repeat(32),
      }),
    /BACKUP_KEY/,
  );
  const config = readConfig({
    NODE_ENV: "production",
    PUBLIC_ORIGIN: "https://clinic.example.com",
    SETUP_TOKEN: "x".repeat(32),
    BACKUP_KEY: "ab".repeat(32),
    TRUST_PROXY: "1",
  });
  assert.equal(config.production, true);
  assert.equal(config.trustProxy, 1);
});
test("owner bootstrap requires the server setup token when configured", async () => {
  const clinic = createClinic({
    dbPath: ":memory:",
    environment: { SETUP_TOKEN: "private-bootstrap-token-for-this-test" },
  });
  const server = clinic.app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  try {
    assert.equal(
      (await (await fetch(base + "/api/status")).json()).setupTokenRequired,
      true,
    );
    const body = JSON.stringify({
      name: "Owner",
      username: "owner",
      password: "Test-password-593!",
    });
    assert.equal(
      (
        await fetch(base + "/api/setup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(base + "/api/setup", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Setup-Token": "private-bootstrap-token-for-this-test",
          },
          body,
        })
      ).status,
      201,
    );
  } finally {
    await new Promise((r) => server.close(r));
    clinic.close();
  }
});
test("backup encryption round trips and a wrong key leaves no restored file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "evolix-backup-")),
    db = new DatabaseSync(join(dir, "source.sqlite"));
  try {
    db.exec(
      "CREATE TABLE records(name TEXT); INSERT INTO records VALUES ('Private patient');",
    );
    const key = "ab".repeat(32),
      path = await createEncryptedBackup(db, dir, key);
    assert.ok(!(await readFile(path)).includes(Buffer.from("Private patient")));
    const output = join(dir, "restored.sqlite");
    await restoreEncryptedBackup(path, output, key);
    const restored = new DatabaseSync(output);
    assert.equal(
      restored.prepare("SELECT name FROM records").get().name,
      "Private patient",
    );
    restored.close();
    await assert.rejects(
      () => restoreEncryptedBackup(path, output, key),
      /exists/,
    );
    const wrong = join(dir, "wrong.sqlite");
    await assert.rejects(() =>
      restoreEncryptedBackup(path, wrong, "cd".repeat(32)),
    );
    await assert.rejects(() => access(wrong));
  } finally {
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("production configuration generator keeps keys private and refuses to overwrite them", async () => {
  const dir = await mkdtemp(join(tmpdir(), "evolix-config-"));
  try {
    const script = fileURLToPath(
      new URL("../scripts/configure-production.js", import.meta.url),
    );
    const first = spawnSync(
      process.execPath,
      [script, "clinic.example.com", "owner@example.com"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(first.status, 0);
    const contents = await readFile(join(dir, ".env.production"), "utf8");
    const key = /BACKUP_KEY=([a-f0-9]{64})/.exec(contents)[1];
    assert.ok(!first.stdout.includes(key));
    const repeated = spawnSync(
      process.execPath,
      [script, "clinic.example.com", "owner@example.com"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(repeated.status, 1);
    assert.equal(
      await readFile(join(dir, ".env.production"), "utf8"),
      contents,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
