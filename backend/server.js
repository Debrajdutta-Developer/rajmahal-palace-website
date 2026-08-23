/* ============================================================
   The Rajmahal Palace — booking backend, entry point.

   No card gateway, no third party — this server exists purely to:
   1. Hold a real, specific room the instant a guest submits a
      booking + payment screenshot — checked against actual room
      inventory (src/models/suites.js), not just "is this suite
      type busy".
   2. Serialize that check-and-hold so a crowd hitting the same
      dates at once still gets handled one at a time, correctly.
   3. Let you (the admin) see every booking, view the screenshot,
      confirm/reject/check-in/check-out it, and notify the guest.

   This file only starts listening — the app itself is built in
   src/app.js, kept separate so tests/ can spin up isolated
   instances on random ports. All real logic lives in src/
   (routes/controllers/services/models/middleware) — see
   backend/README.md for the full architecture map.
   ============================================================ */

require("dotenv").config();
const config = require("./src/config");
const { createApp } = require("./src/app");
const logger = require("./src/utils/logger");
const { closeDb } = require("./src/db/connection");

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`Rajmahal Palace booking backend running on http://localhost:${config.port} (${config.env})`);
});

function shutdown(signal) {
  logger.info("shutdown_started", { signal });
  server.close(() => {
    closeDb();
    logger.info("shutdown_complete", {});
    process.exit(0);
  });
  setTimeout(() => { logger.warn("shutdown_forced", {}); process.exit(1); }, 10000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
