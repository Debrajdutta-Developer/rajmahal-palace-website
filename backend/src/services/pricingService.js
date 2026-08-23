/* ============================================================
   Pricing engine. Every function here is pure — takes plain data
   in, returns plain data out, no database or HTTP awareness. That
   is what makes it trivially unit-testable (see tests/unit.test.js)
   and is also why the backend, not the browser, is the only thing
   that can ever produce a trustworthy quote: the browser can call
   this same logic's HTTP wrapper, but never the arithmetic itself.
   ============================================================ */

const pricingConfig = require("../config/pricing");

function nightsBetween(checkin, checkout) {
  const a = new Date(checkin), b = new Date(checkout);
  return Math.round((b - a) / 86400000);
}

/** Every calendar date from checkin (inclusive) to checkout (exclusive) — one per night of the stay. */
function nightDates(checkin, checkout) {
  const dates = [];
  const cur = new Date(checkin);
  const end = new Date(checkout);
  while (cur < end) {
    dates.push(new Date(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

function isWeekendNight(date) {
  const day = date.getUTCDay(); // 0=Sun .. 6=Sat
  return day === 5 || day === 6; // Friday or Saturday night
}

/** Sums whichever seasonal rules apply to a given night for a given suite. Rules with room_type_id=null apply to every suite. */
function seasonalAdjustmentForNight(night, suiteId, seasonalRates, basePricePerNight) {
  let adjustment = 0;
  for (const rule of seasonalRates) {
    if (!rule.active) continue;
    if (rule.roomTypeId && rule.roomTypeId !== suiteId) continue;
    const start = new Date(rule.startDate), end = new Date(rule.endDate);
    if (night < start || night >= end) continue;
    adjustment += rule.adjustmentType === "PERCENTAGE"
      ? basePricePerNight * (rule.adjustmentValue / 100)
      : rule.adjustmentValue;
  }
  return adjustment;
}

/**
 * Computes a full, authoritative price breakdown. `coupon` (if provided) is
 * assumed already validated by couponService — this function just applies
 * its discount arithmetic, it does not re-check expiry/limits/eligibility.
 */
function calculateQuote({ suite, checkin, checkout, guests, seasonalRates = [], coupon = null }) {
  const nights = nightsBetween(checkin, checkout);
  if (nights <= 0) throw new Error("Check-out must be after check-in.");

  const dates = nightDates(checkin, checkout);
  const weekendNights = dates.filter(isWeekendNight).length;

  const baseTotal = suite.basePricePerNight * nights;
  const weekendSurcharge = Math.round(suite.basePricePerNight * (pricingConfig.weekendSurchargePercent / 100) * weekendNights);
  const seasonalAdjustment = Math.round(
    dates.reduce((sum, night) => sum + seasonalAdjustmentForNight(night, suite.id, seasonalRates, suite.basePricePerNight), 0)
  );
  const extraGuests = Math.max(0, Number(guests || suite.baseOccupancy) - suite.baseOccupancy);
  const extraGuestCharge = extraGuests * pricingConfig.extraGuestChargePerNight * nights;

  const subtotalBeforeDiscount = baseTotal + weekendSurcharge + seasonalAdjustment + extraGuestCharge;

  let discount = 0;
  if (coupon) {
    discount = coupon.type === "PERCENTAGE"
      ? subtotalBeforeDiscount * (coupon.value / 100)
      : coupon.value;
    if (coupon.maxDiscount != null) discount = Math.min(discount, coupon.maxDiscount);
    discount = Math.min(discount, subtotalBeforeDiscount); // never discount below zero
    discount = Math.round(discount);
  }

  const subtotalAfterDiscount = subtotalBeforeDiscount - discount;
  const serviceCharge = Math.round(subtotalAfterDiscount * (pricingConfig.serviceChargePercent / 100));
  const tax = Math.round((subtotalAfterDiscount + serviceCharge) * (pricingConfig.taxPercent / 100));
  const total = subtotalAfterDiscount + serviceCharge + tax;
  const depositDue = Math.round(total * (pricingConfig.depositPercent / 100));

  return {
    currency: pricingConfig.currency,
    nights,
    weekendNights,
    basePricePerNight: suite.basePricePerNight,
    baseTotal,
    weekendSurcharge,
    seasonalAdjustment,
    extraGuests,
    extraGuestCharge,
    subtotalBeforeDiscount,
    couponCode: coupon ? coupon.code : null,
    discount,
    subtotalAfterDiscount,
    serviceCharge,
    tax,
    total,
    depositDue
  };
}

module.exports = { nightsBetween, nightDates, isWeekendNight, seasonalAdjustmentForNight, calculateQuote };
