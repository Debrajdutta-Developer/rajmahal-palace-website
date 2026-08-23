/* ============================================================
   Admin management + coupon concurrency tests. Real app, real
   HTTP, ephemeral port — same approach as the other integration
   suites. Run with: node tests/admin_management.test.js
   ============================================================ */

const assert = require("assert");
const path = require("path");
const fs = require("fs");

const TEST_DATA_DIR = path.join(__dirname, ".tmp-data-admin-mgmt");
fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
process.env.ADMIN_PASSWORD = "test-admin-password";
process.env.TOKEN_SECRET = "test-token-secret";
process.env.BOOKING_RATE_MAX = "1000";
process.env.LOGIN_RATE_MAX = "1000";
process.env.LOCK_AFTER_FAILED_ATTEMPTS = "3";
process.env.LOCK_MINUTES = "15";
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
  const fields = { name: "Admin Mgmt Guest", phone: "+919876522222", suiteId: "durbar-suite", checkin: "2029-04-01", checkout: "2029-04-02", paymentMethod: "upi", ...overrides };
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  fd.append("screenshot", fakeJpegBlob(), "proof.jpg");
  return fd;
}
async function login(base, creds) {
  const res = await fetch(`${base}/api/v1/admin/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(creds) });
  return res;
}

async function main() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://localhost:${server.address().port}`;

  try {
    const superToken = (await (await login(base, { password: "test-admin-password" })).json()).token;

    console.log("--- password reset revokes sessions ---");
    let userId, oldToken;
    await test("create a MANAGER user and log in as them", async () => {
      const res = await fetch(`${base}/api/v1/admin/users`, { method: "POST", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ username: "mgr_test", password: "originalpass1", role: "MANAGER" }) });
      userId = (await res.json()).id;
      oldToken = (await (await login(base, { username: "mgr_test", password: "originalpass1" })).json()).token;
      assert.ok(oldToken);
    });
    await test("old token works before the reset", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${oldToken}` } });
      assert.strictEqual(res.status, 200);
    });
    await test("SUPER_ADMIN resets the password", async () => {
      const res = await fetch(`${base}/api/v1/admin/users/${userId}/reset-password`, { method: "POST", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ newPassword: "brandnewpass2" }) });
      assert.strictEqual(res.status, 200);
    });
    await test("the OLD token is rejected after the reset (session revoked)", async () => {
      const res = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${oldToken}` } });
      assert.strictEqual(res.status, 401);
    });
    await test("logging in with the NEW password works", async () => {
      const res = await login(base, { username: "mgr_test", password: "brandnewpass2" });
      assert.strictEqual(res.status, 200);
    });
    await test("a non-SUPER_ADMIN cannot reset anyone's password", async () => {
      const mgrToken = (await (await login(base, { username: "mgr_test", password: "brandnewpass2" })).json()).token;
      const res = await fetch(`${base}/api/v1/admin/users/${userId}/reset-password`, { method: "POST", headers: { Authorization: `Bearer ${mgrToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ newPassword: "whatever123" }) });
      assert.strictEqual(res.status, 403);
    });

    console.log("\n--- role change revokes sessions too ---");
    let newToken;
    await test("role change also revokes the old session", async () => {
      newToken = (await (await login(base, { username: "mgr_test", password: "brandnewpass2" })).json()).token;
      const res = await fetch(`${base}/api/v1/admin/users/${userId}/role`, { method: "PATCH", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ role: "READ_ONLY" }) });
      assert.strictEqual(res.status, 200);
      const check = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${newToken}` } });
      assert.strictEqual(check.status, 401);
    });
    await test("after re-login, the new role's permissions actually apply (READ_ONLY can't confirm payments)", async () => {
      const freshToken = (await (await login(base, { username: "mgr_test", password: "brandnewpass2" })).json()).token;
      const bookRes = await fetch(`${base}/api/v1/bookings`, { method: "POST", body: bookingForm({ checkin: "2029-05-01", checkout: "2029-05-02" }) });
      const booking = await bookRes.json();
      const res = await fetch(`${base}/api/v1/admin/bookings/${booking.id}`, { method: "PATCH", headers: { Authorization: `Bearer ${freshToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "CONFIRMED" }) });
      assert.strictEqual(res.status, 403);
    });

    console.log("\n--- explicit session revocation (not tied to a password/role change) ---");
    await test("SUPER_ADMIN can revoke a user's sessions directly", async () => {
      const t = (await (await login(base, { username: "mgr_test", password: "brandnewpass2" })).json()).token;
      const revokeRes = await fetch(`${base}/api/v1/admin/users/${userId}/revoke-sessions`, { method: "POST", headers: { Authorization: `Bearer ${superToken}` } });
      assert.strictEqual(revokeRes.status, 200);
      const check = await fetch(`${base}/api/v1/admin/bookings`, { headers: { Authorization: `Bearer ${t}` } });
      assert.strictEqual(check.status, 401);
    });

    console.log("\n--- login history ---");
    await test("login history shows both successful and failed attempts for a user", async () => {
      await login(base, { username: "mgr_test", password: "wrong-password-on-purpose" });
      const res = await fetch(`${base}/api/v1/admin/users/${userId}/login-history`, { headers: { Authorization: `Bearer ${superToken}` } });
      const entries = await res.json();
      assert.ok(entries.some((e) => e.action === "admin.login_success"));
      assert.ok(entries.some((e) => e.action === "admin.login_failed"));
    });

    console.log("\n--- account lockout (LOCK_AFTER_FAILED_ATTEMPTS=3 for this test) ---");
    await test("3 failed attempts lock the account, even with the CORRECT password on the next try", async () => {
      await fetch(`${base}/api/v1/admin/users`, { method: "POST", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ username: "locktest", password: "correctpass1", role: "READ_ONLY" }) });
      for (let i = 0; i < 3; i++) {
        const res = await login(base, { username: "locktest", password: "wrongpass" });
        assert.strictEqual(res.status, 401);
      }
      const res = await login(base, { username: "locktest", password: "correctpass1" });
      assert.strictEqual(res.status, 423, "account should be locked (423) even with the right password now");
    });

    console.log("\n--- disabling a user ---");
    await test("a disabled user cannot log in even with the right password", async () => {
      const listRes = await fetch(`${base}/api/v1/admin/users`, { headers: { Authorization: `Bearer ${superToken}` } });
      const users = await listRes.json();
      const u = users.find((x) => x.username === "locktest");
      await fetch(`${base}/api/v1/admin/users/${u.id}/active`, { method: "PATCH", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ active: false }) });
      const res = await login(base, { username: "locktest", password: "correctpass1" });
      assert.notStrictEqual(res.status, 200);
    });

    console.log("\n--- coupon redemption race safety ---");
    await test("SUPER_ADMIN creates a usageLimit=1 coupon", async () => {
      const res = await fetch(`${base}/api/v1/admin/coupons`, { method: "POST", headers: { Authorization: `Bearer ${superToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ code: "RACE1", type: "FIXED_AMOUNT", value: 1000, usageLimit: 1 }) });
      assert.strictEqual(res.status, 201);
    });
    await test("10 concurrent bookings all using RACE1: exactly 1 gets the discount, the other 9 are refused", async () => {
      const requests = Array.from({ length: 10 }, (_, i) =>
        fetch(`${base}/api/v1/bookings`, {
          method: "POST",
          body: bookingForm({ name: `Race Guest ${i}`, suiteId: "lake-view-room", checkin: "2029-08-01", checkout: `2029-08-0${(i % 8) + 2}`, couponCode: "RACE1" })
        })
      );
      const responses = await Promise.all(requests);
      const successes = responses.filter((r) => r.status === 201);
      const failures = responses.filter((r) => r.status === 400);
      assert.strictEqual(successes.length + failures.length, 10);
      assert.strictEqual(successes.length, 1, `expected exactly 1 successful RACE1 redemption, got ${successes.length}`);
    });
    await test("coupon usage table shows exactly 1 redemption, not 0 or 2", async () => {
      const res = await fetch(`${base}/api/v1/admin/coupons/RACE1/usage`, { headers: { Authorization: `Bearer ${superToken}` } });
      const body = await res.json();
      assert.strictEqual(body.redemptions.length, 1);
    });

    console.log("\n--- CSP / observability headers present ---");
    await test("every response carries an X-Request-Id and a CSP header", async () => {
      const res = await fetch(`${base}/health`);
      assert.ok(res.headers.get("x-request-id"));
      assert.ok(res.headers.get("content-security-policy"));
    });

  } finally {
    server.close();
  }

  console.log(`\n${passed} passed`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
