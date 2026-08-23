/* ============================================================
   A minimal in-memory rate limiter, keyed by IP. Fine for a single
   Node process; if you ever run multiple instances behind a load
   balancer, this needs to move to a shared store (Redis) since each
   process would otherwise track its own counts independently.
   ============================================================ */

function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map(); // ip -> { count, resetAt }

  // Periodically clear old entries so this Map doesn't grow forever.
  setInterval(() => {
    const now = Date.now();
    for (const [ip, entry] of hits) {
      if (entry.resetAt < now) hits.delete(ip);
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    let entry = hits.get(ip);
    if (!entry || entry.resetAt < now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(ip, entry);
    }
    entry.count++;
    if (entry.count > max) {
      return res.status(429).json({ error: message || "Too many requests — please try again shortly." });
    }
    next();
  };
}

module.exports = { createRateLimiter };
