/* ============================================================
   THE RAJMAHAL PALACE — main.js
   Preloader, smooth scroll, scroll reveals, and the homepage's
   signature scroll-scrubbed hero. Reduced-motion is honored
   throughout: see the guard at the top.
   ============================================================ */

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const IS_TOUCH = window.matchMedia("(hover: none), (pointer: coarse)").matches || window.innerWidth <= 768;

// If GSAP/ScrollTrigger failed to load (blocked CDN, offline testing, etc.), degrade
// gracefully: reveal everything immediately instead of leaving the page blank.
const GSAP_AVAILABLE = typeof gsap !== "undefined" && typeof ScrollTrigger !== "undefined";
if (GSAP_AVAILABLE) {
  gsap.registerPlugin(ScrollTrigger);
} else {
  console.warn("GSAP failed to load — falling back to a static, non-animated layout.");
}

/* ---------------------------------------------------------- */
/* Preloader                                                    */
/* ---------------------------------------------------------- */
function runPreloader() {
  const pre = document.getElementById("preloader");
  if (!pre) return Promise.resolve();

  if (REDUCED_MOTION || !GSAP_AVAILABLE) {
    pre.style.display = "none";
    return Promise.resolve();
  }

  const word = pre.querySelector(".preloader-word");
  const text = "RAJMAHAL";
  word.innerHTML = text.split("").map(ch => `<span>${ch}</span>`).join("");
  const letters = word.querySelectorAll("span");
  const lineSpan = pre.querySelector(".preloader-line span");
  const counter = pre.querySelector(".preloader-count");

  return new Promise(resolve => {
    const tl = gsap.timeline({
      onComplete: () => {
        pre.classList.add("is-done");
        gsap.to(pre, {
          yPercent: -100, duration: 0.9, ease: "expo.inOut",
          onComplete: () => { pre.remove(); resolve(); }
        });
      }
    });
    tl.to(letters, { opacity: 1, y: 0, duration: 0.6, stagger: 0.045, ease: "power3.out" })
      .to(lineSpan, { scaleX: 1, duration: 0.7, ease: "power2.out" }, "-=0.3")
      .to({ val: 0 }, {
        val: 100, duration: 0.9, ease: "power1.inOut",
        onUpdate: function () { counter.textContent = Math.round(this.targets()[0].val).toString().padStart(2, "0") + "%"; }
      }, "-=0.7")
      .to(pre, { duration: 0.2 }); // tiny hold
  });
}

/* ---------------------------------------------------------- */
/* Lenis smooth scroll                                          */
/* ---------------------------------------------------------- */
function initLenis() {
  if (REDUCED_MOTION || !GSAP_AVAILABLE || typeof Lenis === "undefined") return null;
  const lenis = new Lenis({ duration: 1.1, smoothWheel: true, touchMultiplier: 1.2 });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}

/* ---------------------------------------------------------- */
/* Generic scroll reveals — data-reveal on any element           */
/* ---------------------------------------------------------- */
function initReveals() {
  const els = document.querySelectorAll("[data-reveal]");
  els.forEach(el => {
    if (REDUCED_MOTION || !GSAP_AVAILABLE) { el.style.opacity = 1; return; }
    const type = el.dataset.reveal || "up";
    const from = type === "up" ? { y: 36, opacity: 0 }
      : type === "left" ? { x: -40, opacity: 0 }
      : type === "right" ? { x: 40, opacity: 0 }
      : { opacity: 0 };
    gsap.set(el, from);
    ScrollTrigger.create({
      trigger: el,
      start: "top 88%",
      once: true,
      onEnter: () => gsap.to(el, { x: 0, y: 0, opacity: 1, duration: 1, ease: "power3.out" })
    });
  });

  // Staggered groups: data-reveal-group on a parent, children animate in sequence
  document.querySelectorAll("[data-reveal-group]").forEach(group => {
    const kids = group.children;
    if (REDUCED_MOTION || !GSAP_AVAILABLE) { Array.from(kids).forEach(k => k.style.opacity = 1); return; }
    gsap.set(kids, { y: 28, opacity: 0 });
    ScrollTrigger.create({
      trigger: group,
      start: "top 85%",
      once: true,
      onEnter: () => gsap.to(kids, { y: 0, opacity: 1, duration: 0.9, stagger: 0.1, ease: "power3.out" })
    });
  });
}

/* ---------------------------------------------------------- */
/* Word-split headline reveal — data-split-reveal                */
/* ---------------------------------------------------------- */
function initSplitReveals() {
  document.querySelectorAll("[data-split-reveal]").forEach(el => {
    const words = el.textContent.trim().split(/\s+/);
    el.innerHTML = words.map(w => `<span class="sr-word"><span class="sr-inner">${w}</span></span>`).join(" ");
    el.querySelectorAll(".sr-word").forEach(w => { w.style.display = "inline-block"; w.style.overflow = "hidden"; w.style.verticalAlign = "top"; });
    const inners = el.querySelectorAll(".sr-inner");
    if (REDUCED_MOTION || !GSAP_AVAILABLE) { inners.forEach(i => i.style.transform = "translateY(0)"); return; }
    gsap.set(inners, { display: "inline-block", y: "110%" });
    ScrollTrigger.create({
      trigger: el, start: "top 85%", once: true,
      onEnter: () => gsap.to(inners, { y: "0%", duration: 1, stagger: 0.045, ease: "power3.out" })
    });
  });
}

/* ---------------------------------------------------------- */
/* Animated stat counters — data-count                           */
/* ---------------------------------------------------------- */
function initCounters() {
  document.querySelectorAll("[data-count]").forEach(el => {
    const target = parseFloat(el.dataset.count);
    if (!GSAP_AVAILABLE) { el.textContent = target.toLocaleString("en-IN"); return; }
    ScrollTrigger.create({
      trigger: el, start: "top 90%", once: true,
      onEnter: () => {
        gsap.to({ v: 0 }, {
          v: target, duration: REDUCED_MOTION ? 0 : 1.6, ease: "power2.out",
          onUpdate: function () { el.textContent = Math.round(this.targets()[0].v).toLocaleString("en-IN"); }
        });
      }
    });
  });
}

/* ---------------------------------------------------------- */
/* Nav-aware section number + generic parallax (data-parallax)   */
/* ---------------------------------------------------------- */
function initParallax() {
  if (REDUCED_MOTION || IS_TOUCH || !GSAP_AVAILABLE) return;
  document.querySelectorAll("[data-parallax]").forEach(el => {
    const strength = parseFloat(el.dataset.parallax) || 40;
    gsap.to(el, {
      yPercent: strength,
      ease: "none",
      scrollTrigger: { trigger: el.parentElement, start: "top bottom", end: "bottom top", scrub: true }
    });
  });
}

/* ---------------------------------------------------------- */
/* Homepage signature: scroll-scrubbed hero video                */
/* ---------------------------------------------------------- */
function initHeroScrub() {
  const section = document.getElementById("heroScrub");
  if (!section) return;
  const video = document.getElementById("heroScrubVideo");
  const hairline = section.querySelector(".scrub-progress span");

  if (!GSAP_AVAILABLE) {
    // No animation engine available — just play the hero video normally, no scrub/pin.
    const poster = section.querySelector(".hero-poster-fallback");
    if (poster) poster.style.display = "none";
    video.removeAttribute("preload");
    video.setAttribute("autoplay", "");
    video.loop = true;
    video.play().catch(() => {});
    return;
  }

  if (REDUCED_MOTION || IS_TOUCH) {
    // Fallback: poster + slow ambient Ken Burns zoom, no pinning.
    if (video) { video.pause(); video.removeAttribute("autoplay"); }
    const poster = section.querySelector(".hero-poster-fallback");
    if (poster && !REDUCED_MOTION) {
      gsap.to(poster, { scale: 1.12, duration: 14, ease: "none", repeat: -1, yoyo: true });
    }
    return;
  }

  let targetTime = 0, currentTime = 0;
  video.muted = true;
  video.setAttribute("playsinline", "");

  const ready = () => {
    ScrollTrigger.create({
      trigger: section,
      start: "top top",
      end: "+=280%",
      pin: true,
      scrub: true,
      onUpdate: (self) => {
        targetTime = self.progress * (video.duration || 1);
        if (hairline) hairline.style.transform = `scaleY(${self.progress})`;
      }
    });
    gsap.ticker.add(() => {
      currentTime += (targetTime - currentTime) * 0.1;
      if (Math.abs(video.currentTime - currentTime) > 0.02) {
        try { video.currentTime = currentTime; } catch (e) {}
      }
    });
  };

  if (video.readyState >= 1) ready();
  else video.addEventListener("loadedmetadata", ready, { once: true });
}

/* ---------------------------------------------------------- */
/* Autoplay-on-visible video loops (chapters 3/4/5-style)        */
/* ---------------------------------------------------------- */
function initLazyLoops() {
  const vids = document.querySelectorAll("video[data-autoplay-loop]");
  if (!("IntersectionObserver" in window)) { vids.forEach(v => v.play().catch(() => {})); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      const v = entry.target;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.5) v.play().catch(() => {});
      else v.pause();
    });
  }, { threshold: [0, 0.5, 1] });
  vids.forEach(v => io.observe(v));
}

/* ---------------------------------------------------------- */
/* Boot                                                          */
/* ---------------------------------------------------------- */
document.addEventListener("DOMContentLoaded", async () => {
  document.body.classList.add(IS_TOUCH ? "is-touch" : "is-pointer");
  await runPreloader();
  initLenis();
  initReveals();
  initSplitReveals();
  initCounters();
  initParallax();
  initHeroScrub();
  initLazyLoops();
  if (GSAP_AVAILABLE) {
    ScrollTrigger.refresh();
    window.addEventListener("resize", () => ScrollTrigger.refresh());
  }
});
