/* ============================================================
   Booking service — DB-transactional (see backend/README.md ->
   "Concurrency"), and as of this phase, the price is always
   computed server-side via pricingService, never trusted from the
   client. See createBooking() below.

   STATUS MODEL — unchanged, still a deliberate simplification
   (see backend/README.md):
     PENDING -> CONFIRMED -> CHECKED_IN -> CHECKED_OUT
            -> REJECTED / EXPIRED / CANCELLED / NO_SHOW
   ============================================================ */

const bookingsRepo = require("../models/bookingsRepo");
const { findSuite } = require("../models/suites");
const { assignRoom, roomsAvailable } = require("./inventoryService");
const { transaction, getDb } = require("../db/connection");
const auditRepo = require("../models/auditRepo");
const guestToken = require("../utils/guestToken");
const pricingService = require("./pricingService");
const seasonalRatesRepo = require("../models/seasonalRatesRepo");
const couponsRepo = require("../models/couponsRepo");
const couponService = require("./couponService");

class BookingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function checkAvailability(suiteId, checkin, checkout) {
  const suite = findSuite(suiteId);
  if (!suite) throw new BookingError(400, "Unknown suite.");
  const database = getDb();
  if (!checkin || !checkout) {
    return { suiteId, roomCount: suite.roomCount, available: suite.roomCount, checkedDates: false };
  }
  const bookings = bookingsRepo.listActiveForRoomType(database, suiteId);
  const available = roomsAvailable(bookings, suite, checkin, checkout);
  return { suiteId, roomCount: suite.roomCount, available, checkedDates: true };
}

/**
 * Computes an authoritative price quote — the exact same calculation used
 * at actual booking time. Exposed to the frontend as a preview so the
 * guest sees real numbers before submitting, but the frontend's copy of
 * this quote is never trusted; createBooking() always recomputes it.
 */
function getQuote({ suiteId, checkin, checkout, guests, couponCode }) {
  const suite = findSuite(suiteId);
  if (!suite) throw new BookingError(400, "Unknown suite.");
  if (!checkin || !checkout || new Date(checkout) <= new Date(checkin)) {
    throw new BookingError(400, "Valid check-in and check-out dates are required.");
  }
  const database = getDb();
  const seasonalRates = seasonalRatesRepo.listActive(database);

  let coupon = null;
  let couponError = null;
  if (couponCode) {
    const baseQuoteForMinCheck = pricingService.calculateQuote({ suite, checkin, checkout, guests, seasonalRates });
    const result = couponService.validateCoupon(database, couponCode, {
      suiteId, subtotal: baseQuoteForMinCheck.subtotalBeforeDiscount, phone: null
    });
    if (result.valid) coupon = result.coupon;
    else couponError = result.reason;
  }

  const quote = pricingService.calculateQuote({ suite, checkin, checkout, guests, seasonalRates, coupon });
  return { ...quote, couponError };
}

async function createBooking({ name, phone, email, suiteId, checkin, checkout, guests, notes, paymentMethod, couponCode, screenshotFile, deleteUploadOnFailure }) {
  if (!name || !phone || !suiteId || !checkin || !checkout) {
    deleteUploadOnFailure();
    throw new BookingError(400, "Missing required booking details.");
  }
  if (new Date(checkout) <= new Date(checkin)) {
    deleteUploadOnFailure();
    throw new BookingError(400, "Check-out must be after check-in.");
  }
  if (!screenshotFile) {
    throw new BookingError(400, "A payment screenshot is required.");
  }
  const suite = findSuite(suiteId);
  if (!suite) {
    deleteUploadOnFailure();
    throw new BookingError(400, "Unknown suite.");
  }

  let result;
  try {
    result = transaction((database) => {
      const bookings = bookingsRepo.listActiveForRoomType(database, suiteId);
      const roomNumber = assignRoom(bookings, suite, checkin, checkout);
      if (!roomNumber) return { conflict: true };

      const seasonalRates = seasonalRatesRepo.listActive(database);
      let coupon = null;
      if (couponCode) {
        const preQuote = pricingService.calculateQuote({ suite, checkin, checkout, guests, seasonalRates });
        const couponResult = couponService.validateCoupon(database, couponCode, {
          suiteId, subtotal: preQuote.subtotalBeforeDiscount, phone
        });
        if (!couponResult.valid) return { couponError: couponResult.reason };
        coupon = couponResult.coupon;
      }
      const quote = pricingService.calculateQuote({ suite, checkin, checkout, guests, seasonalRates, coupon });

      const now = new Date().toISOString();
      const booking = {
        id: bookingsRepo.newId(),
        name, phone, email: email || "",
        suiteId, suiteName: suite.name, roomNumber,
        checkin, checkout,
        guests: guests || "2",
        notes: notes || "",
        amount: quote.depositDue,
        subtotal: quote.subtotalBeforeDiscount,
        taxAmount: quote.tax,
        discountAmount: quote.discount,
        totalPrice: quote.total,
        couponCode: coupon ? coupon.code : null,
        paymentMethod: paymentMethod || "unknown",
        screenshotFile,
        status: "PENDING",
        paymentStatus: "PENDING",
        createdAt: now,
        updatedAt: now
      };
      booking.guestToken = guestToken.issue(booking.id);
      bookingsRepo.insert(database, booking);

      if (coupon) couponsRepo.recordRedemption(database, coupon.code, booking.id, phone);

      return { conflict: false, booking, quote };
    });
  } catch (err) {
    deleteUploadOnFailure();
    throw new BookingError(500, "Could not save the booking. Please try again.");
  }

  if (result.couponError) {
    deleteUploadOnFailure();
    throw new BookingError(400, result.couponError);
  }
  if (result.conflict) {
    deleteUploadOnFailure();
    throw new BookingError(409, `Every ${suite.name} is already booked for those dates. Please try different dates or another suite.`);
  }
  return result.booking;
}

function listBookings() {
  return bookingsRepo.listAll(getDb());
}

function findBooking(id) {
  return bookingsRepo.findById(getDb(), id);
}

function findBookingByGuestToken(id, token) {
  const booking = bookingsRepo.findById(getDb(), id);
  if (!booking) return null;
  if (!guestToken.verify(id, token)) return null;
  return booking;
}

const ALLOWED_TRANSITIONS = {
  PENDING: ["CONFIRMED", "REJECTED", "EXPIRED"],
  CONFIRMED: ["CANCELLED", "CHECKED_IN", "NO_SHOW"],
  CHECKED_IN: ["CHECKED_OUT"],
  REJECTED: [],
  EXPIRED: [],
  CANCELLED: [],
  CHECKED_OUT: [],
  NO_SHOW: []
};

async function setStatus(id, nextStatus, actor = "admin") {
  let booking;
  try {
    booking = transaction((database) => {
      const current = bookingsRepo.findById(database, id);
      if (!current) return null;

      const allowed = ALLOWED_TRANSITIONS[current.status] || [];
      if (!allowed.includes(nextStatus)) {
        throw new BookingError(400, `Cannot move a ${current.status} booking to ${nextStatus}.`);
      }

      const paymentStatus = nextStatus === "CONFIRMED" ? "VERIFIED" : nextStatus === "REJECTED" ? "REJECTED" : current.paymentStatus;
      bookingsRepo.updateStatus(database, id, nextStatus, paymentStatus, new Date().toISOString());
      return { ...current, status: nextStatus, paymentStatus };
    });
  } catch (err) {
    if (err instanceof BookingError) throw err;
    throw new BookingError(500, "Could not update the booking.");
  }

  if (!booking) throw new BookingError(404, "Booking not found.");
  auditRepo.record(getDb(), actor, `booking.${nextStatus.toLowerCase()}`, { bookingId: id, roomNumber: booking.roomNumber });
  return booking;
}

async function requestCancellation(id, token) {
  const booking = findBookingByGuestToken(id, token);
  if (!booking) throw new BookingError(403, "Invalid or expired access link.");
  if (!["PENDING", "CONFIRMED"].includes(booking.status)) {
    throw new BookingError(400, `A ${booking.status.toLowerCase()} booking can't be cancelled.`);
  }
  return setStatus(id, "CANCELLED", `guest:${booking.phone}`);
}

module.exports = {
  BookingError, checkAvailability, getQuote, createBooking, listBookings, findBooking,
  findBookingByGuestToken, setStatus, requestCancellation, ALLOWED_TRANSITIONS
};
