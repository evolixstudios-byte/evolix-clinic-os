import { randomUUID, scryptSync } from "node:crypto";
import { z } from "zod";

export const accountPasswordMin = 12;
export const accountPasswordMax = 160;
export const accountPassword = z.string().min(accountPasswordMin).max(accountPasswordMax);

export function hashPassword(value: string) {
  const salt = randomUUID();
  return salt + ":" + scryptSync(value, salt, 64).toString("hex");
}
