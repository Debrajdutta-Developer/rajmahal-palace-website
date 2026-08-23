/* ============================================================
   RBAC + Guest Portal integration tests. Same approach as
   tests/integration.test.js: real app, real HTTP, ephemeral port,
   isolated data directory. Run with: node tests/rbac_and_guest.test.js
   ============================================================ */

const assert = require("assert");
const path = require("path");
const fs = require("fs");

const TEST_DATA_DIR = path.join(__dirname, ".tmp-data-rbac");
fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
process.env.ADMIN_PASSWORD = "test-admin-password";
process.env.TOKEN_SECRET = "test-token-secret";
process.env.BOOKING_RATE_MAX = "1000";
process.env.LOGIN_RATE_MAX = "1000";
process.env.NODE_ENV = "test";

const config = require(path.join(__dirname, "..", "src", "config"));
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
  return new Blob([Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50, 0)])], { type: "image/jpeg" });
}
function bookingForm(overrides = {}) {
  const fd = new FormData();
  const fields = { name: "RBAC Test Guest", phone: "+919876511111", suiteId: "durbar-suite", checkin: "2029-01-10", checkout: "2029-01-12", amount: "15000", paymentMethod: "upi", ...overrides };
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append("screenshot", fakeJpegBlob(), "proof.jpg");
  return fd;
}

async function login(base, creds) {
  const res = await fetch(`${base}/api/v1/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(creds) });
  if (!res.ok) return null;
  return (await res.json()).token;
}

async function main() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://localhost:${server.address().port}`;

  try {
    console.log("--- bootstrap ---");
    const superToken = await login(base, { password: "test-admin-password" });
    assert.ok(superToken, "legacy super-admin login should work");

    // Create one user per role for exhaustive permission testing.
    const roles = ["SUPER_ADMIN", "MANAGER", "RECEPTION", "ACCOUNTS", "HOUSEKEEPING", "MAINTENANCE", "READ_ONLY"];
    const tokens = {};
    await test("SUPER_ADMIN can create a user for every role", async () => {
      for (const role of roles) {
        const res = await fetch(`${base}/api/v1/admin/users`, {
          method: "POST",
          headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ username: `user_${role.toLowerCase()}`, password: "password1234", role })
        });
        assert.strictEqual(res.status, 201, `failed to create ${role}: ${await res.text()}`);
      }
    });
    for (const role of roles) {
      tokens[role] = await login(base, { username: `user_${role.toLowerCase()}`, password: "password1234" });
    }
    await test("every created role can log in and gets a token", () => {
      for (const role of roles) assert.ok(tokens[role], `${role} failed to get a token`);
    });

    console.log("\n--- a real booking to test permissions against ---");
    const createRes = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm() });
    const booking = await createRes.json();
    const bookingId = booking.id;
    const guestToken = booking.guestToken;

    console.log("\n--- RBAC matrix: bookings:view ---");
    await test("SUPER_ADMIN, MANAGER, RECEPTION, ACCOUNTS, READ_ONLY can view bookings; HOUSEKEEPING, MAINTENANCE cannot", async () => {
      const allowed = ["SUPER_ADMIN", "MANAGER", "RECEPTION", "ACCOUNTS", "READ_ONLY"];
      const denied = ["HOUSEKEEPING", "MAINTENANCE"];
      for (const role of allowed) {
        const res = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${tokens[role]}` } });
        assert.strictEqual(res.status, 200, `${role} should be able to view bookings`);
      }
      for (const role of denied) {
        const res = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${tokens[role]}` } });
        assert.strictEqual(res.status, 403, `${role} should NOT be able to view bookings`);
      }
    });

    console.log("\n--- RBAC matrix: screenshot access (financial — ACCOUNTS/MANAGER/SUPER_ADMIN only) ---");
    await test("RECEPTION and READ_ONLY cannot view payment screenshots", async () => {
      for (const role of ["RECEPTION", "READ_ONLY"]) {
        const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}/screenshot`, { headers: { Authorization: `Bearer ${tokens[role]}` } });
        assert.strictEqual(res.status, 403, `${role} should NOT see the screenshot`);
      }
    });
    await test("ACCOUNTS can view payment screenshots", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}/screenshot`, { headers: { Authorization: `Bearer ${tokens.ACCOUNTS}` } });
      assert.strictEqual(res.status, 200);
    });

    console.log("\n--- RBAC matrix: payment verification vs front-desk ops ---");
    await test("RECEPTION cannot confirm a payment (that's ACCOUNTS/MANAGER territory)", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.RECEPTION}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CONFIRMED" }) });
      assert.strictEqual(res.status, 403);
    });
    await test("ACCOUNTS can confirm a payment", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.ACCOUNTS}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CONFIRMED" }) });
      assert.strictEqual(res.status, 200);
    });
    await test("ACCOUNTS cannot check a guest in (that's RECEPTION/MANAGER territory)", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.ACCOUNTS}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CHECKED_IN" }) });
      assert.strictEqual(res.status, 403);
    });
    await test("RECEPTION can check a guest in", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.RECEPTION}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CHECKED_IN" }) });
      assert.strictEqual(res.status, 200);
    });

    console.log("\n--- RBAC matrix: user management is SUPER_ADMIN only ---");
    await test("MANAGER cannot create users", async () => {
      const res = await fetch(`${base}/api/v1/admin/users`, { method: "POST", headers: { Authorization: `Bearer ${tokens.MANAGER}`, "Content-Type": "application/json" }, body: JSON.stringify({ username: "sneaky", password: "password1234", role: "SUPER_ADMIN" }) });
      assert.strictEqual(res.status, 403);
    });
    await test("READ_ONLY cannot change any booking status", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings/${bookingId}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.READ_ONLY}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CHECKED_OUT" }) });
      assert.strictEqual(res.status, 403);
    });

    console.log("\n--- disabled accounts ---");
    let disabledUserId;
    await test("SUPER_ADMIN can disable a user", async () => {
      const listRes = await fetch(`${base}/api/v1/admin/users`, { headers: { Authorization: `Bearer ${superToken}` } });
      const users = await listRes.json();
      const u = users.find((x) => x.username === "user_reception");
      disabledUserId = u.id;
      const res = await fetch(`${base}/api/v1/admin/users/${u.id}/active`, { method: "PATCH", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ active: false }) });
      assert.strictEqual(res.status, 200);
    });
    await test("a disabled user's OLD token still works until it expires (session isn't force-revoked)... but they can no longer log in fresh", async () => {
      const res = await fetch(`${base}/api/v1/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "user_reception", password: "password1234" }) });
      assert.strictEqual(res.status, 401);
    });

    console.log("\n--- guest portal ---");
    await test("a guest can view their own booking with the correct token", async () => {
      const res = await fetch(`${base}/api/v1/guest/bookings/${bookingId}?token=${guestToken}`);
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.id, bookingId);
      assert.strictEqual(body.screenshotFile, undefined, "guest view must never expose the raw screenshot file path");
    });
    await test("a wrong token is rejected with 403", async () => {
      const res = await fetch(`${base}/api/v1/guest/bookings/${bookingId}?token=not-the-real-token`);
      assert.strictEqual(res.status, 403);
    });
    await test("a token issued for a DIFFERENT booking cannot access this one (cross-guest access prevention)", async () => {
      const otherRes = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ name: "Other Guest", checkin: "2029-02-01", checkout: "2029-02-02" }) });
      const otherBooking = await otherRes.json();
      const res = await fetch(`${base}/api/v1/guest/bookings/${bookingId}?token=${otherBooking.guestToken}`);
      assert.strictEqual(res.status, 403);
    });
    await test("a CHECKED_IN booking correctly CANNOT be cancelled directly by the guest (must go through front desk)", async () => {
      const res = await fetch(`${base}/api/v1/guest/bookings/${bookingId}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: guestToken }) });
      assert.strictEqual(res.status, 400, "CHECKED_IN -> CANCELLED is not a legal transition, and shouldn't silently succeed");
    });
    await test("a guest can request cancellation of their own CONFIRMED booking", async () => {
      // Deliberately a FRESH booking, confirmed but not yet checked in — the
      // shared `bookingId` above has already progressed to CHECKED_IN in
      // earlier tests, and CHECKED_IN correctly cannot be cancelled directly
      // (see ALLOWED_TRANSITIONS) — that's the app being correct, not a bug
      // to route around.
      const freshRes = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ name: "Cancel Test Guest", checkin: "2029-03-01", checkout: "2029-03-02" }) });
      const fresh = await freshRes.json();
      await fetch(`${base}/api/v1/admin/bookings/${fresh.id}`, { method: "PATCH", headers: { Authorization: `Bearer ${tokens.ACCOUNTS}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CONFIRMED" }) });

      const res = await fetch(`${base}/api/v1/guest/bookings/${fresh.id}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: fresh.guestToken }) });
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.status, "CANCELLED");
    });
    await test("cancellation audit-logs the guest as the actor, distinguishable from admin actions", async () => {
      const res = await fetch(`${base}/api/v1/admin/audit-log`, { headers: { Authorization: `Bearer ${superToken}` } });
      const entries = await res.json();
      const entry = entries.find((e) => e.action === "booking.cancelled");
      assert.ok(entry);
      assert.ok(entry.actor.startsWith("guest:"), `expected actor to start with 'guest:', got '${entry.actor}'`);
    });

  } finally {
    server.close();
  }

  console.log(`\n${passed} passed`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
