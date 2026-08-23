# Rajmahal Palace — Booking Backend

A modular Node/Express backend that handles bookings, holds real hotel rooms the instant a guest submits a payment screenshot, enforces that safely under concurrent load via real database transactions, and feeds an admin dashboard (with real role-based access control) and a token-gated guest portal. No card gateway, no third-party payment app.

## Architecture

```
backend/
├── server.js                entry point — just starts listening
├── src/
│   ├── app.js                 builds the Express app + runs DB bootstrap
│   ├── config/                  env vars (index.js) + RBAC permission matrix (rbac.js)
│   ├── db/
│   │   ├── connection.js          SQLite connection + migration runner + transaction()
│   │   ├── migrations/            .sql files, applied in order, tracked in _migrations
│   │   └── seeds/                 idempotent room inventory seed
│   ├── routes/                   HTTP route definitions only
│   ├── controllers/              thin HTTP layer
│   ├── services/                  business logic (booking, inventory, email, storage)
│   │   └── storage/                 StorageProvider interface + Local/S3 implementations
│   ├── models/                    data access — SQL repos (live) + legacy JSON stores (migration source only)
│   ├── middleware/                auth/RBAC, security headers, rate limiting, upload handling
│   ├── validators/                 input validation/sanitization
│   └── utils/                      locking, tokens, password hashing, guest tokens
├── scripts/
│   └── migrate.js                 JSON -> SQLite migration utility
├── tests/                          4 suites, 85 tests total, all real — see "Testing" below
├── data/                           rajmahal.db + legacy JSON files (gitignored)
└── uploads/                        local-disk screenshots (gitignored; unused if S3 configured)
```

## 1. Install & configure

```bash
cd backend
npm install
cp .env.example .env
```

Set `ADMIN_PASSWORD` and `TOKEN_SECRET` in `.env` (the file explains how to generate the latter). Everything else has a sane default.

## 2. Run it

```bash
npm start
```

On first startup this: runs any pending database migrations, seeds the 92-room inventory, and — if no user accounts exist yet — creates a real `SUPER_ADMIN` account named `admin` from `ADMIN_PASSWORD`. Runs at `http://localhost:4242`.

## 3. Database — read this before assuming it's PostgreSQL

**It's SQLite, not PostgreSQL.** This sandbox has no network access to install `pg`/Prisma or run a real Postgres server, so `src/db/connection.js` uses Node's built-in (experimental) `node:sqlite` module instead. This is a real, honest substitution, not a fake:

- Real SQL, real ACID transactions (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`), real indexes, real foreign keys.
- `BEGIN IMMEDIATE` genuinely serializes concurrent writers — including across separate OS *processes* on the same machine, which the old in-process JS lock could never do. That's a real capability upgrade.
- All migration SQL avoids SQLite-only syntax, so porting to Postgres later means rewriting `src/db/connection.js`'s connection/transaction logic and re-running the same `.sql` files (with trivial syntax adjustments) — not a redesign.

What it genuinely does **not** give you that Postgres would: multi-*machine* concurrency, managed backups/replication/connection pooling, or range/exclusion constraints (the room/date overlap check is still application SQL inside the transaction, not a database-enforced constraint).

**Status: implemented and tested** (as SQLite) — not "architecture prepared." Every booking/RBAC/guest-portal test in this repo runs against this real database, not a mock.

## 4. Migrating old JSON data

If you have bookings from before this phase (`data/bookings.json`), migrate them safely:

```bash
npm run migrate:dry-run   # reports what WOULD happen, writes nothing
npm run migrate           # actually writes it
```

Safe by construction — tested in `tests/migrate.test.js`:
- Never deletes or modifies the original JSON file.
- Every record is validated (unknown suite, room/suite mismatch, bad dates, bad status, non-numeric amount); invalid records are reported by ID and reason, never silently dropped or silently "fixed."
- Booking IDs and room assignments are preserved exactly.
- Running it twice doesn't duplicate anything (`INSERT OR IGNORE` on primary key).

## 5. Object storage — read this before assuming S3 is connected

`src/services/storage/` defines a `StorageProvider` interface with two implementations:

- **`LocalStorageProvider`** — real, used by default, fully tested (this is what every test in this repo exercises).
- **`S3CompatibleStorageProvider`** — implements real AWS Signature V4 request signing using only Node's built-in `crypto` (no SDK). The signing algorithm itself is unit-tested for correctness properties (deterministic, sensitive to every input, correct payload hashing, correct header shape) in `tests/unit.test.js`.

**Status: signing logic implemented and tested. End-to-end upload/download against a real bucket is NOT tested** — this sandbox has no network access and no real bucket credentials. If you set `STORAGE_ENDPOINT`/`STORAGE_BUCKET`/`STORAGE_ACCESS_KEY`/`STORAGE_SECRET_KEY`, verify it against your actual provider before trusting it in production, the way you would any new integration. Leave them blank and local storage is used, exactly as before.

Payment screenshots are never given a public URL either way — always served through the authenticated `/api/v1/admin/bookings/:id/screenshot` endpoint.

## 6. Real user accounts + RBAC

Two login paths:

1. **`{ username, password }`** — real user accounts, `scrypt`-hashed passwords (see "Password hashing" below), checked against the database. The path forward.
2. **`{ password }`** only, no username — the old shared-password login, kept working *only* because breaking the existing admin dashboard's login form the moment this shipped would violate "don't break the working system." Logs in as a synthetic `SUPER_ADMIN`, audit-logged as actor `legacy-admin` — never conflated with a real named user.

Seven roles exist (`src/config/rbac.js`): `SUPER_ADMIN`, `MANAGER`, `RECEPTION`, `ACCOUNTS`, `HOUSEKEEPING`, `MAINTENANCE`, `READ_ONLY`. Permissions are checked server-side on every protected route via `requirePermission()` — a hidden frontend button is not authorization. Current matrix:

| Permission | Who has it |
|---|---|
| `bookings:view` | SUPER_ADMIN, MANAGER, RECEPTION, ACCOUNTS, READ_ONLY |
| `bookings:screenshot:view` | SUPER_ADMIN, MANAGER, ACCOUNTS |
| `bookings:verify_payment` (Confirm/Reject) | SUPER_ADMIN, MANAGER, ACCOUNTS |
| `bookings:front_desk` (Check-In/Out/No-Show/Cancel) | SUPER_ADMIN, MANAGER, RECEPTION |
| `audit:view` | SUPER_ADMIN, MANAGER |
| `users:manage` | SUPER_ADMIN only |

`HOUSEKEEPING` and `MAINTENANCE` can log in but currently have zero permissions — there's no housekeeping/maintenance module built yet (see "Known limitations"), and granting them booking/guest access they don't need would violate least-privilege for no reason.

Tested exhaustively in `tests/rbac_and_guest.test.js`: every role against every protected endpoint, both allowed and denied cases, plus disabled-account login rejection.

### Password hashing

Uses Node's built-in `crypto.scrypt` (RFC 7914), not Argon2id/bcrypt as the original spec asked for — both are real npm packages needing either native compilation or a registry install, unavailable in this sandbox. `scrypt` is a legitimate, well-regarded memory-hard KDF, not a placeholder. Swap `src/utils/password.js` for a `bcrypt`/`argon2` call later if you want that specific library; nothing else needs to change, since callers only see `hash()`/`verify()`.

## 7. Pricing engine — the backend, not the browser, sets the price

`src/services/pricingService.js` is a pure calculation module (no I/O — trivially unit tested) computing: base rate × nights, a weekend surcharge (Fri/Sat nights), seasonal adjustments (admin-configurable date-range rules), extra-guest charges beyond each suite's base occupancy, a coupon discount, service charge, and GST — in that order, with tax computed on the post-discount subtotal.

**This closes a real gap that existed before this phase**: the backend used to accept whatever `amount` the guest's browser sent as the deposit, with zero server-side verification. It doesn't anymore — `amount` isn't even read from the request body. `GET /api/v1/pricing/quote` lets the frontend preview real numbers before submitting, but `POST /api/v1/bookings` always recomputes the price itself, inside the same database transaction as room assignment, and stores the full breakdown (`subtotal`, `taxAmount`, `discountAmount`, `totalPrice`) on the booking record. Tested: a booking submitted with a forged `amount=1` field is verified to have that field silently ignored, with the real server-computed deposit stored instead.

Rates and rules: `src/config/pricing.js` (weekend surcharge %, extra-guest rate, tax %, service charge %, deposit %) and `src/models/suites.js` (`basePricePerNight`, `baseOccupancy`, `maxOccupancy` per suite) are the two places to edit actual pricing policy. Seasonal rules are database-backed and admin-manageable via `/api/v1/admin/seasonal-rates` (`pricing:manage` permission).

## 8. Coupons

Server-side only, as required — a coupon's validity and discount amount are never trusted from the client. `src/services/couponService.js` checks: active status, date window, minimum booking amount, suite eligibility (pure, unit-tested), then total and per-user usage limits (database-backed). Redemption is recorded in the **same transaction** as the booking it applies to, which is what makes it race-safe: tested with 10 genuinely concurrent bookings all claiming a `usageLimit: 1` coupon — exactly 1 succeeds with the discount, the other 9 are cleanly refused, and the redemptions table shows exactly 1 row afterward.

Manage via `/api/v1/admin/coupons` (`coupons:manage` permission — `SUPER_ADMIN`/`MANAGER` only): create, disable, inspect usage. Supports `PERCENTAGE` (optionally capped by `maxDiscount`) and `FIXED_AMOUNT` types, `minBookingAmount`, `validFrom`/`validUntil`, `usageLimit`, `perUserLimit` (keyed by phone number), and `applicableSuiteIds`.

## 9. Admin session management

Beyond basic login, `SUPER_ADMIN` can, for any user:

- **Reset their password** (`POST /users/:id/reset-password`) — and this genuinely logs out every existing session for that user, not just changes the password: each user has a `token_version` counter, embedded in every token they're issued, and a reset bumps it. Tested: an old token stops working immediately after a reset, not just after it would have naturally expired.
- **Change their role** (`PATCH /users/:id/role`) — also revokes sessions, for the same reason (an old token's embedded role claim shouldn't outlive the actual role change).
- **Revoke sessions directly** (`POST /users/:id/revoke-sessions`) — same mechanism, callable on its own (e.g. "this laptop was stolen").
- **View login history** (`GET /users/:id/login-history`) — filtered from the audit log.

**Per-account lockout**, independent of the existing per-IP rate limiter: after `LOCK_AFTER_FAILED_ATTEMPTS` (default 5) failed attempts for one username, that account locks for `LOCK_MINUTES` (default 15) — tested to trigger even with the *correct* password on the next attempt, and to be independent of which IP the attempts came from.



No login system for guests. A signed, HMAC-based access token (`src/utils/guestToken.js`) is issued at booking time and returned in the booking response — tie it into your confirmation message/email/WhatsApp as a link like `/guest/{bookingId}?token={guestToken}`.

- `GET /api/v1/guest/bookings/:id?token=...` — view the booking (never exposes the raw screenshot file reference).
- `POST /api/v1/guest/bookings/:id/cancel` — request cancellation, only legal from `PENDING`/`CONFIRMED` (enforced by the same status machine everything else uses).

A token only works for the exact booking it was issued for — verified with a constant-time comparison, tested against both a wrong token and a token issued for a *different* booking (cross-guest access prevention).

**Not built:** an actual guest-facing HTML page consuming these endpoints — only the API exists. The public site has no guest portal UI yet.

## 10. Booking status model

Unchanged in shape from the previous phase — still a deliberate simplification, now enforced inside real DB transactions instead of a JS lock:

```
PENDING ──► CONFIRMED ──► CHECKED_IN ──► CHECKED_OUT
   │            │
   ├─► REJECTED ├─► CANCELLED
   │            └─► NO_SHOW
   └─► EXPIRED (hold timed out, never reviewed)
```

## 11. Concurrency

Every booking-creation and status-change request runs inside a real `BEGIN IMMEDIATE` transaction (`src/db/connection.js`). Proven at two levels:

- `tests/unit.test.js`: 100 simultaneous in-process attempts at a 2-room suite (using the standalone `createLock()` utility directly) → exactly 2 succeed, 2 distinct rooms.
- `tests/integration.test.js`: 15 genuinely concurrent **HTTP** requests (through Express, multer, the full pipeline, real SQLite transactions) at the real 12-room Maharaja Suite → exactly 12 succeed, 12 distinct rooms, 3 cleanly refused.

**Honest limit:** SQLite's write-serialization works across processes on one machine, not across multiple machines. See "Scaling beyond one process" below.

## 12. Testing

```bash
npm test                # all 5 suites, 118 tests
npm run test:unit        # pure logic — no npm install even required
npm run test:integration
npm run test:rbac
npm run test:migrate
npm run test:admin       # password reset/session revocation/lockout/coupon race safety
```

Nothing here is mocked. Every HTTP-level suite boots the real `createApp()` on a random free port and hits it with real `fetch()`. Test data is isolated to `tests/.tmp-data*/` directories and never touches your real database.

A note on methodology, since it caught a real bug in an earlier phase: HTTP-level tests issued from Node (via `fetch`) do **not** enforce browser CORS preflight behavior, so they can't catch a CORS misconfiguration. A full browser click-through (Playwright) is what caught one — worth keeping as a complementary check, not a redundant one.

## 13. API reference

`/api/v1/*` is blessed; `/api/*` (no version) is a deprecated alias for the pre-existing public/admin routes, kept for backward compatibility. `/api/v1/guest/*` is new in this phase and has no legacy alias (nothing depended on the old path).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health`, `/api/v1/health` | none | Uptime monitor target |
| GET | `/ready` | none | Real database query + email-configured check |
| GET | `/api/v1/suites` | none | Suite categories + room counts |
| GET | `/api/v1/availability` | none | Real room-level availability |
| GET | `/api/v1/pricing/quote` | none | Authoritative price preview (never trusted at booking time — recomputed) |
| POST | `/api/v1/bookings` | none | Create a booking (multipart + screenshot; price computed server-side) |
| GET | `/api/v1/guest/bookings/:id?token=` | guest token | View own booking |
| POST | `/api/v1/guest/bookings/:id/cancel` | guest token | Request cancellation |
| POST | `/api/v1/admin/login` | none | `{username,password}` or legacy `{password}` |
| GET | `/api/v1/admin/bookings` | `bookings:view` | List all bookings |
| GET | `/api/v1/admin/bookings/:id/screenshot` | `bookings:screenshot:view` | View payment proof |
| PATCH | `/api/v1/admin/bookings/:id` | `bookings:verify_payment` or `bookings:front_desk` (status-dependent) | Transition a booking |
| GET | `/api/v1/admin/audit-log` | `audit:view` | Full audit trail |
| GET/POST | `/api/v1/admin/users` | `users:manage` | List/create users |
| PATCH | `/api/v1/admin/users/:id/active` | `users:manage` | Enable/disable a user |
| POST | `/api/v1/admin/users/:id/reset-password` | `users:manage` | Reset password + revoke sessions |
| PATCH | `/api/v1/admin/users/:id/role` | `users:manage` | Change role + revoke sessions |
| POST | `/api/v1/admin/users/:id/revoke-sessions` | `users:manage` | Force logout |
| GET | `/api/v1/admin/users/:id/login-history` | `users:manage` | Login attempts for one user |
| GET/POST | `/api/v1/admin/coupons` | `coupons:manage` | List/create coupons |
| PATCH | `/api/v1/admin/coupons/:code/active` | `coupons:manage` | Enable/disable a coupon |
| GET | `/api/v1/admin/coupons/:code/usage` | `coupons:manage` | Redemption history |
| GET/POST | `/api/v1/admin/seasonal-rates` | `pricing:manage` | List/create seasonal pricing rules |
| PATCH | `/api/v1/admin/seasonal-rates/:id/active` | `pricing:manage` | Enable/disable a rule |

## 14. Security

- Real user accounts, `scrypt`-hashed passwords, constant-time verification.
- RBAC enforced server-side on every protected route, not just hidden UI.
- Signed, expiring session tokens (12h), version-checked against the user's current `token_version` — a password reset, role change, or explicit revocation genuinely invalidates old tokens immediately, not just eventually.
- Per-account lockout after repeated failed logins (independent of the existing per-IP rate limiter), plus separately-scoped guest access tokens.
- Rate limiting on login and booking submission (configurable).
- Uploads validated on MIME type **and** extension, capped at 8MB, buffered in memory (never trust a client filename).
- Payment screenshots never publicly reachable — always via an authenticated endpoint.
- Server-side input sanitization (HTML stripped, dates validated) — and as of this phase, **price is never trusted from the client at all**, not just validated: `amount` isn't even read from the booking request.
- Append-only audit log — no edit/delete endpoint exists for it, anywhere; now also covers login history, password resets, role changes, session revocations, and coupon/pricing changes.
- CSP (`default-src 'none'`, appropriate for a JSON-only API), plus the existing security headers, on every response.
- Every request gets a random ID (`X-Request-Id` header); every error response gets its own random `errorId` — safe to show the user, greppable in structured logs, without ever exposing what actually went wrong.
- 10MB hard request-size ceiling; sanitized error responses outside `NODE_ENV=development`; startup refuses to boot in production with a default `TOKEN_SECRET` or an open CORS policy.
- **Not implemented:** CSRF protection (not currently needed — no cookie-based sessions exist for CSRF to forge; tokens travel via `Authorization` header only), secure-cookie config (no cookies are used at all).

## 15. Deploying

Frontend: static, host anywhere. Backend: needs a **persistent disk** — the SQLite file and (if using local storage) screenshots are real files; an ephemeral free-tier disk will silently lose them on restart/redeploy. Update `payment.backendBaseUrl` (`js/content.js`) and `API_BASE` (`admin/js/admin.js`) to your deployed URL.

`.github/workflows/keep-alive.yml` pings `/health` every 5 minutes for platforms with a free-tier sleep timer (e.g. Render).

## 16. Scaling beyond one process

- **Real PostgreSQL**: `src/db/connection.js` is the only file that needs new guts (swap `node:sqlite` for a `pg` Pool); `src/models/*Repo.js` files need their SQL adjusted for Postgres syntax (minor — mostly parameter placeholders); nothing in `services/`/`controllers/`/`routes/` changes.
- **Redis-backed rate limiting**: `src/middleware/rateLimit.js`'s `createRateLimiter()` is the only consumer of the in-memory `Map` — swapping it for a Redis-backed store is a contained change. **Not implemented in this phase** — no Redis available to test against; the current in-memory limiter is correct for one process, and simply doesn't coordinate across multiple.
- **S3 object storage in production**: see "Object storage" above — code exists, needs real-bucket verification.

## 17. Known limitations (stated plainly, not hidden)

- **Database is SQLite, not PostgreSQL** — see "Database" above for exactly why and what's real regardless.
- **Object storage (S3) is signed-but-untested** — see "Object storage" above.
- **No invoicing** (PDF or otherwise) — pricing and coupons are now real and server-side (see sections 7–8), but no invoice document is generated. The full price breakdown is stored per booking (`subtotal`/`taxAmount`/`discountAmount`/`totalPrice`) and is queryable, just not rendered as a document.
- **No housekeeping or maintenance workflow** — the roles exist and can log in, but there's genuinely nothing for them to do yet; no room-cleaning state machine, no maintenance tickets.
- **No visual booking calendar or analytics/reporting dashboard beyond the 5 summary stats already in the admin UI.**
- **No notification center / retry queue** — WhatsApp is a manual one-click `wa.me` link (by design, per instruction not to scrape/automate a personal account); email is fire-and-forget with no delivery tracking.
- **No CSRF middleware, no Redis-backed rate limiting, no automated backup system** — see the relevant sections above for what's real instead and why each was deferred rather than faked. (CSP *is* now implemented — see "Security" above.)
- **No guest-facing HTML portal page** — only the guest API endpoints exist; nothing in `/` or `/admin` renders them yet.
- ~~Sessions aren't force-revocable~~ — **fixed this phase**: password resets, role changes, and explicit revocation all invalidate existing tokens immediately via `token_version`, not just at natural expiry. Tested.
