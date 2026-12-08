import { afterEach, expect, it, vi } from "vitest";
import { activatePlatformOwner, issueOwnerActivation, ownerActivationAvailable } from "../packages/core/src/owner-activation";
import { accountPassword, platformOwnerPassword } from "../packages/core/src/password";

const email = "admin@clinicos.test";
const password = "oakleaf";

afterEach(() => vi.unstubAllEnvs());

it("issues a 12-character invitation and stores only its digest", () => {
  const { code, config } = issueOwnerActivation({ email: " ADMIN@CLINICOS.TEST ", name: "Admin" });
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  expect(config.email).toBe(email);
  expect(config.digest).toMatch(/^[a-f0-9]{64}$/);
  expect(JSON.stringify(config)).not.toContain(code);
});

it("rejects absent and expired invitations before connecting to the database", async () => {
  const { code, config } = issueOwnerActivation({ email, name: "Admin" });
  vi.stubEnv("CLINICOS_OWNER_ACTIVATION", "{");
  expect(ownerActivationAvailable()).toBe(false);
  vi.stubEnv("CLINICOS_OWNER_ACTIVATION", JSON.stringify({ ...config, expiresAt: new Date(0).toISOString() }));
  await expect(activatePlatformOwner({ email, code, password, confirmation: password })).resolves.toBe(false);
});

it("rejects an unrelated email, incorrect code, or mismatched password", async () => {
  const { code, config } = issueOwnerActivation({ email, name: "Admin" });
  vi.stubEnv("CLINICOS_OWNER_ACTIVATION", JSON.stringify(config));
  const input = { email, code, password, confirmation: password };
  await expect(activatePlatformOwner({ ...input, email: "other@clinicos.test" })).resolves.toBe(false);
  await expect(activatePlatformOwner({ ...input, code: (code[0] === "A" ? "B" : "A") + code.slice(1) })).resolves.toBe(false);
  await expect(activatePlatformOwner({ ...input, password: password.slice(1), confirmation: password.slice(1) })).rejects.toThrow("7 characters");
  await expect(activatePlatformOwner({ ...input, confirmation: "different password" })).rejects.toThrow("Enter the same password in both fields.");
});

it("accepts seven letters for a platform owner and requires 12 characters for a clinic account", () => {
  expect(platformOwnerPassword.safeParse(password).success).toBe(true);
  expect(accountPassword.safeParse(password).success).toBe(false);
  expect(accountPassword.safeParse("rainydaywalk").success).toBe(true);
});
