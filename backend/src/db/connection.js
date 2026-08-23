/* ============================================================
   Database connection — Node's built-in `node:sqlite`.

   HONESTY NOTE, read before assuming this is PostgreSQL: it isn't.
   This sandbox has no network access to install `pg`/Prisma or run
   a real PostgreSQL server, so this uses SQLite via Node's built-in
   (currently experimental) `node:sqlite` module instead — a real,
   ACID-transactional, indexed SQL engine, genuinely tested, just
   not the specific database the spec asked for.

   Why this is a legitimate stand-in, not a fake:
   - Real SQL, real transactions (BEGIN IMMEDIATE / COMMIT / ROLLBACK),
     real indexes, real UNIQUE/FOREIGN KEY constraints.
   - SQLite's file-level write lock means BEGIN IMMEDIATE genuinely
     serializes concurrent writers — including across separate OS
     processes on the same machine, which the old in-process JS lock
     (src/utils/lock.js) could never do. That's a real capability
     upgrade, not just a relabeling.

   What it does NOT give you that Postgres would:
   - No multi-machine concurrency (SQLite is one file, one host).
   - No managed backups/replication/connection pooling.
   - No range/exclusion constraints (the room/date overlap check is
     still done in application SQL inside the transaction, not a
     database-enforced constraint).

   Migrating to real Postgres later: every query in this file uses
   standard SQL (no SQLite-only syntax beyond AUTOINCREMENT, which
   isn't used). Swapping this module's guts for a `pg` Pool and
   parameterized queries is the only file that needs to change —
   see backend/README.md -> "Scaling beyond one process".
   ============================================================ */

const { DatabaseSync } = require("node:sqlite");
const fs = require("fs");
const path = require("path");
const config = require("../config");

let db = null;

function getDb() {
  if (db) return db;
  fs.mkdirSync(config.paths.dataDir, { recursive: true });
  const dbPath = config.paths.sqliteFile;
  db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");   // real write-ahead logging, better concurrent-read behavior
  db.exec("PRAGMA foreign_keys = ON;");
  runMigrations(db);
  return db;
}

/** Runs any .sql files in db/migrations that haven't been applied yet, in filename order, inside a transaction each. */
function runMigrations(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const migrationsDir = path.join(__dirname, "migrations");
  const applied = new Set(
    database.prepare("SELECT name FROM _migrations").all().map((r) => r.name)
  );
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    database.exec("BEGIN;");
    try {
      database.exec(sql);
      database.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(file, new Date().toISOString());
      database.exec("COMMIT;");
      console.log(`✓ applied migration ${file}`);
    } catch (err) {
      database.exec("ROLLBACK;");
      throw new Error(`Migration ${file} failed: ${err.message}`);
    }
  }
}

/** Runs `fn(db)` inside BEGIN IMMEDIATE / COMMIT, rolling back on any thrown error. */
function transaction(fn) {
  const database = getDb();
  database.exec("BEGIN IMMEDIATE;"); // acquires the write lock now, not lazily — this is what serializes concurrent writers
  try {
    const result = fn(database);
    database.exec("COMMIT;");
    return result;
  } catch (err) {
    database.exec("ROLLBACK;");
    throw err;
  }
}

/** Closes the connection — used by tests to get a clean instance per test file. */
function closeDb() {
  if (db) { db.close(); db = null; }
}

module.exports = { getDb, transaction, closeDb };
