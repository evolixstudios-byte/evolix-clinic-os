import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { withScope } from "@clinicos/db";
import { z } from "zod";
import { accountPasswordMax, hashPassword, platformOwnerPassword } from "./password";

const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const emailAddress = z.string().trim().max(254).pipe(z.email()).transform((email) => email.toLowerCase());
const ownerDetails = z.object({ email: emailAddress, name: z.string().trim().min(2).max(100) });
const invitation = ownerDetails.extend({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.iso.datetime(),
});
const activationInput = z.object({
  email: emailAddress,
  code: z.string().max(20)
    .transform((code) => code.toUpperCase().replace(/[ -]/g, ""))
    .pipe(z.string().regex(/^[0-9A-HJKMNP-TV-Z]{12}$/)),
  password: platformOwnerPassword,
  confirmation: z.string().max(accountPasswordMax),
}).refine((input) => input.password === input.confirmation, {
  path: ["confirmation"], message: "Enter the same password in both fields.",
});

function codeDigest(email: string, code: string) {
  return createHash("sha256").update(email + ":" + code).digest();
}

export function issueOwnerActivation(input: unknown) {
  const owner = ownerDetails.parse(input);
  const code = Array.from(randomBytes(12), (byte) => alphabet[byte & 31]).join("");
  return {
    code: code.slice(0, 4) + "-" + code.slice(4, 8) + "-" + code.slice(8),
    config: {
      ...owner,
      digest: codeDigest(owner.email, code).toString("hex"),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    },
  };
}

function currentInvitation() {
  try {
    const parsed = invitation.safeParse(JSON.parse(process.env.CLINICOS_OWNER_ACTIVATION ?? "null"));
    if (parsed.success && Date.parse(parsed.data.expiresAt) > Date.now()) return parsed.data;
  } catch {
    // An invalid deployment setting leaves activation unavailable.
  }
}

export function ownerActivationAvailable() {
  return Boolean(currentInvitation());
}

export async function activatePlatformOwner(input: unknown) {
  const pending = currentInvitation();
  if (!pending) return false;
  const data = activationInput.parse(input);
  if (data.email !== pending.email ||
    !timingSafeEqual(codeDigest(data.email, data.code), Buffer.from(pending.digest, "hex"))) return false;

  return withScope({}, async (tx) => {
    // Serialize against legacy first-owner provisioning and concurrent activation attempts.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(604019)`;
    if (Date.parse(pending.expiresAt) <= Date.now()) return false;
    const [existing] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM users WHERE platform_role='platform_owner' LIMIT 1`;
    if (existing) return false;

    const [owner] = await tx.$queryRaw<{ id: string }[]>`
      INSERT INTO users(email,name,password_hash,platform_role)
      VALUES (${pending.email},${pending.name},${hashPassword(data.password)},'platform_owner')
      ON CONFLICT(email) DO NOTHING RETURNING id`;
    if (!owner) return false;
    await tx.$queryRaw`SELECT set_config('app.user_id', ${owner.id}, true)`;
    await tx.$executeRaw`INSERT INTO platform_audit_log(user_id,action) VALUES (${owner.id}::uuid,'platform_owner.activated')`;
    return true;
  });
}
