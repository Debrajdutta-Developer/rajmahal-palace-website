/* ============================================================
   Admin authentication + RBAC + session revocation + lockout.

   Two login paths: real user accounts ({username,password}), and
   a legacy password-only path kept for backward compatibility
   (see backend/README.md "Real user accounts + RBAC").

   Token versioning: each user has a token_version counter. A
   token is only valid if its embedded version matches the user's
   CURRENT version — so revokeSessions() (bump the counter)
   invalidates every token issued before that instant, without a
   server-side session store.

   Per-account lockout: after N failed attempts for one username,
   that account locks for a cooldown — independent of the existing
   per-IP rate limiter, so an attacker spreading attempts across
   many IPs still gets stopped.
   ============================================================ */

const config = require("../config");
const { signToken, verifyToken } = require("../utils/token");
const { verify: verifyPassword } = require("../utils/password");
const { hasPermission } = require("../config/rbac");
const usersRepo = require("../models/usersRepo");
const auditRepo = require("../models/auditRepo");
const { getDb } = require("../db/connection");

function requireAdmin(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = token && verifyToken(token, config.admin.tokenSecret);
  if (!payload) return res.status(401).json({ error: "Not authenticated." });

  if (payload.sub !== "legacy-admin") {
    const user = usersRepo.findById(getDb(), payload.sub);
    if (!user || !user.active || user.token_version !== payload.tokenVersion) {
      return res.status(401).json({ error: "Session no longer valid — please log in again." });
    }
  }

  req.admin = payload;
  next();
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.admin) return res.status(401).json({ error: "Not authenticated." });
    if (!hasPermission(req.admin.role, permission)) {
      auditRepo.record(getDb(), req.admin.username || req.admin.sub, "authz.denied", { permission, path: req.path });
      return res.status(403).json({ error: "Your role does not have permission to do this." });
    }
    next();
  };
}

function login(req, res) {
  const database = getDb();
  const { username, password } = req.body || {};

  if (username) {
    const user = usersRepo.findByUsername(database, username);

    if (user && usersRepo.isLocked(user)) {
      auditRepo.record(database, username, "admin.login_blocked_locked", {});
      return res.status(423).json({ error: `Account locked due to repeated failed attempts. Try again after ${new Date(user.locked_until).toLocaleTimeString()}.` });
    }

    if (!user || !user.active || !verifyPassword(password || "", user.password_hash)) {
      if (user) usersRepo.recordFailedLogin(database, username, config.admin.lockAfterFailedAttempts, config.admin.lockMinutes);
      auditRepo.record(database, username || "unknown", "admin.login_failed", { ip: req.ip || "unknown" });
      return res.status(401).json({ error: "Incorrect username or password." });
    }

    usersRepo.clearFailedLogins(database, user.id);
    const token = signToken({ sub: user.id, username: user.username, role: user.role, tokenVersion: user.token_version, exp: Date.now() + config.admin.tokenTtlMs }, config.admin.tokenSecret);
    auditRepo.record(database, user.username, "admin.login_success", {});
    return res.json({ token, role: user.role, username: user.username });
  }

  // --- legacy shared password (see file header) ---
  if (!config.admin.password || password !== config.admin.password) {
    auditRepo.record(database, "unknown", "admin.login_failed", { ip: req.ip || "unknown" });
    return res.status(401).json({ error: "Incorrect password." });
  }
  const token = signToken({ sub: "legacy-admin", username: "legacy-admin", role: "SUPER_ADMIN", exp: Date.now() + config.admin.tokenTtlMs }, config.admin.tokenSecret);
  auditRepo.record(database, "legacy-admin", "admin.login_success", { legacy: true });
  res.json({ token, role: "SUPER_ADMIN", username: "legacy-admin" });
}

module.exports = { requireAdmin, requirePermission, login };
