/* ============================================================
   Security headers — a small, explicit equivalent to what Helmet
   provides, written by hand so it doesn't need a new dependency.
   ============================================================ */

const crypto = require("crypto");
const logger = require("../utils/logger");

function securityHeaders(_req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-XSS-Protection", "0"); // deliberately disabled per current browser guidance; CSP is the real defense
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  // This backend serves JSON only, never HTML — default-src 'none' is
  // correct and maximally strict for an API-only origin.
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  next();
}

/** Rejects request bodies over `maxBytes` before they're fully read, not after. */
function requestSizeLimit(maxBytes) {
  return (req, res, next) => {
    const len = Number(req.headers["content-length"] || 0);
    if (len > maxBytes) {
      return res.status(413).json({ error: "Request body too large." });
    }
    next();
  };
}

/**
 * Strips stack traces from error responses outside development, and gives
 * every error a random ID that IS safe to show the user (quote it to you,
 * grep your logs for it) without exposing what actually went wrong.
 */
function errorSanitizer(env) {
  return (err, req, res, _next) => {
    const errorId = crypto.randomUUID();
    logger.error("unhandled_error", { errorId, requestId: req.id, message: err.message, stack: env === "development" ? err.stack : undefined });
    const body = { error: "Something went wrong.", errorId };
    if (env === "development") body.detail = err.message;
    res.status(err.status || 500).json(body);
  };
}

module.exports = { securityHeaders, requestSizeLimit, errorSanitizer };
