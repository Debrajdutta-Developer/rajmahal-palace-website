/* Run with: node tests/unit.test.js — no npm install required. */
const assert = require("assert");
const path = require("path");
const { rangesOverlap, roomsAvailable, assignRoom } = require(path.join(__dirname, "..", "src", "services", "inventoryService"));
const { signToken, verifyToken } = require(path.join(__dirname, "..", "src", "utils", "token"));
const { createLock } = require(path.join(__dirname, "..", "src", "utils", "lock"));
const { validateBookingInput } = require(path.join(__dirname, "..", "src", "validators", "bookingValidator"));

let passed = 0;
function test(name, fn) {
  try { fn(); console.log(`✓ ${name}`); passed++; }
  catch (e) { console.error(`✗ ${name}\n  ${e.message}`); process.exitCode = 1; }
}
async function asyncTest(name, fn) {
  try { await fn(); console.log(`✓ ${name}`); passed++; }
  catch (e) { console.error(`✗ ${name}\n  ${e.message}`); process.exitCode = 1; }
}

async function main() {
  console.log("--- date overlap semantics ---");
  test("identical ranges overlap", () => {
    assert.strictEqual(rangesOverlap("2026-09-10", "2026-09-13", "2026-09-10", "2026-09-13"), true);
  });
  test("adjacent ranges (checkout == checkin) do NOT overlap — check-in inclusive, check-out exclusive", () => {
    assert.strictEqual(rangesOverlap("2026-09-10", "2026-09-13", "2026-09-13", "2026-09-16"), false);
  });
  test("partial overlap at the start is detected", () => {
    assert.strictEqual(rangesOverlap("2026-09-10", "2026-09-15", "2026-09-05", "2026-09-11"), true);
  });

  console.log("\n--- room-level inventory ---");
  const twoRoomSuite = { id: "test-suite", name: "Test Suite", roomCount: 2, rooms: ["T-101", "T-102"] };

  test("first booking gets a room, not a blanket hold on the whole category", () => {
    assert.strictEqual(assignRoom([], twoRoomSuite, "2026-09-10", "2026-09-12"), "T-101");
  });
  test("a second overlapping booking gets the OTHER room", () => {
    const bookings = [{ id: "a", suiteId: "test-suite", roomNumber: "T-101", checkin: "2026-09-10", checkout: "2026-09-12", status: "PENDING" }];
    assert.strictEqual(assignRoom(bookings, twoRoomSuite, "2026-09-10", "2026-09-12"), "T-102");
  });
  test("a third overlapping booking is refused once both rooms are held", () => {
    const bookings = [
      { id: "a", suiteId: "test-suite", roomNumber: "T-101", checkin: "2026-09-10", checkout: "2026-09-12", status: "PENDING" },
      { id: "b", suiteId: "test-suite", roomNumber: "T-102", checkin: "2026-09-10", checkout: "2026-09-12", status: "CONFIRMED" }
    ];
    assert.strictEqual(assignRoom(bookings, twoRoomSuite, "2026-09-10", "2026-09-12"), null);
  });
  test("a REJECTED booking's room is available again", () => {
    const bookings = [
      { id: "a", suiteId: "test-suite", roomNumber: "T-101", checkin: "2026-09-10", checkout: "2026-09-12", status: "REJECTED" },
      { id: "b", suiteId: "test-suite", roomNumber: "T-102", checkin: "2026-09-10", checkout: "2026-09-12", status: "CONFIRMED" }
    ];
    assert.strictEqual(assignRoom(bookings, twoRoomSuite, "2026-09-10", "2026-09-12"), "T-101");
  });
  test("an EXPIRED booking's room is available again", () => {
    const bookings = [{ id: "a", suiteId: "test-suite", roomNumber: "T-101", checkin: "2026-09-10", checkout: "2026-09-12", status: "EXPIRED" }];
    assert.strictEqual(assignRoom(bookings, twoRoomSuite, "2026-09-10", "2026-09-12"), "T-101");
  });
  test("a CHECKED_OUT booking's room is available again (guest has left)", () => {
    const bookings = [{ id: "a", suiteId: "test-suite", roomNumber: "T-101", checkin: "2026-09-10", checkout: "2026-09-12", status: "CHECKED_OUT" }];
    assert.strictEqual(assignRoom(bookings, twoRoomSuite, "2026-09-10", "2026-09-12"), "T-101");
  });
  test("roomsAvailable reports an accurate count, not just yes/no", () => {
    const bookings = [{ id: "a", suiteId: "test-suite", roomNumber: "T-101", checkin: "2026-09-10", checkout: "2026-09-12", status: "CONFIRMED" }];
    assert.strictEqual(roomsAvailable(bookings, twoRoomSuite, "2026-09-10", "2026-09-12"), 1);
    assert.strictEqual(roomsAvailable(bookings, twoRoomSuite, "2026-09-20", "2026-09-22"), 2);
  });

  console.log("\n--- concurrency lock ---");
  await asyncTest("100 concurrent bookings for a 2-room suite: exactly 2 succeed, no duplicate room assignment", async () => {
    const withLock = createLock();
    let sharedBookings = [];
    const results = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        withLock(async () => {
          const room = assignRoom(sharedBookings, twoRoomSuite, "2026-10-01", "2026-10-03");
          if (!room) return { ok: false };
          await new Promise((r) => setTimeout(r, 1)); // simulate real I/O between check and write
          sharedBookings = [...sharedBookings, { id: `b${i}`, suiteId: "test-suite", roomNumber: room, checkin: "2026-10-01", checkout: "2026-10-03", status: "PENDING" }];
          return { ok: true, room };
        })
      )
    );
    const successes = results.filter((r) => r.ok);
    assert.strictEqual(successes.length, 2, `expected exactly 2 successes, got ${successes.length}`);
    assert.strictEqual(new Set(successes.map((r) => r.room)).size, 2, "must be 2 DIFFERENT rooms, not the same one twice");
  });

  console.log("\n--- admin session tokens ---");
  test("a freshly signed token verifies successfully", () => {
    const t = signToken({ role: "admin", exp: Date.now() + 10000 }, "secret123");
    assert.strictEqual(verifyToken(t, "secret123").role, "admin");
  });
  test("an expired token is rejected", () => {
    const t = signToken({ role: "admin", exp: Date.now() - 1000 }, "secret123");
    assert.strictEqual(verifyToken(t, "secret123"), null);
  });
  test("a token verified with the wrong secret is rejected", () => {
    const t = signToken({ role: "admin", exp: Date.now() + 10000 }, "secret123");
    assert.strictEqual(verifyToken(t, "wrong-secret"), null);
  });
  test("a tampered token is rejected", () => {
    const t = signToken({ role: "admin", exp: Date.now() + 10000 }, "secret123");
    assert.strictEqual(verifyToken(t.slice(0, -2) + "xx", "secret123"), null);
  });

  console.log("\n--- input validation ---");
  test("a well-formed booking passes validation", () => {
    const { valid } = validateBookingInput({ name: "A Guest", phone: "+919876543210", suiteId: "lake-view-room", checkin: "2026-09-10", checkout: "2026-09-12", amount: "15000" });
    assert.strictEqual(valid, true);
  });
  test("missing name is rejected", () => {
    const { valid, errors } = validateBookingInput({ phone: "+919876543210", suiteId: "x", checkin: "2026-09-10", checkout: "2026-09-12", amount: "15000" });
    assert.strictEqual(valid, false);
    assert.ok(errors.some((e) => e.includes("Name")));
  });
  test("malformed date is rejected", () => {
    const { valid, errors } = validateBookingInput({ name: "A", phone: "+919876543210", suiteId: "x", checkin: "not-a-date", checkout: "2026-09-12", amount: "15000" });
    assert.strictEqual(valid, false);
    assert.ok(errors.some((e) => e.includes("Check-in")));
  });
  test("amount is no longer part of client-submitted booking input at all — the pricing engine computes it server-side (see the pricing engine test block below), so submitting one has no effect either way", () => {
    const { valid, clean } = validateBookingInput({ name: "A", phone: "+919876543210", suiteId: "x", checkin: "2026-09-10", checkout: "2026-09-12", amount: "-500" });
    assert.strictEqual(valid, true); // a client-sent amount field, however malformed, is simply not read
    assert.strictEqual(clean.amount, undefined);
  });
  test("HTML tags are stripped from name and notes", () => {
    const { clean } = validateBookingInput({ name: "Evil<script>alert(1)</script>Guest", notes: "<img src=x>hi", phone: "+919876543210", suiteId: "x", checkin: "2026-09-10", checkout: "2026-09-12", amount: "15000" });
    assert.strictEqual(clean.name, "Evilalert(1)Guest");
    assert.strictEqual(clean.notes, "hi");
  });

  console.log("\n--- password hashing (Node's built-in scrypt — see src/utils/password.js header for why not bcrypt/argon2) ---");
  const { hash: hashPassword, verify: verifyPassword } = require(path.join(__dirname, "..", "src", "utils", "password"));
  test("a hashed password verifies against the original", () => {
    const h = hashPassword("correct-horse-battery-staple");
    assert.strictEqual(verifyPassword("correct-horse-battery-staple", h), true);
  });
  test("the wrong password fails verification", () => {
    const h = hashPassword("correct-horse-battery-staple");
    assert.strictEqual(verifyPassword("wrong-password", h), false);
  });
  test("the stored hash is never the plaintext password", () => {
    const h = hashPassword("correct-horse-battery-staple");
    assert.ok(!h.includes("correct-horse-battery-staple"));
  });
  test("hashing the same password twice produces different hashes (random salt)", () => {
    assert.notStrictEqual(hashPassword("same-password"), hashPassword("same-password"));
  });
  test("garbage/malformed stored hash never throws, just fails verification", () => {
    assert.strictEqual(verifyPassword("anything", "not-a-real-hash"), false);
    assert.strictEqual(verifyPassword("anything", ""), false);
    assert.strictEqual(verifyPassword("anything", null), false);
  });

  console.log("\n--- S3 SigV4 signing logic (real algorithm, unit-tested for correctness properties — NOT end-to-end tested against a real bucket, see S3CompatibleStorageProvider.js header) ---");
  const { signRequestV4 } = require(path.join(__dirname, "..", "src", "services", "storage", "S3CompatibleStorageProvider"));
  const baseSignArgs = { method: "PUT", host: "s3.example.com", path: "/bucket/key.jpg", region: "auto", service: "s3", accessKeyId: "AKIAEXAMPLE", secretAccessKey: "secretkey123", payload: Buffer.from("hello world") };
  test("signing is deterministic within the same second (same inputs -> same signature)", () => {
    // amz-date has second resolution, so two calls in the same tick should match.
    const a = signRequestV4(baseSignArgs).Authorization;
    const b = signRequestV4(baseSignArgs).Authorization;
    assert.strictEqual(a, b);
  });
  test("changing the payload changes the signature", () => {
    const a = signRequestV4(baseSignArgs).Authorization;
    const b = signRequestV4({ ...baseSignArgs, payload: Buffer.from("different content") }).Authorization;
    assert.notStrictEqual(a, b);
  });
  test("changing the secret key changes the signature", () => {
    const a = signRequestV4(baseSignArgs).Authorization;
    const b = signRequestV4({ ...baseSignArgs, secretAccessKey: "a-different-secret" }).Authorization;
    assert.notStrictEqual(a, b);
  });
  test("changing the HTTP method changes the signature", () => {
    const a = signRequestV4(baseSignArgs).Authorization;
    const b = signRequestV4({ ...baseSignArgs, method: "GET" }).Authorization;
    assert.notStrictEqual(a, b);
  });
  test("changing the path changes the signature", () => {
    const a = signRequestV4(baseSignArgs).Authorization;
    const b = signRequestV4({ ...baseSignArgs, path: "/bucket/different-key.jpg" }).Authorization;
    assert.notStrictEqual(a, b);
  });
  test("the payload hash header matches SHA-256 of the actual payload", () => {
    const headers = signRequestV4(baseSignArgs);
    const expected = require("crypto").createHash("sha256").update(baseSignArgs.payload).digest("hex");
    assert.strictEqual(headers["x-amz-content-sha256"], expected);
  });
  test("the Authorization header has the expected AWS4-HMAC-SHA256 shape", () => {
    const auth = signRequestV4(baseSignArgs).Authorization;
    assert.ok(auth.startsWith("AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/"));
    assert.ok(auth.includes("SignedHeaders="));
    assert.ok(auth.includes("Signature="));
  });

  console.log("\n--- migration record validation (scripts/migrate.js) ---");
  const { validateRecord } = require(path.join(__dirname, "..", "scripts", "migrate"));
  test("a well-formed legacy record passes validation", () => {
    const errors = validateRecord({ id: "abc", suiteId: "lake-view-room", roomNumber: "LVR-101", checkin: "2026-01-01", checkout: "2026-01-02", status: "CONFIRMED", amount: 15000 });
    assert.strictEqual(errors.length, 0);
  });
  test("a record with an unknown suite is rejected with a clear reason", () => {
    const errors = validateRecord({ id: "abc", suiteId: "not-a-real-suite", roomNumber: "X-1", checkin: "2026-01-01", checkout: "2026-01-02", status: "CONFIRMED", amount: 15000 });
    assert.ok(errors.some((e) => e.includes("unknown suite")));
  });
  test("a record with a room number that doesn't belong to its suite is rejected", () => {
    const errors = validateRecord({ id: "abc", suiteId: "lake-view-room", roomNumber: "MHS-301", checkin: "2026-01-01", checkout: "2026-01-02", status: "CONFIRMED", amount: 15000 });
    assert.ok(errors.some((e) => e.includes("does not exist")));
  });
  test("a record with a non-numeric amount is rejected", () => {
    const errors = validateRecord({ id: "abc", suiteId: "lake-view-room", roomNumber: "LVR-101", checkin: "2026-01-01", checkout: "2026-01-02", status: "CONFIRMED", amount: "not-a-number" });
    assert.ok(errors.some((e) => e.includes("amount")));
  });
  test("a record with an unrecognized status is rejected, not silently accepted", () => {
    const errors = validateRecord({ id: "abc", suiteId: "lake-view-room", roomNumber: "LVR-101", checkin: "2026-01-01", checkout: "2026-01-02", status: "SOME_MADE_UP_STATUS", amount: 15000 });
    assert.ok(errors.some((e) => e.includes("unrecognized status")));
  });

  console.log("\n--- pricing engine (pure calculation, server is the only source of truth for price) ---");
  const { calculateQuote, nightsBetween, isWeekendNight } = require(path.join(__dirname, "..", "src", "services", "pricingService"));
  const testSuite = { id: "test-suite", basePricePerNight: 10000, baseOccupancy: 2 };

  test("nightsBetween counts nights correctly", () => {
    assert.strictEqual(nightsBetween("2029-01-01", "2029-01-04"), 3);
  });
  test("isWeekendNight recognizes Friday and Saturday, not other days", () => {
    assert.strictEqual(isWeekendNight(new Date("2029-01-05T00:00:00Z")), true);  // Friday
    assert.strictEqual(isWeekendNight(new Date("2029-01-06T00:00:00Z")), true);  // Saturday
    assert.strictEqual(isWeekendNight(new Date("2029-01-04T00:00:00Z")), false); // Thursday
  });
  test("a simple 2-night midweek stay has no weekend surcharge", () => {
    const q = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-03", guests: 2 });
    assert.strictEqual(q.nights, 2);
    assert.strictEqual(q.weekendNights, 0);
    assert.strictEqual(q.baseTotal, 20000);
    assert.strictEqual(q.weekendSurcharge, 0);
  });
  test("a stay spanning Friday/Saturday adds the weekend surcharge for exactly those nights", () => {
    const q = calculateQuote({ suite: testSuite, checkin: "2029-01-05", checkout: "2029-01-07", guests: 2 });
    assert.strictEqual(q.weekendNights, 2);
    assert.strictEqual(q.weekendSurcharge, Math.round(10000 * 0.15 * 2));
  });
  test("extra guests beyond base occupancy are charged, guests within base occupancy are not", () => {
    const q1 = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-02", guests: 2 });
    assert.strictEqual(q1.extraGuestCharge, 0);
    const q2 = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-02", guests: 4 });
    assert.strictEqual(q2.extraGuests, 2);
    assert.ok(q2.extraGuestCharge > 0);
  });
  test("a seasonal PERCENTAGE rule adds the right amount only within its date range", () => {
    const seasonalRates = [{ roomTypeId: null, startDate: "2029-06-01", endDate: "2029-06-10", adjustmentType: "PERCENTAGE", adjustmentValue: 20, active: true }];
    const inSeason = calculateQuote({ suite: testSuite, checkin: "2029-06-01", checkout: "2029-06-02", guests: 2, seasonalRates });
    const outOfSeason = calculateQuote({ suite: testSuite, checkin: "2029-07-01", checkout: "2029-07-02", guests: 2, seasonalRates });
    assert.strictEqual(inSeason.seasonalAdjustment, 2000);
    assert.strictEqual(outOfSeason.seasonalAdjustment, 0);
  });
  test("a seasonal rule scoped to a DIFFERENT suite does not affect this one", () => {
    const seasonalRates = [{ roomTypeId: "some-other-suite", startDate: "2029-06-01", endDate: "2029-06-10", adjustmentType: "FIXED_PER_NIGHT", adjustmentValue: 5000, active: true }];
    const q = calculateQuote({ suite: testSuite, checkin: "2029-06-01", checkout: "2029-06-02", guests: 2, seasonalRates });
    assert.strictEqual(q.seasonalAdjustment, 0);
  });
  test("tax and service charge are computed on the discounted subtotal, not the pre-discount one", () => {
    const withoutCoupon = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-02", guests: 2 });
    const withCoupon = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-02", guests: 2, coupon: { code: "TEST", type: "FIXED_AMOUNT", value: 1000 } });
    assert.ok(withCoupon.tax < withoutCoupon.tax, "tax should be lower when a discount reduced the taxable subtotal");
  });
  test("a percentage coupon is capped by maxDiscount", () => {
    const q = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-02", guests: 2, coupon: { code: "BIG", type: "PERCENTAGE", value: 50, maxDiscount: 1000 } });
    assert.strictEqual(q.discount, 1000);
  });
  test("a discount can never exceed the subtotal (no negative totals)", () => {
    const q = calculateQuote({ suite: testSuite, checkin: "2029-01-01", checkout: "2029-01-02", guests: 2, coupon: { code: "HUGE", type: "FIXED_AMOUNT", value: 999999 } });
    assert.strictEqual(q.discount, q.baseTotal);
    assert.ok(q.total >= 0);
  });
  test("checkout not after checkin throws rather than returning a nonsense quote", () => {
    assert.throws(() => calculateQuote({ suite: testSuite, checkin: "2029-01-05", checkout: "2029-01-05", guests: 2 }));
  });

  console.log("\n--- coupon rule validation (pure — usage-count checks are DB-backed and tested in tests/rbac_and_guest.test.js) ---");
  const { validateCouponRules } = require(path.join(__dirname, "..", "src", "services", "couponService"));
  const activeCoupon = { code: "TEST10", active: true, validFrom: null, validUntil: null, minBookingAmount: 5000, applicableSuiteIds: null };
  test("a valid, active coupon with no restrictions passes", () => {
    assert.strictEqual(validateCouponRules(activeCoupon, { suiteId: "any-suite", subtotal: 10000 }).valid, true);
  });
  test("an inactive coupon is rejected", () => {
    assert.strictEqual(validateCouponRules({ ...activeCoupon, active: false }, { suiteId: "x", subtotal: 10000 }).valid, false);
  });
  test("a coupon used before its validFrom date is rejected", () => {
    const c = { ...activeCoupon, validFrom: "2030-01-01" };
    assert.strictEqual(validateCouponRules(c, { suiteId: "x", subtotal: 10000, now: new Date("2029-01-01") }).valid, false);
  });
  test("a coupon used after its validUntil date is rejected", () => {
    const c = { ...activeCoupon, validUntil: "2029-01-01" };
    assert.strictEqual(validateCouponRules(c, { suiteId: "x", subtotal: 10000, now: new Date("2029-06-01") }).valid, false);
  });
  test("a booking below the coupon's minimum amount is rejected", () => {
    assert.strictEqual(validateCouponRules(activeCoupon, { suiteId: "x", subtotal: 1000 }).valid, false);
  });
  test("a coupon restricted to specific suites is rejected for a different suite", () => {
    const c = { ...activeCoupon, applicableSuiteIds: ["lake-view-room"] };
    assert.strictEqual(validateCouponRules(c, { suiteId: "maharaja-suite", subtotal: 10000 }).valid, false);
    assert.strictEqual(validateCouponRules(c, { suiteId: "lake-view-room", subtotal: 10000 }).valid, true);
  });

  console.log(`\n${passed} passed`);
}

main();
