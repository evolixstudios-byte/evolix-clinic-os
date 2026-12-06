import { DatabaseSync } from "node:sqlite";
import {
  createEncryptedBackup,
  restoreEncryptedBackup,
} from "../server/backups.js";
import { resolve } from "node:path";

try {
  if (process.argv[2] === "restore") {
    const [, , , source, output] = process.argv;
    if (!source || !output)
      throw Error(
        "Usage: npm run restore -- backup.sqlite.enc new-database.sqlite",
      );
    console.log(
      "Restored verified database:",
      await restoreEncryptedBackup(source, output, process.env.BACKUP_KEY),
    );
  } else {
    const db = new DatabaseSync(
      resolve(process.env.DATABASE_PATH || "./data/clinic.sqlite"),
      { readOnly: true },
    );
    try {
      console.log(
        "Encrypted backup created:",
        await createEncryptedBackup(
          db,
          process.env.BACKUP_DIRECTORY || "./data/backups",
          process.env.BACKUP_KEY,
        ),
      );
    } finally {
      db.close();
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
