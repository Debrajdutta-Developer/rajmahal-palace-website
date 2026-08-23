-- 0002_pricing_coupons_and_auth.sql

-- Session revocation: bumping token_version invalidates every previously
-- issued token for that user, since the token payload carries the version
-- it was signed with and login-time verification checks it still matches.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;

-- Per-account lockout (distinct from the existing per-IP rate limit — this
-- one holds even if an attacker distributes the attempt across many IPs).
ALTER TABLE users ADD COLUMN failed_login_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN locked_until TEXT;

CREATE TABLE seasonal_rates (
  id                TEXT PRIMARY KEY,
  room_type_id      TEXT REFERENCES room_types(id),   -- NULL = applies to every suite
  start_date        TEXT NOT NULL,
  end_date          TEXT NOT NULL,
  adjustment_type   TEXT NOT NULL,                     -- PERCENTAGE | FIXED_PER_NIGHT
  adjustment_value  REAL NOT NULL,
  label             TEXT,
  active            INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX idx_seasonal_dates ON seasonal_rates(start_date, end_date);

CREATE TABLE coupons (
  code                  TEXT PRIMARY KEY,
  type                  TEXT NOT NULL,                 -- PERCENTAGE | FIXED_AMOUNT
  value                 REAL NOT NULL,
  min_booking_amount    REAL NOT NULL DEFAULT 0,
  max_discount          REAL,                            -- caps a PERCENTAGE discount's rupee value; NULL = uncapped
  valid_from            TEXT,
  valid_until           TEXT,
  usage_limit           INTEGER,                          -- NULL = unlimited
  per_user_limit        INTEGER,                          -- NULL = unlimited, keyed by phone number
  applicable_suite_ids  TEXT,                              -- JSON array of suite ids, or NULL = all suites
  active                INTEGER NOT NULL DEFAULT 1,
  created_at            TEXT NOT NULL
);

CREATE TABLE coupon_redemptions (
  id            TEXT PRIMARY KEY,
  coupon_code   TEXT NOT NULL REFERENCES coupons(code),
  booking_id    TEXT NOT NULL REFERENCES bookings(id),
  phone         TEXT NOT NULL,
  redeemed_at   TEXT NOT NULL
);
CREATE INDEX idx_redemptions_coupon ON coupon_redemptions(coupon_code);
CREATE INDEX idx_redemptions_phone ON coupon_redemptions(phone);

-- Full price breakdown per booking, computed server-side and stored so the
-- exact numbers a guest was quoted are preserved even if pricing rules
-- change later (a real hotel-accounting requirement, not decoration).
ALTER TABLE bookings ADD COLUMN subtotal REAL;
ALTER TABLE bookings ADD COLUMN tax_amount REAL;
ALTER TABLE bookings ADD COLUMN discount_amount REAL;
ALTER TABLE bookings ADD COLUMN total_price REAL;
ALTER TABLE bookings ADD COLUMN coupon_code TEXT;
