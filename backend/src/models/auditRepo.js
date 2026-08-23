const crypto = require("crypto");

function record(database, actor, action, details = {}) {
  database
    .prepare("INSERT INTO audit_logs (id, actor, action, details, at) VALUES (?, ?, ?, ?, ?)")
    .run(crypto.randomUUID(), actor, action, JSON.stringify(details), new Date().toISOString());
}

function readAll(database) {
  const rows = database.prepare("SELECT * FROM audit_logs ORDER BY at DESC").all();
  return rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, details: JSON.parse(r.details || "{}"), at: r.at }));
}

module.exports = { record, readAll };
