/* ============================================================
   Pricing policy constants. Kept separate from pricingService.js
   (the calculation logic) so an admin-configurable version later
   just means loading these from the database instead of a file —
   the calculation code doesn't change.
   ============================================================ */

module.exports = {
  currency: "INR",
  weekendSurchargePercent: 15,     // Fri/Sat nights
  extraGuestChargePerNight: 2500,  // per guest beyond baseOccupancy, per night
  taxPercent: 12,                  // GST — applies to (base + weekend + seasonal + extra guest - discount)
  serviceChargePercent: 5,
  depositPercent: 20               // what's actually due at booking time; balance settled at checkout
};
