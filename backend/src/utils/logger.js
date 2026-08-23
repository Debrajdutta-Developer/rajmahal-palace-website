/* ============================================================
   Minimal structured logger. One JSON object per line — easy to
   grep, easy to feed into any real log aggregator later without
   changing a single call site. Never logs request bodies, headers,
   or query strings, which could contain phone numbers, screenshots,
   or tokens — see middleware/observability.js for exactly what
   fields are logged per request.
   ============================================================ */

function log(level, message, meta = {}) {
  const line = { level, message, time: new Date().toISOString(), ...meta };
  const out = level === "error" ? console.error : console.log;
  out(JSON.stringify(line));
}

module.exports = {
  info: (message, meta) => log("info", message, meta),
  warn: (message, meta) => log("warn", message, meta),
  error: (message, meta) => log("error", message, meta)
};
