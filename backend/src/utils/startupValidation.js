/* ============================================================
   Startup validation. Checked once, at boot, before the server
   starts accepting requests. In production, an insecure default
   secret is a hard stop, not a warning.
   ============================================================ */

const logger = require("./logger");

const INSECURE_TOKEN_SECRET = "change-this-in-production";

function validateStartupConfig(config) {
  const problems = [];

  if (config.admin.tokenSecret === INSECURE_TOKEN_SECRET) {
    problems.push("TOKEN_SECRET is still the insecure default — set a real random value in .env.");
  }
  if (!config.admin.password) {
    problems.push("ADMIN_PASSWORD is not set — the legacy login path and first-run SUPER_ADMIN creation both need it.");
  }
  if (config.env === "production" && config.cors.allowedOrigins.length === 0) {
    problems.push("CORS_ALLOWED_ORIGINS is empty in production — this currently allows requests from ANY origin.");
  }

  if (problems.length === 0) return;

  if (config.env === "production") {
    logger.error("startup_validation_failed", { problems });
    throw new Error(`Refusing to start in production with insecure configuration:\n  - ${problems.join("\n  - ")}`);
  }
  logger.warn("startup_validation_warning", { problems, note: "allowed in non-production only" });
}

module.exports = { validateStartupConfig };
