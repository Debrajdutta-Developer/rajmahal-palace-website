const crypto = require("crypto");

function listActive(database) {
  const rows = database.prepare("SELECT * FROM seasonal_rates WHERE active = 1").all();
  return rows.map(rowToRule);
}

function listAll(database) {
  return database.prepare("SELECT * FROM seasonal_rates ORDER BY start_date").all().map(rowToRule);
}

function rowToRule(row) {
  return {
    id: row.id,
    roomTypeId: row.room_type_id,
    startDate: row.start_date,
    endDate: row.end_date,
    adjustmentType: row.adjustment_type,
    adjustmentValue: row.adjustment_value,
    label: row.label,
    active: !!row.active
  };
}

function insert(database, { roomTypeId, startDate, endDate, adjustmentType, adjustmentValue, label }) {
  const id = crypto.randomUUID();
  database.prepare(`
    INSERT INTO seasonal_rates (id, room_type_id, start_date, end_date, adjustment_type, adjustment_value, label, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `).run(id, roomTypeId || null, startDate, endDate, adjustmentType, adjustmentValue, label || null);
  return id;
}

function setActive(database, id, active) {
  database.prepare("UPDATE seasonal_rates SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
}

module.exports = { listActive, listAll, insert, setActive };
