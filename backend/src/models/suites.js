/* ============================================================
   Canonical room inventory — the backend's source of truth.

   This exists separately from js/content.js on the public site
   for a reason: content.js is just display copy the browser sends
   back to us, and a guest's browser can't be trusted to say how
   many rooms are actually left. Every capacity check happens
   against THIS list, server-side.

   92 total rooms across 3 categories, matching the homepage stat.
   Room numbers are generated once, below — edit ROOM_COUNT per
   suite if your real room counts differ, and the labels regenerate
   to match.

   NOTE on the eventual Postgres migration (see backend/README.md):
   this file becomes a `room_types` + `rooms` table seed instead —
   the shape (id, name, roomCount, individual room labels) maps
   directly, so the migration is mechanical, not a redesign.
   ============================================================ */

function makeRoomLabels(prefix, floorStart, count) {
  const labels = [];
  let floor = floorStart;
  let roomOnFloor = 1;
  const perFloor = 12;
  for (let i = 0; i < count; i++) {
    labels.push(`${prefix}-${floor}${String(roomOnFloor).padStart(2, "0")}`);
    roomOnFloor++;
    if (roomOnFloor > perFloor) { roomOnFloor = 1; floor++; }
  }
  return labels;
}

const SUITES = [
  {
    id: "lake-view-room",
    name: "Lake View Room",
    roomCount: 52,
    rooms: makeRoomLabels("LVR", 1, 52),
    basePricePerNight: 18500,
    baseOccupancy: 2,
    maxOccupancy: 2
  },
  {
    id: "durbar-suite",
    name: "Durbar Suite",
    roomCount: 28,
    rooms: makeRoomLabels("DBS", 2, 28),
    basePricePerNight: 34000,
    baseOccupancy: 2,
    maxOccupancy: 3
  },
  {
    id: "maharaja-suite",
    name: "Maharaja Suite",
    roomCount: 12,
    rooms: makeRoomLabels("MHS", 3, 12),
    basePricePerNight: 68000,
    baseOccupancy: 2,
    maxOccupancy: 4
  }
];

function findSuite(suiteId) {
  return SUITES.find((s) => s.id === suiteId) || null;
}

module.exports = { SUITES, findSuite };
