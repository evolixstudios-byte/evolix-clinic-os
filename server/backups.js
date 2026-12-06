import { backup, DatabaseSync } from "node:sqlite";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import {
  mkdir,
  writeFile,
  appendFile,
  unlink,
  open,
  stat,
  access,
  link,
} from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { resolve, join, dirname } from "node:path";

const magic = Buffer.from("EVOLIXB1");
function parseKey(key) {
  if (!/^[a-f0-9]{64}$/i.test(key || ""))
    throw Error("BACKUP_KEY must be 64 hexadecimal characters.");
  return Buffer.from(key, "hex");
}
export async function createEncryptedBackup(db, directory, key) {
  const secret = parseKey(key),
    folder = resolve(directory),
    suffix = randomBytes(6).toString("hex");
  await mkdir(folder, { recursive: true });
  const snapshot = join(folder, ".snapshot-" + suffix + ".sqlite");
  const destination = join(
    folder,
    "clinic-" +
      new Date().toISOString().replaceAll(":", "-") +
      "-" +
      suffix +
      ".sqlite.enc",
  );
  try {
    await backup(db, snapshot);
    const nonce = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", secret, nonce);
    await writeFile(destination, Buffer.concat([magic, nonce]), {
      flag: "wx",
      mode: 0o600,
    });
    await pipeline(
      createReadStream(snapshot),
      cipher,
      createWriteStream(destination, { flags: "a", mode: 0o600 }),
    );
    await appendFile(destination, cipher.getAuthTag());
    return destination;
  } catch (error) {
    await unlink(destination).catch(() => {});
    throw error;
  } finally {
    await unlink(snapshot).catch(() => {});
  }
}
export async function restoreEncryptedBackup(input, output, key) {
  const secret = parseKey(key),
    destination = resolve(output);
  try {
    await access(destination);
    throw Error("Restore target already exists. Choose a new output file.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(dirname(destination), { recursive: true });
  const temporary =
    destination + ".restoring-" + randomBytes(6).toString("hex");
  const info = await stat(input);
  if (info.size < 36) throw Error("Invalid backup file.");
  const file = await open(input, "r"),
    header = Buffer.alloc(20),
    tag = Buffer.alloc(16);
  try {
    await file.read(header, 0, 20, 0);
    await file.read(tag, 0, 16, info.size - 16);
  } finally {
    await file.close();
  }
  if (!header.subarray(0, 8).equals(magic))
    throw Error("Unrecognised backup format.");
  const decipher = createDecipheriv("aes-256-gcm", secret, header.subarray(8));
  decipher.setAuthTag(tag);
  try {
    await pipeline(
      createReadStream(input, { start: 20, end: info.size - 17 }),
      decipher,
      createWriteStream(temporary, { flags: "wx", mode: 0o600 }),
    );
    const restored = new DatabaseSync(temporary, { readOnly: true });
    try {
      if (restored.prepare("PRAGMA quick_check").get().quick_check !== "ok")
        throw Error("Restored database failed its integrity check.");
    } finally {
      restored.close();
    }
    await link(temporary, destination);
    return destination;
  } finally {
    await unlink(temporary).catch(() => {});
  }
}
