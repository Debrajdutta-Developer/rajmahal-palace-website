/* ============================================================
   Guest portal. No login system for guests — access is via the
   signed token issued at booking time (src/utils/guestToken.js).
   /api/v1/guest/bookings/:id requires ?token=... matching THAT
   booking; a token for a different booking, or no token, is a 403.
   ============================================================ */

const bookingService = require("../services/bookingService");

function guestSafeView(booking) {
  // Never return screenshotFile — a guest doesn't get to see the raw upload path,
  // and doesn't need to; they know what they uploaded.
  const { screenshotFile, guestToken, ...rest } = booking;
  return rest;
}

function getBooking(req, res) {
  const { id } = req.params;
  const { token } = req.query;
  const booking = bookingService.findBookingByGuestToken(id, token);
  if (!booking) return res.status(403).json({ error: "Invalid or expired access link." });
  res.json(guestSafeView(booking));
}

async function cancelBooking(req, res) {
  const { id } = req.params;
  const { token } = req.body || {};
  try {
    const booking = await bookingService.requestCancellation(id, token);
    res.json(guestSafeView(booking));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

module.exports = { getBooking, cancelBooking };
