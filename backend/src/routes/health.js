/* ============================================================
   Health & readiness. Deliberately cheap — no file reads, no
   database calls — so an uptime monitor can hit this every few
   minutes without adding real load. See backend/README.md ->
   "Keeping the free tier awake".
   ============================================================ */

const express = require("express");
const router = express.Router();
const mailService = require("../services/mailService");

router.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// /ready checks that the things the app actually depends on are in a usable
// state: a real database query (not just "the directory exists"), and
// whether email is configured. Still cheap — one trivial SELECT.
router.get("/ready", (_req, res) => {
  const { getDb } = require("../db/connection");
  let dbOk = false;
  try {
    getDb().prepare("SELECT 1").get();
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const ready = dbOk;
  res.status(ready ? 200 : 503).json({
    ready,
    checks: { database: dbOk, emailConfigured: mailService.isEnabled() }
  });
});

// Also exposed under /api/v1/health for clients that prefer everything
// under one namespace — same handler, same cost.
router.get("/api/v1/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

module.exports = router;
