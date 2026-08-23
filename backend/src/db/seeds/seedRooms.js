/* ============================================================
   Seeds room_types + rooms from src/models/suites.js — the same
   canonical inventory the old JSON-file version used. Safe to run
   on every startup: uses INSERT OR IGNORE, so it's a no-op once
   the data already exists, and never overwrites a room's current
   status (e.g. INACTIVE) on restart.
   ============================================================ */

const { SUITES } = require("../../models/suites");

function seed(database) {
  const insertType = database.prepare(
    "INSERT OR IGNORE INTO room_types (id, name, room_count) VALUES (?, ?, ?)"
  );
  const insertRoom = database.prepare(
    "INSERT OR IGNORE INTO rooms (id, room_type_id, status) VALUES (?, ?, 'ACTIVE')"
  );

  for (const suite of SUITES) {
    insertType.run(suite.id, suite.name, suite.roomCount);
    for (const roomId of suite.rooms) {
      insertRoom.run(roomId, suite.id);
    }
  }
}

module.exports = { seed };
