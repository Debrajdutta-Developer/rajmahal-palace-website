/* ============================================================
   Coupon validation. `validateCouponRules` is pure (no DB) so its
   date/amount/suite-eligibility logic is unit-testable in
   isolation; `validateCoupon` wraps it with the DB-backed usage
   checks (total/per-user redemption counts) that can't be pure.
   ============================================================ */

const couponsRepo = require("../models/couponsRepo");

/** Pure rule checks: active, date window, min amount, suite eligibility. No usage-count checks (those need the DB). */
function validateCouponRules(coupon, { suiteId, subtotal, now = new Date() }) {
  if (!coupon) return { valid: false, reason: "Coupon code not found." };
  if (!coupon.active) return { valid: false, reason: "This coupon is no longer active." };
  if (coupon.validFrom && now < new Date(coupon.validFrom)) return { valid: false, reason: "This coupon isn't valid yet." };
  if (coupon.validUntil && now > new Date(coupon.validUntil)) return { valid: false, reason: "This coupon has expired." };
  if (subtotal < coupon.minBookingAmount) return { valid: false, reason: `This coupon requires a minimum booking amount of ₹${coupon.minBookingAmount.toLocaleString("en-IN")}.` };
  if (coupon.applicableSuiteIds && !coupon.applicableSuiteIds.includes(suiteId)) return { valid: false, reason: "This coupon doesn't apply to the selected suite." };
  return { valid: true };
}

/** Full validation including DB-backed usage limits. */
function validateCoupon(database, code, { suiteId, subtotal, phone, now = new Date() }) {
  const coupon = couponsRepo.findByCode(database, code);
  const ruleCheck = validateCouponRules(coupon, { suiteId, subtotal, now });
  if (!ruleCheck.valid) return ruleCheck;

  if (coupon.usageLimit != null) {
    const totalUsed = couponsRepo.countTotalRedemptions(database, coupon.code);
    if (totalUsed >= coupon.usageLimit) return { valid: false, reason: "This coupon has reached its usage limit." };
  }
  if (coupon.perUserLimit != null && phone) {
    const userUsed = couponsRepo.countUserRedemptions(database, coupon.code, phone);
    if (userUsed >= coupon.perUserLimit) return { valid: false, reason: "You've already used this coupon the maximum number of times." };
  }

  return { valid: true, coupon };
}

module.exports = { validateCouponRules, validateCoupon };
