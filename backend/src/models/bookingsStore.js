/* ============================================================
   LEGACY bookings data store (data/bookings.json).

   As of the SQLite migration (src/db/), this is no longer the
   live store — src/models/bookingsRepo.js is. This file is kept
   only so scripts/migrate.js has something to read FROM when
   importing old data into the database. Nothing in services/ or
   controllers/ calls this anymore.
   ============================================================ */

const fs = require("fs");
const config = require("../config");

function ensureFile() {
  fs.mkdirSync(config.paths.dataDir, { recursive: true });
  if (!fs.existsSync(config.paths.bookingsFile)) {
    fs.writeFileSync(config.paths.bookingsFile, "[]");
  }
}

function expireStaleHolds(bookings) {
  const cutoffMs = config.bookingHoldMinutes * 60 * 1000;
  const now = Date.now();
  let changed = false;
  for (const b of bookings) {
    if (b.status === "PENDING" && now - new Date(b.createdAt).getTime() > cutoffMs) {
      b.status = "EXPIRED";
      b.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  return changed;
}

/** Read every booking, auto-expiring stale holds first. */
function readAll() {
  ensureFile();
  const bookings = JSON.parse(fs.readFileSync(config.paths.bookingsFile, "utf8"));
  if (expireStaleHolds(bookings)) {
    fs.writeFileSync(config.paths.bookingsFile, JSON.stringify(bookings, null, 2));
  }
  return bookings;
}

function writeAll(bookings) {
  ensureFile();
  fs.writeFileSync(config.paths.bookingsFile, JSON.stringify(bookings, null, 2));
}

module.exports = { readAll, writeAll };
