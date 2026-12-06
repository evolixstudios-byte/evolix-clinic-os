import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";

try {
  const [domain, email] = process.argv.slice(2);
  if (
    !domain ||
    !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)
  )
    throw Error("Provide your clinic domain, without https:// or a path.");
  if (!email || !/^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))
    throw Error("Provide a valid contact email for TLS certificates.");
  const output = resolve(".env.production");
  await writeFile(
    output,
    `CLINIC_DOMAIN=${domain}\nACME_EMAIL=${email}\nSETUP_TOKEN=${randomBytes(32).toString("hex")}\nBACKUP_KEY=${randomBytes(32).toString("hex")}\n`,
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Created .env.production with independent setup and backup keys. Keep this file private. Existing configuration is never overwritten.",
  );
} catch (error) {
  console.error(
    error.code === "EEXIST"
      ? ".env.production already exists; it was not changed."
      : error.message,
  );
  process.exitCode = 1;
}
