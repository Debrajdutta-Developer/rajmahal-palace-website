/* ============================================================
   App factory. Separated from server.js's "start listening" step
   so tests can create a fresh, isolated app instance on a random
   port instead of fighting over one fixed port / one process.
   ============================================================ */

const express = require("express");
const cors = require("cors");
const config = require("./config");
const { securityHeaders, requestSizeLimit, errorSanitizer } = require("./middleware/security");
const { requestId, requestLogger } = require("./middleware/observability");
const { validateStartupConfig } = require("./utils/startupValidation");
const routes = require("./routes");
const { getDb } = require("./db/connection");
const { seed } = require("./db/seeds/seedRooms");
const usersRepo = require("./models/usersRepo");
const { hash: hashPassword } = require("./utils/password");

function bootstrapDatabase() {
  const database = getDb(); // runs migrations as a side effect
  seed(database);

  // First-run convenience: if ADMIN_PASSWORD is set and no user accounts
  // exist yet, create a real SUPER_ADMIN account from it so there's a path
  // off the legacy password-only login without a manual setup step. Runs
  // once — after the first real user exists, this never fires again.
  if (config.admin.password && usersRepo.count(database) === 0) {
    usersRepo.insert(database, { username: "admin", passwordHash: hashPassword(config.admin.password), role: "SUPER_ADMIN" });
    console.log("✓ created initial SUPER_ADMIN user 'admin' from ADMIN_PASSWORD (change this password after first login)");
  }
}

function createApp() {
  validateStartupConfig(config);
  bootstrapDatabase();

  const app = express();
  app.use(requestId);
  app.use(requestLogger);

  const corsOptions = config.cors.allowedOrigins.length
    ? { origin: config.cors.allowedOrigins }
    : {};
  app.use(cors(corsOptions));

  app.use(securityHeaders);
  app.use(requestSizeLimit(10 * 1024 * 1024));
  app.use(express.json());

  routes.mount(app);

  app.use(errorSanitizer(config.env));

  return app;
}

module.exports = { createApp };
