/* ============================================================
   SQL-backed bookings repository. Deliberately maps rows to the
   exact same plain-object shape the old JSON store produced
   ({ id, suiteId, roomNumber, checkin, checkout, status, ... })
   so the already-tested pure logic in services/inventoryService.js
   (rangesOverlap/heldRooms/roomsAvailable/assignRoom) works
   completely unchanged — only the data source moved.
   ============================================================ */

const crypto = require("crypto");
const config = require("../config");
const { findSuite } = require("./suites");

function rowToBooking(row) {
  if (!row) return null;
  const suite = findSuite(row.room_type_id);
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email || "",
    suiteId: row.room_type_id,
    suiteName: suite ? suite.name : row.room_type_id,
    roomNumber: row.room_id,
    checkin: row.checkin,
    checkout: row.checkout,
    guests: row.guests,
    notes: row.notes,
    amount: row.amount,
    subtotal: row.subtotal,
    taxAmount: row.tax_amount,
    discountAmount: row.discount_amount,
    totalPrice: row.total_price,
    couponCode: row.coupon_code,
    paymentMethod: row.payment_method,
    screenshotFile: row.screenshot_file,
    status: row.status,
    paymentStatus: row.payment_status,
    guestToken: row.guest_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/** Auto-expires stale PENDING holds. Called at the start of any read that needs freshness — mirrors the old lazy-expiry behavior. */
function expireStaleHolds(database) {
  const cutoffIso = new Date(Date.now() - config.bookingHoldMinutes * 60 * 1000).toISOString();
  database
    .prepare("UPDATE bookings SET status = 'EXPIRED', updated_at = ? WHERE status = 'PENDING' AND created_at < ?")
    .run(new Date().toISOString(), cutoffIso);
}

/** All active (non-rejected) bookings for one room type — used by assignRoom/roomsAvailable. */
function listActiveForRoomType(database, roomTypeId) {
  expireStaleHolds(database);
  const rows = database
    .prepare("SELECT * FROM bookings WHERE room_type_id = ? AND status != 'REJECTED'")
    .all(roomTypeId);
  return rows.map(rowToBooking);
}

function listAll(database) {
  expireStaleHolds(database);
  const rows = database.prepare("SELECT * FROM bookings ORDER BY created_at DESC").all();
  return rows.map(rowToBooking);
}

function findById(database, id) {
  expireStaleHolds(database);
  return rowToBooking(database.prepare("SELECT * FROM bookings WHERE id = ?").get(id));
}

function findByGuestToken(database, token) {
  expireStaleHolds(database);
  return rowToBooking(database.prepare("SELECT * FROM bookings WHERE guest_token = ?").get(token));
}

function insert(database, booking) {
  database.prepare(`
    INSERT INTO bookings (id, name, phone, email, room_type_id, room_id, checkin, checkout, guests, notes, amount, subtotal, tax_amount, discount_amount, total_price, coupon_code, payment_method, screenshot_file, status, payment_status, guest_token, created_at, updated_at)
    VALUES (@id, @name, @phone, @email, @suiteId, @roomNumber, @checkin, @checkout, @guests, @notes, @amount, @subtotal, @taxAmount, @discountAmount, @totalPrice, @couponCode, @paymentMethod, @screenshotFile, @status, @paymentStatus, @guestToken, @createdAt, @updatedAt)
  `).run({
    id: booking.id,
    name: booking.name,
    phone: booking.phone,
    email: booking.email || "",
    suiteId: booking.suiteId,
    roomNumber: booking.roomNumber,
    checkin: booking.checkin,
    checkout: booking.checkout,
    guests: booking.guests,
    notes: booking.notes,
    amount: booking.amount,
    subtotal: booking.subtotal ?? null,
    taxAmount: booking.taxAmount ?? null,
    discountAmount: booking.discountAmount ?? null,
    totalPrice: booking.totalPrice ?? null,
    couponCode: booking.couponCode ?? null,
    paymentMethod: booking.paymentMethod,
    screenshotFile: booking.screenshotFile,
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    guestToken: booking.guestToken,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt
  });
}

function updateStatus(database, id, status, paymentStatus, updatedAt) {
  database
    .prepare("UPDATE bookings SET status = ?, payment_status = ?, updated_at = ? WHERE id = ?")
    .run(status, paymentStatus, updatedAt, id);
}

function newId() {
  return crypto.randomUUID();
}

module.exports = { listActiveForRoomType, listAll, findById, findByGuestToken, insert, updateStatus, newId, expireStaleHolds };
