/* ============================================================
   THE RAJMAHAL PALACE — Site content & configuration
   Edit this file for day-to-day content updates. Every page
   reads from SITE_CONFIG — you do not need to touch the HTML.
   ============================================================ */

window.SITE_CONFIG = {

  brand: "The Rajmahal Palace",
  tagline: "A Lake Palace Hotel, Udaipur",
  yearFounded: 1743,
  totalRooms: 92,
  gardenAcres: 14,
  ratingLabel: "Leading Heritage Hotels of Rajasthan",

  // ---- Contact -------------------------------------------------
  contact: {
    phoneDisplay: "+91 85369 43389",
    phoneDigits: "918536943389",      // country code + number, no symbols — used for tel:/wa.me links
    email: "debrajdutta200de@gmail.com",
    address: "The Rajmahal Palace, Pichola Lake Road, Udaipur, Rajasthan 313001, India",
    mapEmbedQuery: "Lake Pichola, Udaipur, Rajasthan"
  },

  // ---- Navigation ------------------------------------------------
  nav: [
    { label: "Home", href: "index.html" },
    { label: "Suites", href: "suites.html" },
    { label: "Experience", href: "experience.html" },
    { label: "Gallery", href: "gallery.html" },
    { label: "Contact", href: "contact.html" }
  ],

  // ---- Suites / Rooms --------------------------------------------
  // Replace with real categories, descriptions and per-night pricing.
  // roomCount here is for display only (e.g. "52 rooms of this type") —
  // the real, authoritative room inventory and individual room numbers
  // live in backend/suites.js, and must be kept in sync with these ids
  // and counts if you ever change them.
  suites: [
    {
      id: "lake-view-room",
      name: "Lake View Room",
      tagline: "Waking to Pichola",
      desc: "An intimate room on the palace's outer wing, framed by a private jharokha balcony that opens straight onto the lake.",
      size: "420 sq ft",
      occupancy: "2 Guests",
      roomCount: 52,
      price: 18500,
      img: "assets/img/palace-dawn-aerial.jpg",
      features: ["Private lake-facing balcony", "Hand-painted walls", "Rain shower", "Complimentary breakfast"]
    },
    {
      id: "durbar-suite",
      name: "Durbar Suite",
      tagline: "Where the court once gathered",
      desc: "A generous suite beneath a frescoed dome, with a separate sitting room and marble jali screens filtering the morning light.",
      size: "780 sq ft",
      occupancy: "2–3 Guests",
      roomCount: 28,
      price: 34000,
      img: "assets/img/jali-screens.jpg",
      features: ["Domed frescoed ceiling", "Separate living room", "Soaking tub", "Butler on call"]
    },
    {
      id: "maharaja-suite",
      name: "Maharaja Suite",
      tagline: "The palace's private wing",
      desc: "The property's signature suite — a private terrace over the water, an antique four-poster bed, and a study once used by the royal family.",
      size: "1,450 sq ft",
      occupancy: "2–4 Guests",
      roomCount: 12,
      price: 68000,
      img: "assets/img/bedroom-detail.jpg",
      features: ["Private terrace & plunge pool", "Antique four-poster bed", "Dedicated butler suite", "Airport transfer included"]
    }
  ],

  // ---- Experiences (dining / wellness / gardens) -----------------
  experiences: [
    {
      title: "The Durbar Hall",
      desc: "Royal Rajasthani and continental tasting menus served beneath a gold-leafed dome, with the lake unfolding through cusped archways.",
      img: "assets/img/lobby-dome-ceiling.jpg",
      video: "assets/video/lobby-glide.mp4"
    },
    {
      title: "The Royal Pool & Gardens",
      desc: "A marble infinity pool bordered by carved elephant statues, framed by fourteen acres of Mughal-style courtyard gardens.",
      img: "assets/img/elephant-statue-pool.jpg",
      video: "assets/video/pool-waterlevel.mp4"
    },
    {
      title: "The Lotus Spa",
      desc: "Traditional Ayurvedic therapies performed in a candlelit chamber, brass bowls of floating marigold marking the entrance.",
      img: "assets/img/courtyard-canals.jpg",
      video: "assets/video/brass-bowl-lotus.mp4"
    },
    {
      title: "Evening Rajasthani Lounge",
      desc: "Live folk music and miniature-painted lounges open each evening for cocktails as the palace is lit gold against the dusk.",
      img: "assets/img/hero-poster.jpg",
      video: "assets/video/lounge-room.mp4"
    }
  ],

  // ---- Gallery ------------------------------------------------
  gallery: [
    { type: "video", src: "assets/video/hero-aerial.mp4", poster: "assets/img/hero-poster.jpg", tag: "Aerial — Arrival" },
    { type: "image", src: "assets/img/palace-dawn-aerial.jpg", tag: "Dawn over the lake", span2: true },
    { type: "video", src: "assets/video/arrival-gateway.mp4", poster: "assets/img/hero-poster.jpg", tag: "The Gateway" },
    { type: "image", src: "assets/img/lobby-dome-ceiling.jpg", tag: "Durbar Hall dome" },
    { type: "video", src: "assets/video/pool-waterlevel.mp4", poster: "assets/img/elephant-statue-pool.jpg", tag: "Royal Pool" },
    { type: "image", src: "assets/img/elephant-statue-pool.jpg", tag: "Marble elephant, poolside" },
    { type: "video", src: "assets/video/gardens-peacocks.mp4", poster: "assets/img/courtyard-canals.jpg", tag: "Gardens & Peacocks", span2: true },
    { type: "image", src: "assets/img/jali-screens.jpg", tag: "Marble jali screens" },
    { type: "video", src: "assets/video/royal-suite.mp4", poster: "assets/img/bedroom-detail.jpg", tag: "Maharaja Suite" },
    { type: "image", src: "assets/img/bedroom-detail.jpg", tag: "Suite detail" },
    { type: "video", src: "assets/video/lounge-room.mp4", poster: "assets/img/hero-poster.jpg", tag: "Rajasthani Lounge" },
    { type: "video", src: "assets/video/corridor-arches.mp4", poster: "assets/img/jali-screens.jpg", tag: "Marble Corridor" },
    { type: "video", src: "assets/video/brass-bowl-lotus.mp4", poster: "assets/img/courtyard-canals.jpg", tag: "Lotus Offering" },
    { type: "video", src: "assets/video/suite-dusk.mp4", poster: "assets/img/bedroom-detail.jpg", tag: "Suite at Dusk", span2: true },
    { type: "video", src: "assets/video/night-finale.mp4", poster: "assets/img/palace-dawn-aerial.jpg", tag: "The Palace by Night" }
  ],

  // ---- Payments ------------------------------------------------
  // No card gateway / third-party processor is used — by design.
  // Card networks legally require a licensed Payment Aggregator to
  // touch card data at all (RBI rules), which is exactly the kind
  // of third party this site is built to avoid. Guests pay via UPI
  // (bank-to-bank, no middleman) or a direct NEFT/IMPS bank transfer —
  // both settle straight into the account below, nothing passes
  // through us or any app in between.
  payment: {
    upiId: "debrajdutta1981@pnb",
    payeeName: "Debraj Dutta",

    // Real QR pulled from the PNB UPI app — shown as-is rather than
    // a generated one, since it's already verified by the bank.
    useStaticQrImage: true,
    staticQrImagePath: "assets/img/payment-qr.jpg",

    bankTransfer: {
      accountName: "Debraj Dutta",
      accountNumber: "2072001501047083",
      ifsc: "PUNB0207200",
      bankName: "Punjab National Bank"
    },

    depositAmount: 15000,      // ₹ deposit required to hold a booking
    currency: "INR",

    // URL of the booking backend in /backend once it's running — see
    // backend/README.md. During local testing this is http://localhost:4242.
    // This is what makes a paid room show as reserved for every visitor,
    // not just the guest's own browser, and is what the admin dashboard
    // in /admin reads from.
    backendBaseUrl: "http://localhost:4242"
  }
};
