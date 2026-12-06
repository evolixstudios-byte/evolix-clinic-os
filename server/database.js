import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDatabase(path) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL, password_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS patients (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY, patient_id TEXT NOT NULL REFERENCES patients(id),
      date TEXT NOT NULL, time TEXT NOT NULL, doctor TEXT NOT NULL, status TEXT NOT NULL,
      token TEXT, data TEXT NOT NULL CHECK(json_valid(data))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS visit_token ON visits(date, token) WHERE token IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS visit_scheduled_slot ON visits(date, time, doctor) WHERE status NOT IN ('cancelled', 'no-show') AND coalesce(json_extract(data,'$.visitType'),'Consultation') <> 'Walk-in';
    CREATE INDEX IF NOT EXISTS visit_patient ON visits(patient_id);
    CREATE TABLE IF NOT EXISTS stock (id TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, data TEXT NOT NULL CHECK(json_valid(data)));
    CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, text TEXT NOT NULL, actor TEXT NOT NULL, at TEXT NOT NULL);
    PRAGMA user_version=1;
  `);
  db.exec("DROP INDEX IF EXISTS visit_slot");
  const defaults = {
    settings: {
      clinic: "City Care Clinic",
      fee: 500,
      doctor: "Dr. Aarav Mehta",
      room: "02",
      language: "en-IN",
    },
    history: [],
    messages: [],
    callbacks: [],
    contactStops: [],
    announcement: null,
  };
  for (const [key, data] of Object.entries(defaults))
    db.prepare("INSERT OR IGNORE INTO metadata VALUES (?, ?)").run(
      key,
      JSON.stringify(data),
    );
  function read() {
    const state = Object.fromEntries(
      db
        .prepare("SELECT * FROM metadata")
        .all()
        .map((x) => [x.key, JSON.parse(x.data)]),
    );
    for (const table of ["patients", "visits", "stock"])
      state[table] = db
        .prepare(`SELECT data FROM ${table} ORDER BY rowid`)
        .all()
        .map((x) => JSON.parse(x.data));
    state.events = db
      .prepare("SELECT text, actor, at FROM events ORDER BY id DESC LIMIT 100")
      .all();
    return state;
  }
  function write(state) {
    // shortcut: visit details use JSON records; normalize nested items when reporting needs grow.
    for (const table of ["patients", "stock"]) {
      const stmt = db.prepare(
        `INSERT INTO ${table}(id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE data!=excluded.data`,
      );
      for (const item of state[table]) stmt.run(item.id, JSON.stringify(item));
    }
    const stmt =
      db.prepare(`INSERT INTO visits VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      patient_id=excluded.patient_id,date=excluded.date,time=excluded.time,doctor=excluded.doctor,status=excluded.status,token=excluded.token,data=excluded.data WHERE data!=excluded.data`);
    for (const v of state.visits)
      stmt.run(
        v.id,
        v.patient,
        v.date,
        v.time,
        v.doctor,
        v.status,
        v.token || null,
        JSON.stringify(v),
      );
    for (const key of [
      "settings",
      "history",
      "messages",
      "announcement",
      "callbacks",
      "contactStops",
    ])
      db.prepare("UPDATE metadata SET data=? WHERE key=?").run(
        JSON.stringify(state[key] ?? []),
        key,
      );
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const audit = (text, actor) =>
    db
      .prepare("INSERT INTO events(text,actor,at) VALUES (?,?,?)")
      .run(text, actor, new Date().toISOString());
  return { db, read, write, transaction, audit, close: () => db.close() };
}
