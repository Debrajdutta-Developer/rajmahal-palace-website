/* ============================================================
   Route mounting. /api/v1/* is the blessed, documented API.
   /api/* (no version) is kept mounted to the exact same routers
   so nothing that was already deployed against the old paths
   breaks — but it's deprecated: new integrations should use
   /api/v1, and the old prefix should be removed in a future
   version once nothing depends on it. See backend/README.md.
   ============================================================ */

const express = require("express");
const bookingsRouter = require("./bookings");
const adminRouter = require("./admin");
const guestRouter = require("./guest");

function mount(app) {
  // Health checks stay unversioned and outside /api entirely — see
  // routes/health.js for why (uptime monitors expect a stable, simple path).
  app.use("/", require("./health"));

  const v1 = express.Router();
  v1.use("/", bookingsRouter);
  v1.use("/admin", adminRouter);
  v1.use("/guest", guestRouter); // new in this phase — no legacy alias needed, nothing depended on it before
  app.use("/api/v1", v1);

  // --- deprecated, unversioned alias — remove once nothing calls it ---
  const legacy = express.Router();
  legacy.use("/", bookingsRouter);
  legacy.use("/admin", adminRouter);
  app.use("/api", legacy);
}

module.exports = { mount };
