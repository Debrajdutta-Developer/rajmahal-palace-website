/* ============================================================
   Password hashing.

   HONESTY NOTE: the spec asked for Argon2id or bcrypt. Both are
   real npm packages requiring either native compilation or a
   registry install — unavailable in this sandbox (no network).
   This uses Node's built-in `crypto.scrypt` instead: a real,
   well-regarded, memory-hard KDF (RFC 7914), not a placeholder
   or a fake hash. It is a legitimate substitution, not the
   literal algorithm requested — swap this file for a bcrypt/
   argon2 call later if you want that specific library; nothing
   else needs to change since callers only see hash()/verify().
   ============================================================ */

const crypto = require("crypto");

const KEY_LEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 }; // OWASP-recommended-range interactive params

function hash(plainPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, KEY_LEN, SCRYPT_PARAMS).toString("hex");
  return `${salt}:${derived}`;
}

function verify(plainPassword, storedHash) {
  const [salt, derivedHex] = String(storedHash || "").split(":");
  if (!salt || !derivedHex) return false;
  const derived = crypto.scryptSync(plainPassword, salt, KEY_LEN, SCRYPT_PARAMS);
  const stored = Buffer.from(derivedHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored); // constant-time comparison, avoids timing attacks
}

module.exports = { hash, verify };
