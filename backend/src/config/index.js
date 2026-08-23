/* ============================================================
   Centralized config — every env var the backend reads is
   listed here, once, with a sane default where one is safe to
   have. Nothing else in src/ should call process.env directly.
   ============================================================ */

const path = require("path");

const ROOT = path.join(__dirname, "..", "..");

const config = {
  env: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT || 4242),

  admin: {
    password: process.env.ADMIN_PASSWORD || "",
    tokenSecret: process.env.TOKEN_SECRET || "change-this-in-production",
    tokenTtlMs: 12 * 60 * 60 * 1000, // 12h session
    lockAfterFailedAttempts: Number(process.env.LOCK_AFTER_FAILED_ATTEMPTS || 5),
    lockMinutes: Number(process.env.LOCK_MINUTES || 15)
  },

  // How long an unconfirmed booking holds its room before the hold
  // automatically expires and the room becomes bookable again.
  // Prevents a guest who uploads a bad/fake screenshot (or never
  // gets reviewed) from permanently squatting on real inventory.
  bookingHoldMinutes: Number(process.env.BOOKING_HOLD_MINUTES || 120),

  rateLimits: {
    // Per-IP. Defaults are sane for production; override in tests/CI
    // where many simulated "different guests" legitimately share one IP.
    bookingWindowMs: Number(process.env.BOOKING_RATE_WINDOW_MS || 10 * 60 * 1000),
    bookingMax: Number(process.env.BOOKING_RATE_MAX || 10),
    loginWindowMs: Number(process.env.LOGIN_RATE_WINDOW_MS || 15 * 60 * 1000),
    loginMax: Number(process.env.LOGIN_RATE_MAX || 10)
  },

  paths: {
    root: ROOT,
    dataDir: process.env.DATA_DIR || path.join(ROOT, "data"),
    uploadDir: process.env.UPLOAD_DIR || path.join(ROOT, "uploads"),
    bookingsFile: process.env.BOOKINGS_FILE || path.join(process.env.DATA_DIR || path.join(ROOT, "data"), "bookings.json"),
    auditFile: process.env.AUDIT_FILE || path.join(process.env.DATA_DIR || path.join(ROOT, "data"), "audit.json"),
    sqliteFile: process.env.SQLITE_FILE || path.join(process.env.DATA_DIR || path.join(ROOT, "data"), "rajmahal.db")
  },

  cors: {
    // Comma-separated list in production, e.g. "https://rajmahalpalace.com".
    // Empty/unset means "allow any origin" — fine for local dev, tighten
    // before going live (see backend/README.md → Security).
    allowedOrigins: (process.env.CORS_ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean)
  },

  upload: {
    maxSizeBytes: 8 * 1024 * 1024, // 8MB
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"],
    allowedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]
  },

  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || process.env.SMTP_USER || ""
  },

  // Reserved for a future migration — see backend/README.md → "Scaling
  // beyond one process". Not read or used anywhere yet; listed here so
  // .env.example documents the full intended shape up front.
  future: {
    databaseUrl: process.env.DATABASE_URL || "",
    storageEndpoint: process.env.STORAGE_ENDPOINT || "",
    storageBucket: process.env.STORAGE_BUCKET || "",
    storageAccessKey: process.env.STORAGE_ACCESS_KEY || "",
    storageSecretKey: process.env.STORAGE_SECRET_KEY || ""
  }
};

module.exports = config;
