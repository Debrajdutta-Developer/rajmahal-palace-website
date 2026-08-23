const express = require("express");
const router = express.Router();
const bookingController = require("../controllers/bookingController");
const { screenshotUpload } = require("../middleware/upload");
const { createRateLimiter } = require("../middleware/rateLimit");
const config = require("../config");

// A guest submitting more than a handful of bookings in a short window from
// one IP is almost certainly not a real string of genuine reservations.
const bookingLimiter = createRateLimiter({
  windowMs: config.rateLimits.bookingWindowMs,
  max: config.rateLimits.bookingMax,
  message: "Too many booking attempts — please wait a few minutes and try again."
});

router.get("/suites", bookingController.listSuites);
router.get("/availability", bookingController.getAvailability);
router.get("/pricing/quote", bookingController.getQuote);
router.post("/bookings", bookingLimiter, screenshotUpload("screenshot"), bookingController.createBooking);

module.exports = router;
