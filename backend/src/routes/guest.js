const express = require("express");
const router = express.Router();
const guestController = require("../controllers/guestController");

router.get("/bookings/:id", guestController.getBooking);
router.post("/bookings/:id/cancel", guestController.cancelBooking);

module.exports = router;
