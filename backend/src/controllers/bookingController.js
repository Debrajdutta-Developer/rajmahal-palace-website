const crypto = require("crypto");
const path = require("path");
const bookingService = require("../services/bookingService");
const { SUITES } = require("../models/suites");
const { validateBookingInput } = require("../validators/bookingValidator");
const { getStorageProvider } = require("../services/storage");

function listSuites(_req, res) {
  res.json(SUITES.map((s) => ({ id: s.id, name: s.name, roomCount: s.roomCount })));
}

function getAvailability(req, res) {
  try {
    const { suiteId, checkin, checkout } = req.query;
    const result = bookingService.checkAvailability(suiteId, checkin, checkout);
    res.json(result);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

function getQuote(req, res) {
  try {
    const { suiteId, checkin, checkout, guests, couponCode } = req.query;
    const quote = bookingService.getQuote({ suiteId, checkin, checkout, guests, couponCode });
    res.json(quote);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

async function createBooking(req, res) {
  const { valid, errors, clean } = validateBookingInput(req.body);
  if (!valid) {
    return res.status(400).json({ error: errors.join(" ") });
  }
  if (!req.file) {
    return res.status(400).json({ error: "A payment screenshot is required." });
  }

  const storage = getStorageProvider();
  const ext = path.extname(req.file.originalname).toLowerCase() || ".jpg";
  const key = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;

  try {
    await storage.upload(key, req.file.buffer, req.file.mimetype);
  } catch (err) {
    return res.status(502).json({ error: "Could not save the payment screenshot. Please try again." });
  }

  const deleteUpload = () => { storage.delete(key).catch(() => {}); };

  try {
    const booking = await bookingService.createBooking({
      ...clean,
      screenshotFile: key,
      deleteUploadOnFailure: deleteUpload
    });
    const { screenshotFile, ...publicBooking } = booking;
    res.status(201).json(publicBooking);
  } catch (err) {
    deleteUpload();
    res.status(err.status || 500).json({ error: err.message || "Could not save the booking." });
  }
}

module.exports = { listSuites, getAvailability, getQuote, createBooking };
