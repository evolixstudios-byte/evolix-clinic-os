import { createPlatform } from "./platform.js";
import { resolve } from "node:path";
process.umask(0o077);

const port = Number(process.env.PORT || 3000),
  host = process.env.HOST || "127.0.0.1";
const clinic = createPlatform({
  defaultDatabase: resolve(process.env.DATABASE_PATH || "./data/clinic.sqlite"),
});
const server = clinic.app.listen(port, host, () =>
  console.log(`Evolix Clinic is running at http://${host}:${port}`),
);
let backupTask;
let deliveryTask;
const deliveryTimer = setInterval(async () => {
  if (deliveryTask) return;
  deliveryTask = clinic.deliverNotifications();
  try {
    await deliveryTask;
  } catch (error) {
    console.error("Notification worker failed:", error.code || error.name);
  } finally {
    deliveryTask = null;
  }
}, 1500);
deliveryTimer.unref();
async function runBackup() {
  if (backupTask || !clinic.config.backupKey) return;
  backupTask = clinic.backup();
  try {
    await backupTask;
    console.log("Encrypted database backup completed.");
  } catch (error) {
    console.error("Database backup failed:", error.code || error.name);
  } finally {
    backupTask = null;
  }
}
const backupTimer = setInterval(runBackup, 6 * 60 * 60 * 1000);
backupTimer.unref();
server.once("listening", runBackup);
server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Port ${port} is already in use. Set PORT in .env.`
      : error.message,
  );
  clinic.close();
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(async () => {
      clearInterval(backupTimer);
      clearInterval(deliveryTimer);
      if (backupTask) await backupTask.catch(() => {});
      if (deliveryTask) await deliveryTask.catch(() => {});
      clinic.close();
      process.exit(0);
    }),
  );
