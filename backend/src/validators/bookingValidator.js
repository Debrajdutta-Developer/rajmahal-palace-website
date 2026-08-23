/* ============================================================
   Validates and sanitizes booking input before it ever reaches the
   service layer. Rejects malformed dates, non-numeric amounts, and
   strips characters that have no business in a name/notes field.
   ============================================================ */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function stripTags(str) {
  return String(str || "").replace(/<[^>]*>/g, "").trim();
}

function validateBookingInput(body) {
  const errors = [];

  const name = stripTags(body.name).slice(0, 100);
  const phone = String(body.phone || "").replace(/[^\d+\s()-]/g, "").slice(0, 20);
  const email = stripTags(body.email).slice(0, 150);
  const notes = stripTags(body.notes).slice(0, 500);
  const suiteId = String(body.suiteId || "").slice(0, 50);
  const checkin = String(body.checkin || "");
  const checkout = String(body.checkout || "");
  const guests = String(body.guests || "2").replace(/[^\d]/g, "").slice(0, 2) || "2";
  const paymentMethod = ["upi", "bank", "whatsapp"].includes(body.paymentMethod) ? body.paymentMethod : "unknown";
  const couponCode = body.couponCode ? String(body.couponCode).toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 30) : null;

  if (!name) errors.push("Name is required.");
  if (!phone || phone.replace(/[^\d]/g, "").length < 7) errors.push("A valid phone number is required.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email address doesn't look valid.");
  if (!suiteId) errors.push("Suite is required.");
  if (!DATE_RE.test(checkin)) errors.push("Check-in date is invalid.");
  if (!DATE_RE.test(checkout)) errors.push("Check-out date is invalid.");

  return {
    valid: errors.length === 0,
    errors,
    // Deliberately no `amount` here anymore — the backend computes the
    // authoritative price via pricingService, never trusting a client-sent
    // figure. See bookingService.createBooking.
    clean: { name, phone, email, notes, suiteId, checkin, checkout, guests, paymentMethod, couponCode }
  };
}

module.exports = { validateBookingInput };
