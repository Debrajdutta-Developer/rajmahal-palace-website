const crypto = require("crypto");

function rowToCoupon(row) {
  if (!row) return null;
  return {
    code: row.code,
    type: row.type,
    value: row.value,
    minBookingAmount: row.min_booking_amount,
    maxDiscount: row.max_discount,
    validFrom: row.valid_from,
    validUntil: row.valid_until,
    usageLimit: row.usage_limit,
    perUserLimit: row.per_user_limit,
    applicableSuiteIds: row.applicable_suite_ids ? JSON.parse(row.applicable_suite_ids) : null,
    active: !!row.active,
    createdAt: row.created_at
  };
}

function findByCode(database, code) {
  return rowToCoupon(database.prepare("SELECT * FROM coupons WHERE code = ?").get(String(code || "").toUpperCase()));
}

function listAll(database) {
  return database.prepare("SELECT * FROM coupons ORDER BY created_at DESC").all().map(rowToCoupon);
}

function insert(database, c) {
  database.prepare(`
    INSERT INTO coupons (code, type, value, min_booking_amount, max_discount, valid_from, valid_until, usage_limit, per_user_limit, applicable_suite_ids, active, created_at)
    VALUES (@code, @type, @value, @minBookingAmount, @maxDiscount, @validFrom, @validUntil, @usageLimit, @perUserLimit, @applicableSuiteIds, 1, @createdAt)
  `).run({
    code: c.code.toUpperCase(),
    type: c.type,
    value: c.value,
    minBookingAmount: c.minBookingAmount || 0,
    maxDiscount: c.maxDiscount ?? null,
    validFrom: c.validFrom || null,
    validUntil: c.validUntil || null,
    usageLimit: c.usageLimit ?? null,
    perUserLimit: c.perUserLimit ?? null,
    applicableSuiteIds: c.applicableSuiteIds ? JSON.stringify(c.applicableSuiteIds) : null,
    createdAt: new Date().toISOString()
  });
}

function setActive(database, code, active) {
  database.prepare("UPDATE coupons SET active = ? WHERE code = ?").run(active ? 1 : 0, String(code).toUpperCase());
}

function countTotalRedemptions(database, code) {
  return database.prepare("SELECT COUNT(*) as n FROM coupon_redemptions WHERE coupon_code = ?").get(code.toUpperCase()).n;
}

function countUserRedemptions(database, code, phone) {
  return database.prepare("SELECT COUNT(*) as n FROM coupon_redemptions WHERE coupon_code = ? AND phone = ?").get(code.toUpperCase(), phone).n;
}

function recordRedemption(database, code, bookingId, phone) {
  database.prepare("INSERT INTO coupon_redemptions (id, coupon_code, booking_id, phone, redeemed_at) VALUES (?, ?, ?, ?, ?)")
    .run(crypto.randomUUID(), code.toUpperCase(), bookingId, phone, new Date().toISOString());
}

function listRedemptions(database, code) {
  return database.prepare("SELECT * FROM coupon_redemptions WHERE coupon_code = ? ORDER BY redeemed_at DESC").all(code.toUpperCase());
}

module.exports = { findByCode, listAll, insert, setActive, countTotalRedemptions, countUserRedemptions, recordRedemption, listRedemptions };
