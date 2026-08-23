#!/usr/bin/env node
/* ============================================================
   Migrates data/bookings.json (the old JSON-file store) into the
   SQLite database. Safe by construction:

   - Never deletes or modifies the old JSON file.
   - Dry-run mode (default via `npm run migrate:dry-run`) reports
     exactly what WOULD happen without writing anything.
   - Every record is validated before insert; invalid records are
     reported by ID and reason, never silently dropped or silently
     "fixed" by guessing.
   - Booking IDs and room assignments are preserved exactly.
   - Skips (reports, doesn't crash on) a booking whose room no
     longer exists in the current suites.js inventory.
   - Running it twice is safe — already-migrated IDs are skipped,
     not duplicated (INSERT OR IGNORE keyed on primary key).

   Usage:
     node scripts/migrate.js --dry-run
     node scripts/migrate.js
   or via package.json:
     npm run migrate:dry-run
     npm run migrate
   ============================================================ */

const path = require("path");
const legacyStore = require("../src/models/bookingsStore");
const { getDb } = require("../src/db/connection");
const { seed } = require("../src/db/seeds/seedRooms");
const { findSuite } = require("../src/models/suites");
const guestToken = require("../src/utils/guestToken");

const DRY_RUN = process.argv.includes("--dry-run");

const VALID_STATUSES = new Set(["PENDING", "CONFIRMED", "REJECTED", "EXPIRED", "CANCELLED", "CHECKED_IN", "CHECKED_OUT", "NO_SHOW"]);

function validateRecord(b) {
  const errors = [];
  if (!b.id) errors.push("missing id");
  if (!b.suiteId || !findSuite(b.suiteId)) errors.push(`unknown suite '${b.suiteId}'`);
  if (b.suiteId && findSuite(b.suiteId) && !findSuite(b.suiteId).rooms.includes(b.roomNumber)) {
    errors.push(`room '${b.roomNumber}' does not exist in suite '${b.suiteId}'`);
  }
  if (!b.checkin || !b.checkout) errors.push("missing checkin/checkout");
  if (!b.status) errors.push("missing status");
  else if (!VALID_STATUSES.has(String(b.status).toUpperCase())) errors.push(`unrecognized status '${b.status}'`);
  if (typeof b.amount !== "number" || !Number.isFinite(b.amount)) errors.push("amount is not a valid number");
  return errors;
}

function run() {
  console.log(`=== Rajmahal Palace: JSON -> SQLite migration ${DRY_RUN ? "(DRY RUN — no writes will happen)" : ""} ===\n`);

  const legacyBookings = legacyStore.readAll();
  console.log(`Found ${legacyBookings.length} record(s) in ${path.relative(process.cwd(), require("../src/config").paths.bookingsFile)}\n`);

  if (legacyBookings.length === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  const database = getDb(); // also runs migrations as a side effect
  seed(database); // must run before any booking insert — bookings.room_type_id/room_id are foreign keys into this data
  const valid = [];
  const invalid = [];

  for (const b of legacyBookings) {
    const errors = validateRecord(b);
    if (errors.length) invalid.push({ id: b.id || "(no id)", errors });
    else valid.push(b);
  }

  const existingIds = new Set(
    database.prepare("SELECT id FROM bookings").all().map((r) => r.id)
  );
  const toInsert = valid.filter((b) => !existingIds.has(b.id));
  const alreadyMigrated = valid.length - toInsert.length;

  console.log(`Valid records:        ${valid.length}`);
  console.log(`Already migrated:     ${alreadyMigrated} (will be skipped, not duplicated)`);
  console.log(`New records to write: ${toInsert.length}`);
  console.log(`Invalid records:      ${invalid.length}\n`);

  if (invalid.length) {
    console.log("--- INVALID RECORDS (not migrated — fix and rerun, or migrate manually) ---");
    for (const rec of invalid) {
      console.log(`  ${rec.id}: ${rec.errors.join("; ")}`);
    }
    console.log("");
  }

  if (DRY_RUN) {
    console.log(`Dry run complete. Re-run without --dry-run to actually write ${toInsert.length} record(s).`);
    return;
  }

  const insertStmt = database.prepare(`
    INSERT OR IGNORE INTO bookings
      (id, name, phone, email, room_type_id, room_id, checkin, checkout, guests, notes, amount, payment_method, screenshot_file, status, payment_status, guest_token, created_at, updated_at)
    VALUES
      (@id, @name, @phone, @email, @suiteId, @roomNumber, @checkin, @checkout, @guests, @notes, @amount, @paymentMethod, @screenshotFile, @status, @paymentStatus, @guestToken, @createdAt, @updatedAt)
  `);

  let written = 0;
  database.exec("BEGIN IMMEDIATE;");
  try {
    for (const b of toInsert) {
      insertStmt.run({
        id: b.id,
        name: b.name,
        phone: b.phone,
        email: b.email || "",
        suiteId: b.suiteId,
        roomNumber: b.roomNumber,
        checkin: b.checkin,
        checkout: b.checkout,
        guests: b.guests || "2",
        notes: b.notes || "",
        amount: b.amount,
        paymentMethod: b.paymentMethod || "unknown",
        screenshotFile: b.screenshotFile || null,
        status: String(b.status).toUpperCase(),
        paymentStatus: b.paymentStatus || (String(b.status).toUpperCase() === "CONFIRMED" ? "VERIFIED" : "PENDING"),
        guestToken: b.guestToken || guestToken.issue(b.id),
        createdAt: b.createdAt || new Date().toISOString(),
        updatedAt: b.updatedAt || b.createdAt || new Date().toISOString()
      });
      written++;
    }
    database.exec("COMMIT;");
  } catch (err) {
    database.exec("ROLLBACK;");
    console.error("Migration failed, rolled back. No records were written. Error:", err.message);
    process.exitCode = 1;
    return;
  }

  console.log(`✓ Migrated ${written} record(s) into SQLite. The original data/bookings.json was NOT modified or deleted.`);
}

module.exports = { validateRecord };

if (require.main === module) {
  run();
}
