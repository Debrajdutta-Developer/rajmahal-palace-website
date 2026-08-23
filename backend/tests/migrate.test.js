/* ============================================================
   Tests scripts/migrate.js as a real subprocess (the way an
   operator would actually run it), against fixture legacy JSON
   data — including one deliberately invalid record, to prove
   invalid records are reported and skipped, not silently dropped
   or silently written anyway.

   Run with: node tests/migrate.test.js
   ============================================================ */

const assert = require("assert");
const path = require("path");
const fs = require("fs");
const { execFileSync } = require("child_process");

const TEST_DIR = path.join(__dirname, ".tmp-data-migrate");
fs.rmSync(TEST_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_DIR, { recursive: true });

const bookingsFile = path.join(TEST_DIR, "bookings.json");
const sqliteFile = path.join(TEST_DIR, "rajmahal.db");

const fixture = [
  { id: "legacy-1", name: "Old Guest One", phone: "+919000000001", suiteId: "lake-view-room", roomNumber: "LVR-101", checkin: "2025-01-01", checkout: "2025-01-03", status: "CONFIRMED", paymentStatus: "VERIFIED", amount: 15000, createdAt: "2025-01-01T00:00:00.000Z" },
  { id: "legacy-2", name: "Old Guest Two", phone: "+919000000002", suiteId: "maharaja-suite", roomNumber: "MHS-301", checkin: "2025-02-01", checkout: "2025-02-03", status: "PENDING", paymentStatus: "PENDING", amount: 15000, createdAt: "2025-02-01T00:00:00.000Z" },
  { id: "legacy-bad", name: "Bad Record", phone: "+919000000003", suiteId: "lake-view-room", roomNumber: "MHS-301", checkin: "2025-03-01", checkout: "2025-03-03", status: "CONFIRMED", amount: 15000, createdAt: "2025-03-01T00:00:00.000Z" }
];
fs.writeFileSync(bookingsFile, JSON.stringify(fixture, null, 2));

const env = { ...process.env, DATA_DIR: TEST_DIR, BOOKINGS_FILE: bookingsFile, SQLITE_FILE: sqliteFile, ADMIN_PASSWORD: "irrelevant-for-this-test", TOKEN_SECRET: "irrelevant" };
const scriptPath = path.join(__dirname, "..", "scripts", "migrate.js");

let passed = 0;
function test(name, fn) {
  try { fn(); console.log(`✓ ${name}`); passed++; }
  catch (e) { console.error(`✗ ${name}\n  ${e.stack || e.message}`); process.exitCode = 1; }
}

test("dry-run reports 2 valid + 1 invalid, and writes ZERO booking rows", () => {
  const out = execFileSync("node", [scriptPath, "--dry-run"], { env, encoding: "utf8" });
  assert.ok(out.includes("Valid records:        2"), out);
  assert.ok(out.includes("Invalid records:      1"), out);
  assert.ok(out.includes("does not exist in suite"), out);

  // The DB file may legitimately exist now (schema + seed are needed just to
  // check which IDs are already migrated) — what must be true is zero rows
  // in the bookings table, not that the file was never touched.
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(sqliteFile);
  const count = db.prepare("SELECT COUNT(*) as n FROM bookings").get().n;
  db.close();
  assert.strictEqual(count, 0, "dry-run must not write any booking rows");
});

test("the original legacy bookings.json is untouched by the dry run", () => {
  const stillThere = JSON.parse(fs.readFileSync(bookingsFile, "utf8"));
  assert.strictEqual(stillThere.length, 3);
});

test("a real run writes exactly the 2 valid records, skips the invalid one", () => {
  const out = execFileSync("node", [scriptPath], { env, encoding: "utf8" });
  assert.ok(out.includes("Migrated 2 record(s)"), out);

  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(sqliteFile);
  const rows = db.prepare("SELECT id, status, room_id FROM bookings ORDER BY id").all();
  db.close();
  assert.strictEqual(rows.length, 2);
  assert.deepStrictEqual(rows.map((r) => r.id), ["legacy-1", "legacy-2"]);
  assert.ok(!rows.some((r) => r.id === "legacy-bad"), "the invalid record must never be written");
});

test("running the migration a SECOND time does not duplicate records", () => {
  const out = execFileSync("node", [scriptPath], { env, encoding: "utf8" });
  assert.ok(out.includes("Already migrated:     2"), out);
  assert.ok(out.includes("New records to write: 0"), out);

  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(sqliteFile);
  const count = db.prepare("SELECT COUNT(*) as n FROM bookings").get().n;
  db.close();
  assert.strictEqual(count, 2, "re-running the migration must not create duplicates");
});

test("the original legacy bookings.json was never deleted or modified by a real run", () => {
  const stillThere = JSON.parse(fs.readFileSync(bookingsFile, "utf8"));
  assert.strictEqual(stillThere.length, 3, "including the invalid record — the source file is never touched");
});

console.log(`\n${passed} passed`);
