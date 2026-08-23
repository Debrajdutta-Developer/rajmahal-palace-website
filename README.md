# The Rajmahal Palace — Website

A multi-page, cinematic website for The Rajmahal Palace, a lake-palace hotel in Udaipur, Rajasthan — built with the real photography and film you provided. Vanilla HTML/CSS/JS, GSAP + ScrollTrigger for scroll animation, Lenis for smooth-scroll, plus a modular Node/Express backend that handles bookings, holds real hotel rooms the instant a payment is submitted, and feeds a separate admin dashboard for review and front-desk operations.

The backend is organized into `routes/controllers/services/models/middleware` (not one giant file), stores data in a real transactional SQL database, and has RBAC-protected admin roles plus a token-gated guest portal — see `backend/README.md` for the full architecture map, API reference, and an honest, section-by-section account of what's implemented-and-tested versus what would need real infrastructure (a production Postgres/S3/Redis setup) this sandbox doesn't have.

A `.github/workflows/keep-alive.yml` is included if you deploy the backend to a platform with a free-tier sleep timer (e.g. Render) — pings `/health` every 5 minutes so it never spins down.

## Run it

The public site is static (no build step), but **booking now requires the backend to be running** — without it, guests can't submit a payment screenshot and you can't see anything in the admin dashboard.

```bash
# 1. Start the backend (see backend/README.md for first-time setup)
cd backend && npm install && cp .env.example .env   # then edit .env
npm test                                              # optional but recommended — runs the real test suite
npm start                                             # runs on http://localhost:4242

# 2. In a separate terminal, serve the site
cd ..
python3 -m http.server 8080
# open http://localhost:8080
```

(Opening `index.html` directly via `file://` mostly works for browsing, but the booking flow needs a real server — see backend/README.md.)

## Pages

| Page | Purpose |
|---|---|
| `index.html` | Home — signature scroll-scrubbed hero, property overview, teasers |
| `suites.html` | All room/suite categories, pricing, features |
| `experience.html` | Dining, spa, gardens, evening lounge |
| `gallery.html` | Full photo/film grid with a keyboard-and-swipe lightbox |
| `contact.html` | Phone, email, address, embedded map, quick enquiry form |
| `booking.html` | Reservation form — pick a suite, pay by UPI/bank transfer, upload the payment screenshot to reserve it instantly |
| `admin/index.html` | **Not linked from the site nav** — your private dashboard: every booking, its screenshot, and Confirm/Reject buttons |

## Before this goes fully live — what to double-check

**Almost everything you'd want to change day-to-day lives in one file: `js/content.js`.**

- ✅ Your phone (`+91 85369 43389`) and email (`debrajdutta200de@gmail.com`) are already filled in and appear in the footer of every page, plus the Contact and Booking pages.
- ✅ **Payments** — your real UPI ID, QR image, and bank account details are already wired in (see Payments below). No gateway, no third party.
- ⚠️ **The backend must be running** for booking submission and the admin dashboard to work at all — see `backend/README.md`. This isn't optional anymore now that guests upload payment screenshots directly on-site.
- ⚠️ **Set a real `ADMIN_PASSWORD`** in `backend/.env` before you rely on the dashboard for anything — the example value is not safe to leave in place.
- ⚠️ **`contact.address`** is still a placeholder Udaipur lake-road address — replace it with your real address.
- ⚠️ **`suites`** — real names/descriptions are filled in, but the per-night prices are illustrative. Adjust to your real rates.
- `yearFounded`, `totalRooms`, `gardenAcres` — the counting stats on the homepage. Adjust if these aren't accurate for your property.

## Assets

Your uploaded photography and film have been organized into:

```
assets/
├── video/
│   ├── hero-aerial.mp4          scroll-scrubbed hero (re-encoded, dense keyframes)
│   ├── arrival-gateway.mp4      scroll-scrubbed — currently used in gallery only
│   ├── night-finale.mp4         scroll-scrubbed closing chapter on the homepage
│   ├── lobby-glide.mp4          autoplay loop — Durbar Hall section
│   ├── pool-waterlevel.mp4      autoplay loop — Pool & Gardens section
│   ├── royal-suite.mp4          autoplay loop — Maharaja Suite / experience
│   ├── suite-dusk.mp4, gardens-peacocks.mp4, lounge-room.mp4,
│   │   corridor-arches.mp4, brass-bowl-lotus.mp4   used across Experience & Gallery
└── img/
    ├── hero-poster.jpg          hero fallback poster / first frame
    ├── palace-dawn-aerial.jpg, elephant-statue-pool.jpg, courtyard-canals.jpg,
    │   jali-screens.jpg, bedroom-detail.jpg, lobby-dome-ceiling.jpg
```

Three clips (`hero-aerial.mp4`, `arrival-gateway.mp4`, `night-finale.mp4`) were re-encoded with dense keyframes for smooth scroll-scrubbing, using:

```bash
ffmpeg -i in.mp4 -vf scale=1920:-2 -g 1 -crf 20 -movflags +faststart -an out.mp4
```

If you later swap in new footage for a scroll-scrubbed section, re-encode it the same way first — `-g 1` forces a keyframe on every frame, which is what makes scrubbing feel smooth instead of jittery when the page jumps `currentTime` around during scroll.

**Every gallery/experience item is driven by `SITE_CONFIG.gallery` and `SITE_CONFIG.experiences` in `js/content.js`** — to add or re-tag any photo/video, edit the arrays there rather than the HTML.

## Payments & how a booking gets confirmed

By design, this site does **not** use a card payment gateway or any third-party payment app. Card networks legally require transactions to pass through a licensed Payment Aggregator (Razorpay, Cashfree, etc.) — building a custom "card straight into my account" flow isn't just impractical, it would mean handling raw card numbers yourself, which is both an RBI compliance violation and a serious security risk. So instead, guests pay bank-to-bank and confirm it themselves, on-site:

1. **They pay** — either scanning your real UPI QR (`assets/img/payment-qr.jpg`, tied to `debrajdutta1981@pnb`) or sending a direct NEFT/IMPS transfer to your account details (both editable in `js/content.js` under `payment`).
2. **They upload the screenshot** — right there on the booking page, no WhatsApp required. The moment they submit, the backend assigns them a specific real room (see **Room inventory**, below) and shows it to them immediately — that room is now held for every visitor, not just their own browser.
3. **You verify it** — in the admin dashboard (`/admin`), you see the booking, its room number, and the actual screenshot, and click Confirm or Reject.
4. **They find out** — click the **Notify (WhatsApp)** button next to any booking to send them their room number and status in one click, or set up automatic email confirmation (see `backend/README.md` → "Notifying guests") if you'd rather that happen without you lifting a finger.

A separate **WhatsApp** tab still exists for guests who'd rather just talk first before paying — but it's no longer the way payment gets confirmed.

None of this works without the backend running — see `backend/README.md` for setup.

## Admin Dashboard (`/admin`)

A private, password-protected page — deliberately not linked anywhere in the site's navigation — where you can see every booking as it comes in:

- Guest name, contact, suite, **assigned room number**, dates, deposit amount, and how they paid
- The actual payment screenshot they uploaded (click **Screenshot** to view it)
- Status-aware action buttons — **Confirm/Reject** on a pending booking, then **Check-In**, and later **Check-Out**, or **Cancel**/**No-Show** as appropriate — each only appears when that move is actually legal from the booking's current status
- A **Notify (WhatsApp)** button on every booking — opens a message to the guest's own number, pre-filled with their room number and current status, one click, no typing
- An **Audit Log** panel — every login attempt, confirmation, rejection, and status change, with who/what/when, and no way to edit it from the UI
- Live stats: total bookings, pending count, confirmed count, confirmed revenue, and arrivals in the next 7 days
- Search and filter by guest name, suite, or status

Log in with the `ADMIN_PASSWORD` you set in `backend/.env`. This dashboard is its own small app (`admin/index.html`, `admin/css/admin.css`, `admin/js/admin.js`) that talks to the same backend as the public booking page — deploy it alongside the rest of the site, or even on a completely separate domain if you'd prefer to keep it further away from the public site.

## Room inventory — real rooms, not just three categories

Early on this only tracked three *suite types* with no cap — which meant one booking of "Lake View Room" would have wrongly blocked all 52 other Lake View Rooms for that date. That's fixed: `backend/src/models/suites.js` is the actual source of truth, with 92 real, individually-numbered rooms (52 Lake View, 28 Durbar Suite, 12 Maharaja Suite — `LVR-101`, `DBS-201`, `MHS-301`, etc.). A guest is assigned a specific room the moment they submit, shown to them immediately and to you in the dashboard's Room column. See `backend/README.md` → "Room inventory & booking holds" if you ever need to change the counts.

A booking also now moves through a real front-desk lifecycle, not just pending/confirmed/rejected: `PENDING → CONFIRMED → CHECKED_IN → CHECKED_OUT`, with `CANCELLED`/`NO_SHOW`/`EXPIRED` as the other exits — each one only reachable from the states that legitimately lead there, enforced server-side. See `backend/README.md` → "Booking status model".

## Handling a crowd

If many guests try to book the same suite on the same date at once, submissions are processed one at a time through an internal lock — no two guests can ever be assigned the same room, and everyone past capacity gets a clean "fully booked" message instead of a false confirmation. This is proven with two automated tests, not just claimed: one fires 100 simultaneous in-process attempts at a 2-room suite, the other fires 15 genuinely concurrent **HTTP** requests at the real 12-room Maharaja Suite — both assert the exact right number succeed with zero duplicate room assignments. Run `npm test` inside `backend/` to see both pass yourself. Full explanation in `backend/README.md` → "Concurrency".

## Design system

Colors, fonts and easing curves are centralized as CSS custom properties at the top of `css/styles.css` (`:root`). The palette (sandstone rose, antique gold, deep maroon, lake teal, ivory) was pulled directly from your property photography rather than a generic template.

## Shared header/footer

`js/nav.js` builds the navigation bar and footer on every page from `SITE_CONFIG` — edit `nav`, `contact`, and `brand` in `content.js` once, and it updates everywhere. You don't need to touch the repeated markup in each HTML file.

## Accessibility

`prefers-reduced-motion: reduce` is genuinely honored:
- Preloader skips its animation and hides instantly.
- Scroll-scrubbing/pinning is disabled; the hero falls back to a slow Ken Burns zoom.
- Word/line reveal animations resolve to their final state immediately.
- Custom cursor is disabled (also disabled on any touch/coarse-pointer device).

The site also degrades gracefully if GSAP/ScrollTrigger fail to load for any reason (blocked CDN, offline testing, strict corporate firewall) — content becomes visible immediately instead of the page staying blank.

## Mobile behavior (≤768px or touch input)

Scroll-scrubbed pinning is unreliable on iOS Safari, so on touch devices the hero swaps to a poster + slow continuous Ken Burns zoom, while the text choreography still plays on scroll-into-view. Autoplay loop videos keep playing (muted, `playsinline`) exactly as on desktop.

## Deployment

Two pieces, deployed separately:

- **The site itself** (`index.html`, `booking.html`, `admin/`, etc.) — fully static, host it anywhere: Netlify, Vercel, GitHub Pages, or your own server.
- **The backend** (`/backend`) — needs a real server with a persistent disk (see `backend/README.md` for hosting options and why). This is what makes booking, room-holding, and the admin dashboard actually work — the site is just a shell without it.

After deploying the backend, update its URL in two places: `js/content.js` (`payment.backendBaseUrl`) and `admin/js/admin.js` (`API_BASE`).

## Test checklist

- [ ] Chrome desktop — scrub smoothness on the homepage hero, gallery lightbox, suite alternation
- [ ] Safari desktop — Lenis + `pin: true`; if a pinned section jumps after a resize, `ScrollTrigger.refresh()` is already wired on load
- [ ] iOS Safari — confirm the mobile fallback (Ken Burns, not a frozen frame) and that loop videos autoplay muted+`playsinline`
- [ ] `prefers-reduced-motion` — toggle in OS settings and reload; confirm no pinning, scrub, or cursor
- [ ] `cd backend && npm test` — all 5 suites should pass (118 tests as of this build: unit, real-HTTP integration, RBAC/guest-portal, migration, admin management)
- [ ] Booking page — with the backend running, submit a real test booking with a screenshot; confirm it shows a real assigned room number, and that a second attempt once a suite is full is refused
- [ ] Admin dashboard — log in, view the screenshot, see the Room column populated, walk a booking through Confirm → Check-In → Check-Out, check the stats update, try the Notify (WhatsApp) button, check the Audit Log panel
- [ ] Update `contact.address`, suite pricing, and `ADMIN_PASSWORD` before sharing the link publicly

---
*Site built with Claude, using your property's own photography and film.*
