/* ============================================================
   Signed token helpers — used for admin session tokens. No
   external JWT library needed: HMAC-SHA256 over a base64url
   JSON payload is plenty for a single-admin session token, and
   keeps the dependency list small.
   ============================================================ */

const crypto = require("crypto");

function signToken(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token, secret) {
  try {
    const [body, sig] = token.split(".");
    const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

module.exports = { signToken, verifyToken };
