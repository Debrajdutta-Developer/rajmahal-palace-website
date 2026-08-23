const express = require("express");
const router = express.Router();
const { requireAdmin, requirePermission, login } = require("../middleware/auth");
const { createRateLimiter } = require("../middleware/rateLimit");
const adminController = require("../controllers/adminController");
const pricingAdminController = require("../controllers/pricingAdminController");
const config = require("../config");

const loginLimiter = createRateLimiter({
  windowMs: config.rateLimits.loginWindowMs,
  max: config.rateLimits.loginMax,
  message: "Too many login attempts — please wait 15 minutes."
});

router.post("/login", loginLimiter, login);

router.get("/bookings", requireAdmin, requirePermission("bookings:view"), adminController.listBookings);
router.get("/bookings/:id/screenshot", requireAdmin, requirePermission("bookings:screenshot:view"), adminController.getScreenshot);

function statusUpdatePermission(req, res, next) {
  const frontDesk = ["CHECKED_IN", "CHECKED_OUT", "NO_SHOW", "CANCELLED"];
  const needed = frontDesk.includes(req.body?.status) ? "bookings:front_desk" : "bookings:verify_payment";
  return requirePermission(needed)(req, res, next);
}
router.patch("/bookings/:id", requireAdmin, statusUpdatePermission, adminController.updateStatus);

router.get("/audit-log", requireAdmin, requirePermission("audit:view"), adminController.getAuditLog);

router.get("/users", requireAdmin, requirePermission("users:manage"), adminController.listUsers);
router.post("/users", requireAdmin, requirePermission("users:manage"), adminController.createUser);
router.patch("/users/:id/active", requireAdmin, requirePermission("users:manage"), adminController.setUserActive);
router.post("/users/:id/reset-password", requireAdmin, requirePermission("users:manage"), adminController.resetPassword);
router.patch("/users/:id/role", requireAdmin, requirePermission("users:manage"), adminController.setUserRole);
router.post("/users/:id/revoke-sessions", requireAdmin, requirePermission("users:manage"), adminController.revokeSessions);
router.get("/users/:id/login-history", requireAdmin, requirePermission("users:manage"), adminController.getLoginHistory);

router.get("/coupons", requireAdmin, requirePermission("coupons:manage"), pricingAdminController.listCoupons);
router.post("/coupons", requireAdmin, requirePermission("coupons:manage"), pricingAdminController.createCoupon);
router.patch("/coupons/:code/active", requireAdmin, requirePermission("coupons:manage"), pricingAdminController.setCouponActive);
router.get("/coupons/:code/usage", requireAdmin, requirePermission("coupons:manage"), pricingAdminController.getCouponUsage);

router.get("/seasonal-rates", requireAdmin, requirePermission("pricing:manage"), pricingAdminController.listSeasonalRates);
router.post("/seasonal-rates", requireAdmin, requirePermission("pricing:manage"), pricingAdminController.createSeasonalRate);
router.patch("/seasonal-rates/:id/active", requireAdmin, requirePermission("pricing:manage"), pricingAdminController.setSeasonalRateActive);

module.exports = router;
