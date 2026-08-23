const crypto = require("crypto");

function findByUsername(database, username) {
  return database.prepare("SELECT * FROM users WHERE username = ?").get(username) || null;
}

function findById(database, id) {
  return database.prepare("SELECT * FROM users WHERE id = ?").get(id) || null;
}

function listAll(database) {
  return database.prepare("SELECT id, username, role, active, created_at, token_version, failed_login_count, locked_until FROM users ORDER BY created_at").all();
}

function count(database) {
  return database.prepare("SELECT COUNT(*) as n FROM users").get().n;
}

function insert(database, { username, passwordHash, role }) {
  const id = crypto.randomUUID();
  database
    .prepare("INSERT INTO users (id, username, password_hash, role, active, created_at, token_version) VALUES (?, ?, ?, ?, 1, ?, 1)")
    .run(id, username, passwordHash, role, new Date().toISOString());
  return id;
}

function setActive(database, id, active) {
  database.prepare("UPDATE users SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
}

function setPassword(database, id, passwordHash) {
  database.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, id);
}

function setRole(database, id, role) {
  database.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id);
}

/** Invalidates every previously issued token for this user — the token payload's version must match this to be accepted. */
function revokeSessions(database, id) {
  database.prepare("UPDATE users SET token_version = token_version + 1 WHERE id = ?").run(id);
}

function recordFailedLogin(database, username, lockAfter, lockMinutes) {
  const user = findByUsername(database, username);
  if (!user) return;
  const count = user.failed_login_count + 1;
  const lockedUntil = count >= lockAfter ? new Date(Date.now() + lockMinutes * 60 * 1000).toISOString() : user.locked_until;
  database.prepare("UPDATE users SET failed_login_count = ?, locked_until = ? WHERE id = ?").run(count, lockedUntil, user.id);
}

function clearFailedLogins(database, id) {
  database.prepare("UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?").run(id);
}

function isLocked(user) {
  return !!(user.locked_until && new Date(user.locked_until) > new Date());
}

module.exports = {
  findByUsername, findById, listAll, count, insert, setActive, setPassword, setRole,
  revokeSessions, recordFailedLogin, clearFailedLogins, isLocked
};
