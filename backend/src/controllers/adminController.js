const config = require("../config");
const bookingService = require("../services/bookingService");
const mailService = require("../services/mailService");
const auditRepo = require("../models/auditRepo");
const usersRepo = require("../models/usersRepo");
const { hash: hashPassword } = require("../utils/password");
const { ROLES } = require("../config/rbac");
const { getDb } = require("../db/connection");
const { getStorageProvider } = require("../services/storage");

function listBookings(_req, res) {
  const bookings = bookingService.listBookings().map((b) => ({
    ...b,
    screenshotUrl: `/api/v1/admin/bookings/${b.id}/screenshot`
  }));
  res.json(bookings);
}

async function getScreenshot(req, res) {
  const booking = bookingService.findBooking(req.params.id);
  if (!booking || !booking.screenshotFile) return res.status(404).end();
  const file = await getStorageProvider().download(booking.screenshotFile);
  if (!file) return res.status(404).end();
  res.setHeader("Content-Type", file.contentType);
  res.end(file.buffer);
}

async function updateStatus(req, res) {
  const { status } = req.body || {};
  const allStatuses = ["CONFIRMED", "REJECTED", "CANCELLED", "CHECKED_IN", "CHECKED_OUT", "NO_SHOW"];
  if (!allStatuses.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${allStatuses.join(", ")}` });
  }
  try {
    const actor = req.admin.username || req.admin.sub;
    const booking = await bookingService.setStatus(req.params.id, status, actor);
    if (status === "CONFIRMED") mailService.sendConfirmationEmail(booking);
    res.json(booking);
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}

function getAuditLog(_req, res) {
  res.json(auditRepo.readAll(getDb()));
}

/* ---------------- User management (SUPER_ADMIN only, enforced in routes) ---------------- */

function listUsers(_req, res) {
  res.json(usersRepo.listAll(getDb()));
}

function createUser(req, res) {
  const { username, password, role } = req.body || {};
  if (!username || !password || !role) return res.status(400).json({ error: "username, password, and role are required." });
  if (!ROLES.includes(role)) return res.status(400).json({ error: `role must be one of: ${ROLES.join(", ")}` });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });

  const database = getDb();
  if (usersRepo.findByUsername(database, username)) {
    return res.status(409).json({ error: "That username is already taken." });
  }
  const id = usersRepo.insert(database, { username, passwordHash: hashPassword(password), role });
  auditRepo.record(database, req.admin.username || req.admin.sub, "user.created", { newUserId: id, username, role });
  res.status(201).json({ id, username, role });
}

function setUserActive(req, res) {
  const { active } = req.body || {};
  const database = getDb();
  const user = usersRepo.findById(database, req.params.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  usersRepo.setActive(database, req.params.id, !!active);
  auditRepo.record(database, req.admin.username || req.admin.sub, active ? "user.enabled" : "user.disabled", { userId: req.params.id, username: user.username });
  res.json({ id: user.id, username: user.username, active: !!active });
}

function resetPassword(req, res) {
  const { newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 8) return res.status(400).json({ error: "newPassword must be at least 8 characters." });
  const database = getDb();
  const user = usersRepo.findById(database, req.params.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  usersRepo.setPassword(database, user.id, hashPassword(newPassword));
  usersRepo.revokeSessions(database, user.id); // a password reset also logs out every existing session, deliberately
  auditRepo.record(database, req.admin.username || req.admin.sub, "user.password_reset", { userId: user.id, username: user.username });
  res.json({ id: user.id, username: user.username, message: "Password reset. All existing sessions for this user have been revoked." });
}

function setUserRole(req, res) {
  const { role } = req.body || {};
  if (!ROLES.includes(role)) return res.status(400).json({ error: `role must be one of: ${ROLES.join(", ")}` });
  const database = getDb();
  const user = usersRepo.findById(database, req.params.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  usersRepo.setRole(database, user.id, role);
  usersRepo.revokeSessions(database, user.id); // old token's role claim would otherwise outlive the change
  auditRepo.record(database, req.admin.username || req.admin.sub, "user.role_changed", { userId: user.id, username: user.username, oldRole: user.role, newRole: role });
  res.json({ id: user.id, username: user.username, role, message: "Role changed. All existing sessions for this user have been revoked." });
}

function revokeSessions(req, res) {
  const database = getDb();
  const user = usersRepo.findById(database, req.params.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  usersRepo.revokeSessions(database, user.id);
  auditRepo.record(database, req.admin.username || req.admin.sub, "user.sessions_revoked", { userId: user.id, username: user.username });
  res.json({ id: user.id, username: user.username, message: "All sessions revoked — this user must log in again." });
}

function getLoginHistory(req, res) {
  const database = getDb();
  const user = usersRepo.findById(database, req.params.id);
  if (!user) return res.status(404).json({ error: "User not found." });
  const entries = auditRepo.readAll(database).filter((e) =>
    e.actor === user.username && e.action.startsWith("admin.login")
  );
  res.json(entries);
}

module.exports = { listBookings, getScreenshot, updateStatus, getAuditLog, listUsers, createUser, setUserActive, resetPassword, setUserRole, revokeSessions, getLoginHistory };
