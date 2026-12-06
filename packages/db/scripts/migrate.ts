import pg from "pg";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";

const migrationUrl = process.env.CLINICOS_MIGRATION_DATABASE_URL;
const appPassword = process.env.CLINICOS_DB_APP_PASSWORD;
if (!migrationUrl || !appPassword || appPassword.length < 16) {
  throw new Error("Configure CLINICOS_MIGRATION_DATABASE_URL and CLINICOS_DB_APP_PASSWORD.");
}
const client = new pg.Client({ connectionString: migrationUrl });
await client.connect();
try {
  await client.query("SELECT pg_advisory_lock(604018)");
  await client.query("CREATE TABLE IF NOT EXISTS clinicos_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now())");
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort()) {
    const content = await readFile(new URL(name, directory), "utf8");
    const checksum = createHash("sha256").update(content).digest("hex");
    const previous = await client.query<{checksum: string}>("SELECT checksum FROM clinicos_migrations WHERE name=$1", [name]);
    if (previous.rows[0]?.checksum === checksum) continue;
    if (previous.rows[0]) throw new Error("An applied migration was changed: " + name);
    await client.query("BEGIN");
    try {
      await client.query(content);
      await client.query("INSERT INTO clinicos_migrations(name,checksum) VALUES ($1,$2)", [name,checksum]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    console.log("Applied " + name);
  }
  const existingRole = await client.query("SELECT 1 FROM pg_roles WHERE rolname='clinicos_app'");
  if (!existingRole.rowCount) {
    const { rows } = await client.query<{ statement: string }>("SELECT format('CREATE ROLE clinicos_app LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOINHERIT NOBYPASSRLS PASSWORD %L', $1::text) AS statement", [appPassword]);
    await client.query(rows[0].statement);
  }
  await client.query("GRANT USAGE ON SCHEMA public TO clinicos_app");
  await client.query("GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO clinicos_app");
  await client.query("GRANT DELETE ON staff_services TO clinicos_app");
  await client.query("GRANT DELETE ON clinic_domains, clinic_domain_claims TO clinicos_app");
  await client.query("REVOKE ALL ON TABLE clinicos_migrations FROM clinicos_app");
  await client.query("REVOKE UPDATE ON TABLE audit_logs, platform_audit_log, appointment_events, stock_movements FROM clinicos_app");
  await client.query("REVOKE UPDATE ON TABLE form_templates, site_versions FROM clinicos_app");
  await client.query("GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO clinicos_app");
  await client.query("GRANT EXECUTE ON FUNCTION resolve_public_host(text), active_clinics() TO clinicos_app");
  console.log("ClinicOS database is up to date.");
} finally {
  await client.end();
}

