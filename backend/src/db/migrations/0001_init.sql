-- 0001_init.sql
-- Core schema. Standard SQL, no SQLite-only extensions, so this is a
-- mechanical port to PostgreSQL later (see src/db/connection.js header).

CREATE TABLE room_types (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  room_count  INTEGER NOT NULL
);

CREATE TABLE rooms (
  id            TEXT PRIMARY KEY,           -- e.g. 'LVR-101'
  room_type_id  TEXT NOT NULL REFERENCES room_types(id),
  status        TEXT NOT NULL DEFAULT 'ACTIVE'   -- ACTIVE | INACTIVE (soft-deactivation, never deleted)
);
CREATE INDEX idx_rooms_room_type ON rooms(room_type_id);

CREATE TABLE users (
  id             TEXT PRIMARY KEY,
  username       TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,             -- scrypt "salt:hash", see src/utils/password.js
  role           TEXT NOT NULL,             -- SUPER_ADMIN | MANAGER | RECEPTION | ACCOUNTS | HOUSEKEEPING | MAINTENANCE | READ_ONLY
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL
);

CREATE TABLE bookings (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  phone            TEXT NOT NULL,
  email            TEXT,
  room_type_id     TEXT NOT NULL REFERENCES room_types(id),
  room_id          TEXT NOT NULL REFERENCES rooms(id),
  checkin          TEXT NOT NULL,
  checkout         TEXT NOT NULL,
  guests           TEXT,
  notes            TEXT,
  amount           REAL NOT NULL,
  payment_method   TEXT,
  screenshot_file  TEXT,
  status           TEXT NOT NULL,           -- PENDING | CONFIRMED | REJECTED | EXPIRED | CANCELLED | CHECKED_IN | CHECKED_OUT | NO_SHOW
  payment_status   TEXT NOT NULL,           -- PENDING | VERIFIED | REJECTED
  guest_token      TEXT,                    -- HMAC token for the guest portal, see src/utils/guestToken.js
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);
CREATE INDEX idx_bookings_room_dates ON bookings(room_id, checkin, checkout);
CREATE INDEX idx_bookings_room_type ON bookings(room_type_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_payment_status ON bookings(payment_status);
CREATE INDEX idx_bookings_phone ON bookings(phone);
CREATE INDEX idx_bookings_email ON bookings(email);
CREATE INDEX idx_bookings_checkin ON bookings(checkin);

CREATE TABLE audit_logs (
  id        TEXT PRIMARY KEY,
  actor     TEXT NOT NULL,
  action    TEXT NOT NULL,
  details   TEXT,                            -- JSON string
  at        TEXT NOT NULL
);
CREATE INDEX idx_audit_at ON audit_logs(at);
