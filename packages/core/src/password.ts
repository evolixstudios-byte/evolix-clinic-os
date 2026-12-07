import { randomUUID, scryptSync } from "node:crypto";

export function hashPassword(value: string) {
  const salt = randomUUID();
  return salt + ":" + scryptSync(value, salt, 64).toString("hex");
}
