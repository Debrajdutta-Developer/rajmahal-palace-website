/* ============================================================
   Append-only audit log. No update/delete endpoint exists anywhere
   in the API for this file on purpose — an audit trail that can be
   edited from the admin UI isn't an audit trail.
   ============================================================ */

const fs = require("fs");
const crypto = require("crypto");
const config = require("../config");

function ensureFile() {
  fs.mkdirSync(config.paths.dataDir, { recursive: true });
  if (!fs.existsSync(config.paths.auditFile)) {
    fs.writeFileSync(config.paths.auditFile, "[]");
  }
}

function readAll() {
  ensureFile();
  return JSON.parse(fs.readFileSync(config.paths.auditFile, "utf8"));
}

/** action: short string like "booking.confirmed"; details: plain object, no secrets. */
function record(actor, action, details = {}) {
  ensureFile();
  const entries = readAll();
  entries.push({
    id: crypto.randomUUID(),
    actor,          // "admin" today — becomes a real user id once multi-role auth exists
    action,
    details,
    at: new Date().toISOString()
  });
  fs.writeFileSync(config.paths.auditFile, JSON.stringify(entries, null, 2));
}

module.exports = { readAll, record };
