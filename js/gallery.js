/* ============================================================
   Gallery grid render + lightbox (used on gallery.html)
   ============================================================ */

(function () {
  const cfg = window.SITE_CONFIG;

  document.addEventListener("DOMContentLoaded", () => {
    const grid = document.getElementById("galleryGrid");
    if (!grid) return;

    const items = cfg.gallery;
    grid.innerHTML = items.map((item, i) => {
      const spanClass = item.span2 ? "span-2" : "";
      const playClass = item.type === "video" ? "play" : "";
      const media = item.type === "video"
        ? `<video src="${item.src}" poster="${item.poster}" muted playsinline preload="none" loop data-hover-play></video>`
        : `<img src="${item.src}" alt="${item.tag}" loading="lazy">`;
      return `
      <div class="gallery-item ${spanClass} ${playClass}" data-index="${i}">
        ${media}
        <span class="tag">${item.tag}</span>
      </div>`;
    }).join("");

    // Hover-to-preview video clips inside the grid
    grid.querySelectorAll("video[data-hover-play]").forEach(v => {
      v.addEventListener("mouseenter", () => v.play().catch(() => {}));
      v.addEventListener("mouseleave", () => { v.pause(); v.currentTime = 0; });
    });

    // Lightbox
    const lightbox = document.getElementById("lightbox");
    const lbBody = lightbox.querySelector(".lightbox-body");
    const lbCaption = lightbox.querySelector(".lightbox-caption");
    let current = 0;

    function openLightbox(index) {
      current = index;
      renderLightbox();
      lightbox.classList.add("is-open");
      document.body.style.overflow = "hidden";
    }
    function closeLightbox() {
      lightbox.classList.remove("is-open");
      document.body.style.overflow = "";
      lbBody.innerHTML = "";
    }
    function renderLightbox() {
      const item = items[current];
      lbBody.innerHTML = item.type === "video"
        ? `<video src="${item.src}" poster="${item.poster}" controls autoplay muted playsinline></video>`
        : `<img src="${item.src}" alt="${item.tag}">`;
      lbCaption.textContent = item.tag;
    }
    function step(dir) {
      current = (current + dir + items.length) % items.length;
      renderLightbox();
    }

    grid.querySelectorAll(".gallery-item").forEach(el => {
      el.addEventListener("click", () => openLightbox(parseInt(el.dataset.index, 10)));
    });
    lightbox.querySelector(".lightbox-close").addEventListener("click", closeLightbox);
    lightbox.querySelector(".lightbox-prev").addEventListener("click", () => step(-1));
    lightbox.querySelector(".lightbox-next").addEventListener("click", () => step(1));
    lightbox.addEventListener("click", (e) => { if (e.target === lightbox) closeLightbox(); });
    document.addEventListener("keydown", (e) => {
      if (!lightbox.classList.contains("is-open")) return;
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    });
  });
})();
