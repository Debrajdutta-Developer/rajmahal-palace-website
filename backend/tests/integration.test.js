/* ============================================================
   Integration tests. Spins up the REAL app (src/app.js, completely
   unmodified) on a random free port, then exercises it with real
   HTTP requests — no mocking of Express, no stubbed responses.

   Run with: node tests/integration.test.js
   Requires: npm install (needs express/multer/cors/dotenv for real)

   Uses its own data/audit files (tests/.tmp-data) so it never
   touches your real bookings — safe to run against a dev database.
   ============================================================ */

const assert = require("assert");
const path = require("path");
const fs = require("fs");

// --- isolate test data from real data, and set required env before config loads ---
const TEST_DATA_DIR = path.join(__dirname, ".tmp-data");
fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
process.env.ADMIN_PASSWORD = "test-admin-password";
process.env.TOKEN_SECRET = "test-token-secret";
process.env.BOOKING_RATE_MAX = "1000"; // integration tests fire many requests from one "IP" (localhost)
process.env.LOGIN_RATE_MAX = "1000";
process.env.NODE_ENV = "test";

const configPath = path.join(__dirname, "..", "src", "config");
const config = require(configPath);
// Redirect storage to the isolated test dir (config reads env at load time; patch paths directly here).
config.paths.dataDir = TEST_DATA_DIR;
config.paths.uploadDir = path.join(TEST_DATA_DIR, "uploads");
config.paths.bookingsFile = path.join(TEST_DATA_DIR, "bookings.json");
config.paths.auditFile = path.join(TEST_DATA_DIR, "audit.json");
config.paths.sqliteFile = path.join(TEST_DATA_DIR, "rajmahal.db");
fs.mkdirSync(config.paths.uploadDir, { recursive: true });

const { createApp } = require(path.join(__dirname, "..", "src", "app"));

let passed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`✓ ${name}`); passed++; }
  catch (e) { console.error(`✗ ${name}\n  ${e.stack || e.message}`); process.exitCode = 1; }
}

function fakeJpegBlob() {
  // Minimal valid-enough JPEG header bytes + padding — the app only checks
  // declared MIME type + extension, not real image decoding.
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 0)]);
  return new Blob([bytes], { type: "image/jpeg" });
}

function bookingForm(overrides = {}) {
  const fd = new FormData();
  const fields = {
    name: "Integration Test Guest",
    phone: "+919876500000",
    suiteId: "lake-view-room",
    checkin: "2028-01-10",
    checkout: "2028-01-12",
    amount: "15000",
    paymentMethod: "upi",
    ...overrides
  };
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (overrides.screenshot !== null) fd.append("screenshot", overrides.screenshot || fakeJpegBlob(), "proof.jpg");
  return fd;
}

async function main() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const port = server.address().port;
  const base = `http://localhost:${port}`;

  try {
    console.log("--- health & versioning ---");
    await test("GET /health returns 200", async () => {
      const res = await fetch(`${base}/health`);
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.status, "ok");
    });
    await test("GET /api/v1/suites returns the 3-suite, 92-room inventory", async () => {
      const res = await fetch(`${base}/api/v1/suites`);
      const body = await res.json();
      assert.strictEqual(body.length, 3);
      assert.strictEqual(body.reduce((s, x) => s + x.roomCount, 0), 92);
    });
    await test("deprecated /api/suites alias still works", async () => {
      const res = await fetch(`${base}/api/suites`);
      assert.strictEqual(res.status, 200);
    });
    await test("unknown route returns a clean 404, not a crash", async () => {
      const res = await fetch(`${base}/totally/not/a/route`);
      assert.strictEqual(res.status, 404);
      const health = await fetch(`${base}/health`);
      assert.strictEqual(health.status, 200, "server must still be alive after a 404");
    });

    console.log("\n--- booking creation & real room assignment ---");
    let bookingId, roomNumber;
    await test("a valid booking gets a real, specific room number", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm() });
      assert.strictEqual(res.status, 201);
      const body = await res.json();
      assert.ok(/^LVR-\d{3}$/.test(body.roomNumber), `expected a room like LVR-101, got ${body.roomNumber}`);
      assert.strictEqual(body.status, "PENDING");
      bookingId = body.id;
      roomNumber = body.roomNumber;
    });
    await test("a second guest for the SAME dates gets a DIFFERENT room, not a conflict", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ name: "Second Guest" }) });
      assert.strictEqual(res.status, 201);
      const body = await res.json();
      assert.notStrictEqual(body.roomNumber, roomNumber);
    });
    await test("adjacent dates (checkout == next checkin) do not conflict on the same room pattern", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, {
        method: "POST",
        body: bookingForm({ name: "Adjacent Guest", suiteId: "maharaja-suite", checkin: "2028-01-12", checkout: "2028-01-15" })
      });
      assert.strictEqual(res.status, 201);
    });
    await test("malformed date is rejected with 400", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ checkin: "not-a-date" }) });
      assert.strictEqual(res.status, 400);
    });
    await test("missing screenshot is rejected with 400", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ screenshot: null }) });
      assert.strictEqual(res.status, 400);
    });
    await test("non-image upload is rejected with 400", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, {
        method: "POST",
        body: bookingForm({ screenshot: new Blob(["not an image"], { type: "text/plain" }) })
      });
      assert.strictEqual(res.status, 400);
    });
    await test("XSS-style name is sanitized in the stored/returned record", async () => {
      const res = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ name: "Evil<script>alert(1)</script>Guest", checkin: "2028-02-01", checkout: "2028-02-02" }) });
      const body = await res.json();
      assert.ok(!body.name.includes("<script>"));
    });

    console.log("\n--- admin auth & security ---");
    await test("wrong password is rejected with 401", async () => {
      const res = await fetch(`${base}/api/v1/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "wrong" }) });
      assert.strictEqual(res.status, 401);
    });
    let token;
    await test("correct password returns a usable token", async () => {
      const res = await fetch(`${base}/api/v1/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "test-admin-password" }) });
      assert.strictEqual(res.status, 200);
      token = (await res.json()).token;
      assert.ok(token);
    });
    await test("admin endpoints reject requests with no token", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings`);
      assert.strictEqual(res.status, 401);
    });
    await test("admin endpoints reject a tampered token", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${token}xxTAMPERED` } });
      assert.strictEqual(res.status, 401);
    });
    await test("a valid token can list bookings", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${token}` } });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.ok(body.length >= 2);
    });
    await test("screenshot access requires auth", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}/screenshot`);
      assert.strictEqual(res.status, 401);
    });
    await test("screenshot access works with a valid token", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}/screenshot`, { headers: { Authorization: `Bearer ${token}` } });
      assert.strictEqual(res.status, 200);
    });

    console.log("\n--- status transitions & audit log ---");
    await test("PENDING -> CONFIRMED is allowed", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CONFIRMED" }) });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.status, "CONFIRMED");
      assert.strictEqual(body.paymentStatus, "VERIFIED");
    });
    await test("CONFIRMED -> PENDING is rejected (illegal transition)", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "PENDING" }) });
      assert.strictEqual(res.status, 400);
    });
    await test("CONFIRMED -> CHECKED_IN is allowed", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CHECKED_IN" }) });
      assert.strictEqual(res.status, 200);
    });
    await test("unauthorized status-change attempt is rejected with 401", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "CHECKED_OUT" }) });
      assert.strictEqual(res.status, 401);
    });
    await test("audit log recorded the login and status changes", async () => {
      const res = await fetch(`${base}/api/v1/admin/audit-log`, { headers: { Authorization: `Bearer ${token}` } });
      const entries = await res.json();
      const actions = entries.map((e) => e.action);
      assert.ok(actions.includes("admin.login_success"));
      assert.ok(actions.includes("booking.confirmed"));
      assert.ok(actions.includes("booking.checked_in"));
    });

    console.log("\n--- real concurrent HTTP load (not in-process) ---");
    await test("15 real concurrent HTTP requests at a 12-room suite: exactly 12 succeed, no duplicate rooms", async () => {
      const requests = Array.from({ length: 15 }, (_, i) =>
        fetch(`${base}/api/v1/bookings`, {
          method: "POST",
          body: bookingForm({ name: `Rush Guest ${i}`, suiteId: "maharaja-suite", checkin: "2028-06-01", checkout: "2028-06-03" })
        })
      );
      const responses = await Promise.all(requests);
      const bodies = await Promise.all(responses.map((r) => r.json()));
      const successes = responses.filter((r) => r.status === 201);
      const conflicts = responses.filter((r) => r.status === 409);
      const rooms = bodies.filter((_, i) => responses[i].status === 201).map((b) => b.roomNumber);
      assert.strictEqual(successes.length, 12, `expected 12 successes, got ${successes.length}`);
      assert.strictEqual(conflicts.length, 3, `expected 3 conflicts, got ${conflicts.length}`);
      assert.strictEqual(new Set(rooms).size, 12, "duplicate room assignment detected under real concurrent load");
    });

  } finally {
    server.close();
  }

  console.log(`\n${passed} passed`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
