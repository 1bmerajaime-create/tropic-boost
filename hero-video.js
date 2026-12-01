(() => {
  const hero = document.querySelector("[data-video-hero]");
  if (!hero) return;

  const video = hero.querySelector("video");
  const toggle = hero.querySelector(".hero-video-toggle");
  const portraitSource = hero.querySelector("source[data-video-src]");
  const portraitLayout = window.matchMedia(portraitSource.media);
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const landscapeSrc = video.getAttribute("src");
  const root = document.documentElement;
  let wantsPlayback = !reducedMotion.matches;

  const syncPlayback = () => {
    if (wantsPlayback && !hero.hidden && !root.classList.contains("is-loading")) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const selectSource = () => {
    const src = portraitLayout.matches ? portraitSource.dataset.videoSrc : landscapeSrc;
    if (video.getAttribute("src") !== src) {
      video.hidden = true;
      toggle.hidden = false;
      toggle.setAttribute("aria-pressed", "false");
      video.src = src;
    }
    syncPlayback();
  };

  toggle.hidden = false;
  toggle.addEventListener("click", () => {
    wantsPlayback = video.paused;
    syncPlayback();
  });
  video.addEventListener("playing", () => {
    if (video.paused) return;
    video.hidden = false;
    toggle.setAttribute("aria-pressed", "true");
  });
  video.addEventListener("pause", () => {
    if (video.paused) toggle.setAttribute("aria-pressed", "false");
  });
  video.addEventListener("error", () => {
    video.hidden = true;
    toggle.hidden = true;
  });
  reducedMotion.addEventListener("change", () => {
    if (!reducedMotion.matches) return;
    wantsPlayback = false;
    syncPlayback();
  });
  portraitLayout.addEventListener("change", selectSource);

  new MutationObserver(syncPlayback).observe(hero, { attributes: true, attributeFilter: ["hidden"] });
  if (root.classList.contains("is-loading")) {
    const loaderObserver = new MutationObserver(() => {
      if (root.classList.contains("is-loading")) return;
      loaderObserver.disconnect();
      syncPlayback();
    });
    loaderObserver.observe(root, { attributes: true, attributeFilter: ["class"] });
  }
  selectSource();
})();
