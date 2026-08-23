const { getDb } = require("../db/connection");
const couponsRepo = require("../models/couponsRepo");
const seasonalRatesRepo = require("../models/seasonalRatesRepo");
const auditRepo = require("../models/auditRepo");

const COUPON_TYPES = ["PERCENTAGE", "FIXED_AMOUNT"];

function listCoupons(_req, res) {
  res.json(couponsRepo.listAll(getDb()));
}

function createCoupon(req, res) {
  const { code, type, value, minBookingAmount, maxDiscount, validFrom, validUntil, usageLimit, perUserLimit, applicableSuiteIds } = req.body || {};
  if (!code || !type || value == null) return res.status(400).json({ error: "code, type, and value are required." });
  if (!COUPON_TYPES.includes(type)) return res.status(400).json({ error: `type must be one of: ${COUPON_TYPES.join(", ")}` });
  if (typeof value !== "number" || value <= 0) return res.status(400).json({ error: "value must be a positive number." });
  if (type === "PERCENTAGE" && value > 100) return res.status(400).json({ error: "A percentage discount can't exceed 100." });

  const database = getDb();
  if (couponsRepo.findByCode(database, code)) return res.status(409).json({ error: "A coupon with that code already exists." });

  couponsRepo.insert(database, { code, type, value, minBookingAmount, maxDiscount, validFrom, validUntil, usageLimit, perUserLimit, applicableSuiteIds });
  auditRepo.record(database, req.admin.username || req.admin.sub, "coupon.created", { code: code.toUpperCase(), type, value });
  res.status(201).json(couponsRepo.findByCode(database, code));
}

function setCouponActive(req, res) {
  const { active } = req.body || {};
  const database = getDb();
  const coupon = couponsRepo.findByCode(database, req.params.code);
  if (!coupon) return res.status(404).json({ error: "Coupon not found." });
  couponsRepo.setActive(database, req.params.code, !!active);
  auditRepo.record(database, req.admin.username || req.admin.sub, active ? "coupon.enabled" : "coupon.disabled", { code: coupon.code });
  res.json({ code: coupon.code, active: !!active });
}

function getCouponUsage(req, res) {
  const database = getDb();
  const coupon = couponsRepo.findByCode(database, req.params.code);
  if (!coupon) return res.status(404).json({ error: "Coupon not found." });
  res.json({ coupon, redemptions: couponsRepo.listRedemptions(database, req.params.code) });
}

function listSeasonalRates(_req, res) {
  res.json(seasonalRatesRepo.listAll(getDb()));
}

function createSeasonalRate(req, res) {
  const { roomTypeId, startDate, endDate, adjustmentType, adjustmentValue, label } = req.body || {};
  if (!startDate || !endDate || !adjustmentType || adjustmentValue == null) {
    return res.status(400).json({ error: "startDate, endDate, adjustmentType, and adjustmentValue are required." });
  }
  if (!["PERCENTAGE", "FIXED_PER_NIGHT"].includes(adjustmentType)) {
    return res.status(400).json({ error: "adjustmentType must be PERCENTAGE or FIXED_PER_NIGHT." });
  }
  const database = getDb();
  const id = seasonalRatesRepo.insert(database, { roomTypeId, startDate, endDate, adjustmentType, adjustmentValue, label });
  auditRepo.record(database, req.admin.username || req.admin.sub, "seasonal_rate.created", { id, startDate, endDate });
  res.status(201).json({ id });
}

function setSeasonalRateActive(req, res) {
  const { active } = req.body || {};
  const database = getDb();
  seasonalRatesRepo.setActive(database, req.params.id, !!active);
  auditRepo.record(database, req.admin.username || req.admin.sub, active ? "seasonal_rate.enabled" : "seasonal_rate.disabled", { id: req.params.id });
  res.json({ id: req.params.id, active: !!active });
}

module.exports = { listCoupons, createCoupon, setCouponActive, getCouponUsage, listSeasonalRates, createSeasonalRate, setSeasonalRateActive };
