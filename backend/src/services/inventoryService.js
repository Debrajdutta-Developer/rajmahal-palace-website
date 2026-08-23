/* ============================================================
   Inventory / availability logic. Pure functions, no I/O — every
   function here takes the current bookings array as a plain
   argument rather than reading the store itself, which is what
   keeps this trivially unit-testable with nothing but plain Node
   (see tests/unit.test.js).

   Date semantics: check-in is inclusive, check-out is exclusive.
   A booking Aug 10 -> Aug 12 and a booking Aug 12 -> Aug 15 do NOT
   overlap — the guest checking out on the 12th and the guest
   checking in on the 12th are not competing for the same night.
   ============================================================ */

const ACTIVE_STATUSES = new Set(["PENDING", "CONFIRMED", "CHECKED_IN"]);

function rangesOverlap(aStart, aEnd, bStart, bEnd) {
  return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
}

/** Room labels occupied for a suite during a date range, by any still-active booking. */
function heldRooms(bookings, suiteId, checkin, checkout, excludeId) {
  return new Set(
    bookings
      .filter((b) =>
        b.id !== excludeId &&
        b.suiteId === suiteId &&
        ACTIVE_STATUSES.has(b.status) &&
        rangesOverlap(checkin, checkout, b.checkin, b.checkout)
      )
      .map((b) => b.roomNumber)
  );
}

/** How many of a suite's rooms are still free for a date range. */
function roomsAvailable(bookings, suite, checkin, checkout, excludeId) {
  const held = heldRooms(bookings, suite.id, checkin, checkout, excludeId);
  return suite.rooms.filter((label) => !held.has(label)).length;
}

/**
 * Picks the first free room of this suite type for the date range, or null
 * if every room is already held. Deterministic (always the lowest free room
 * number) so behavior is easy to reason about and test.
 */
function assignRoom(bookings, suite, checkin, checkout, excludeId) {
  const held = heldRooms(bookings, suite.id, checkin, checkout, excludeId);
  return suite.rooms.find((label) => !held.has(label)) || null;
}

module.exports = { ACTIVE_STATUSES, rangesOverlap, heldRooms, roomsAvailable, assignRoom };
