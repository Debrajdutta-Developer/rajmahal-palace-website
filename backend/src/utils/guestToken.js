/* ============================================================
   Guest portal access tokens. A guest never gets a username/
   password — instead, the booking confirmation includes a signed
   token tied to that one booking ID. /guest/:bookingId requires
   this token as a query param; anyone without it (including a
   guest trying to guess another guest's booking ID) gets 403.

   Deliberately NOT time-limited by default (a guest should be able
   to view a confirmed stay months later for the invoice), but the
   verify function takes an optional maxAgeMs so a shorter-lived
   token can be issued for something more sensitive later if needed.
   ============================================================ */

const crypto = require("crypto");
const config = require("../config");

function issue(bookingId) {
  const payload = `${bookingId}.${Date.now()}`;
  const sig = crypto.createHmac("sha256", config.admin.tokenSecret).update(payload).digest("base64url");
  return Buffer.from(payload).toString("base64url") + "." + sig;
}

function verify(bookingId, token, maxAgeMs = null) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payloadB64, sig] = parts;
  let payload;
  try { payload = Buffer.from(payloadB64, "base64url").toString("utf8"); } catch { return false; }
  const expectedSig = crypto.createHmac("sha256", config.admin.tokenSecret).update(payload).digest("base64url");
  if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return false;

  const [tokenBookingId, issuedAtStr] = payload.split(".");
  if (tokenBookingId !== bookingId) return false; // token for a DIFFERENT booking — this is what stops cross-guest access
  if (maxAgeMs) {
    const issuedAt = Number(issuedAtStr);
    if (!Number.isFinite(issuedAt) || Date.now() - issuedAt > maxAgeMs) return false;
  }
  return true;
}

module.exports = { issue, verify };
