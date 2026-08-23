/* ============================================================
   Shared header + footer, injected on every page from SITE_CONFIG
   so contact details and nav links only need to be edited once.
   ============================================================ */

(function () {
  const cfg = window.SITE_CONFIG;
  const currentPage = location.pathname.split("/").pop() || "index.html";

  function buildHeader() {
    const links = cfg.nav.map(l => {
      const active = l.href === currentPage ? " active" : "";
      return `<a href="${l.href}" class="${active.trim()}">${l.label}</a>`;
    }).join("");

    return `
    <nav class="site-nav" id="siteNav">
      <div class="nav-inner wrap" style="padding-left:0;padding-right:0;">
        <a href="index.html" class="nav-logo">RAJ<span>MAHAL</span></a>
        <div class="nav-links" id="navLinks">
          ${links}
          <a href="booking.html" class="btn btn--inverse nav-cta">Reserve</a>
        </div>
        <button class="nav-burger" id="navBurger" aria-label="Toggle menu" aria-expanded="false">
          <span></span><span></span><span></span>
        </button>
      </div>
    </nav>`;
  }

  function buildFooter() {
    const c = cfg.contact;
    const waLink = `https://wa.me/${c.phoneDigits}`;
    return `
    <footer class="site-footer">
      <div class="wrap">
        <div class="footer-top">
          <div class="footer-brand">
            <a href="index.html" class="nav-logo">RAJ<span>MAHAL</span></a>
            <p class="footer-desc">${cfg.tagline} — a private island of marble, gold and water on Lake Pichola, welcoming guests since ${cfg.yearFounded}.</p>
          </div>
          <div class="footer-col">
            <h4>Explore</h4>
            <ul>
              ${cfg.nav.map(l => `<li><a href="${l.href}">${l.label}</a></li>`).join("")}
              <li><a href="booking.html">Reserve Your Stay</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <h4>Property</h4>
            <ul>
              <li><a href="suites.html">Rooms &amp; Suites</a></li>
              <li><a href="experience.html">Dining &amp; Spa</a></li>
              <li><a href="gallery.html">Photos &amp; Films</a></li>
              <li><a href="contact.html">Directions</a></li>
            </ul>
          </div>
          <div class="footer-col">
            <h4>Reach Us Directly</h4>
            <div class="footer-contact-big">
              <a href="tel:+${c.phoneDigits}">${c.phoneDisplay}</a>
              <a href="mailto:${c.email}">${c.email}</a>
            </div>
            <p class="footer-desc" style="margin-top:16px;">${c.address}</p>
          </div>
        </div>
        <div class="jali-rule"></div>
        <div class="footer-bottom wrap" style="padding-left:0;padding-right:0;">
          <span>© <span id="yearNow"></span> The Rajmahal Palace. All rights reserved.</span>
          <span>${c.phoneDisplay} &nbsp;·&nbsp; ${c.email}</span>
        </div>
      </div>
    </footer>
    <a class="whatsapp-fab" href="${waLink}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">
      <svg viewBox="0 0 32 32" fill="#fff"><path d="M16.01 3C9.38 3 4 8.38 4 15.01c0 2.35.66 4.55 1.8 6.43L4 29l7.75-1.75a11.9 11.9 0 0 0 4.26.78h.01c6.63 0 12.01-5.38 12.01-12.02C28 8.38 22.63 3 16.01 3zm0 21.85c-1.5 0-2.95-.4-4.2-1.14l-.3-.18-4.6 1.04 1.06-4.5-.2-.31a9.85 9.85 0 0 1-1.55-5.35c0-5.47 4.45-9.92 9.9-9.92 5.44 0 9.88 4.45 9.88 9.92 0 5.47-4.44 9.44-9.99 9.44zm5.42-7.42c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.78-1.47-1.75-1.65-2.05-.17-.3-.02-.46.13-.61.14-.14.3-.35.45-.53.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.06 2.87 1.21 3.07c.15.2 2.09 3.2 5.08 4.48.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.42.25-.7.25-1.3.17-1.42-.07-.13-.27-.2-.57-.35z"/></svg>
    </a>`;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const headerMount = document.getElementById("site-header");
    const footerMount = document.getElementById("site-footer");
    if (headerMount) headerMount.innerHTML = buildHeader();
    if (footerMount) footerMount.innerHTML = buildFooter();

    const yearEl = document.getElementById("yearNow");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    // Mobile menu toggle
    const burger = document.getElementById("navBurger");
    const links = document.getElementById("navLinks");
    if (burger && links) {
      burger.addEventListener("click", () => {
        const open = links.classList.toggle("is-open");
        burger.classList.toggle("is-open", open);
        burger.setAttribute("aria-expanded", String(open));
      });
      links.querySelectorAll("a").forEach(a => a.addEventListener("click", () => {
        links.classList.remove("is-open");
        burger.classList.remove("is-open");
      }));
    }

    // Nav background on scroll + hide-on-scroll-down
    const nav = document.getElementById("siteNav");
    if (nav) {
      let lastY = window.scrollY;
      const onScroll = () => {
        const y = window.scrollY;
        nav.classList.toggle("is-scrolled", y > 60);
        if (y > 200 && y > lastY) nav.classList.add("nav-hidden");
        else nav.classList.remove("nav-hidden");
        lastY = y;
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }

    // Custom cursor (disabled on touch via CSS + this guard)
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      const dot = document.createElement("div");
      dot.className = "cursor-dot";
      const ring = document.createElement("div");
      ring.className = "cursor-ring";
      document.body.append(dot, ring);

      let mx = 0, my = 0, rx = 0, ry = 0;
      window.addEventListener("mousemove", e => { mx = e.clientX; my = e.clientY; dot.style.opacity = 1; ring.style.opacity = 1; });
      (function loop() {
        rx += (mx - rx) * 0.18; ry += (my - ry) * 0.18;
        dot.style.transform = `translate(${mx}px, ${my}px) translate(-50%,-50%)`;
        ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%,-50%)`;
        requestAnimationFrame(loop);
      })();

      document.querySelectorAll("a, button, .gallery-item, .suite-card").forEach(el => {
        el.addEventListener("mouseenter", () => {
          ring.style.width = "70px"; ring.style.height = "70px";
          ring.textContent = el.classList.contains("gallery-item") ? "VIEW" : "";
          ring.style.borderColor = "var(--gold-bright)";
        });
        el.addEventListener("mouseleave", () => {
          ring.style.width = "44px"; ring.style.height = "44px";
          ring.textContent = "";
        });
      });
    }
  });
})();
