const INTERVAL_MS = 5000;
const slideshows = new WeakMap();
const toggleCleanups = new WeakMap();
const videoCleanups = new WeakMap();
const activeProcessCleanups = new Set();

function isInDocument(element) {
  return element?.isConnected && document.documentElement.contains(element);
}

function parseDurationMs(value) {
  const trimmed = value.trim();
  if (!trimmed) return 750;
  const parsed = parseFloat(trimmed);
  if (!Number.isFinite(parsed)) return 750;
  return trimmed.includes("ms") ? parsed : parsed * 1000;
}

export function initSlideshow(slideshowEl, { onChange } = {}) {
  if (slideshows.has(slideshowEl)) return slideshows.get(slideshowEl);

  const slides = Array.from(slideshowEl.querySelectorAll(".process-row__slide"));
  if (!slides.length) return null;
  const dots = Array.from(slideshowEl.querySelectorAll(".process-row__dot"));
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let current = Math.max(0, slides.findIndex((slide) => slide.classList.contains("is-active")));
  let animating = false;
  let timer = 0;
  let transitionTimer = 0;
  let observer = null;
  let removeTransitionListener;
  let visible = false;
  let hovered = slideshowEl.matches(":hover");
  let focused = slideshowEl.contains(document.activeElement);
  let paused = false;
  const controller = new AbortController();
  const { signal } = controller;

  const clearAnimationClasses = (slide) => {
    slide.classList.remove(
      "is-entering",
      "is-entering-left",
      "is-exiting",
      "is-exiting-right"
    );
  };

  const updateDots = (index) => {
    dots.forEach((dot, i) => {
      const active = i === index;
      dot.classList.toggle("is-active", active);
      const state = dot.getAttribute("role") === "tab" ? "aria-selected" : "aria-pressed";
      dot.setAttribute(state, String(active));
    });
  };

  const setActiveSlide = (index) => {
    slides.forEach((slide, i) => {
      clearAnimationClasses(slide);
      slide.classList.toggle("is-active", i === index);
      slide.inert = i !== index;
    });
    current = index;
    updateDots(index);
    onChange?.(index);
  };

  const stopTimer = () => {
    if (timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  };

  const startTimer = () => {
    stopTimer();
    if (
      slides.length < 2 ||
      !visible ||
      hovered ||
      focused ||
      paused ||
      document.hidden ||
      reducedMotion.matches ||
      !isInDocument(slideshowEl)
    ) return;
    timer = window.setInterval(nextSlide, INTERVAL_MS);
  };

  const clearTransitionTimer = () => {
    if (transitionTimer) {
      window.clearTimeout(transitionTimer);
      transitionTimer = 0;
    }
    removeTransitionListener?.();
    removeTransitionListener = undefined;
  };

  function finishTransition(oldSlide, newSlide, next) {
    if (!isInDocument(slideshowEl)) return;
    clearAnimationClasses(oldSlide);
    clearAnimationClasses(newSlide);
    newSlide.classList.add("is-active");
    current = next;
    animating = false;
  }

  function goTo(next, direction = "forward") {
    if (animating || next === current || next < 0 || next >= slides.length) return;
    if (!isInDocument(slideshowEl)) return;
    if (reducedMotion.matches) {
      setActiveSlide(next);
      return;
    }

    animating = true;

    const oldSlide = slides[current];
    const newSlide = slides[next];
    const enterClass = direction === "forward" ? "is-entering" : "is-entering-left";
    const exitClass = direction === "forward" ? "is-exiting" : "is-exiting-right";

    clearTransitionTimer();
    slides.forEach(clearAnimationClasses);

    oldSlide.classList.remove("is-active");
    newSlide.classList.remove("is-active");
    newSlide.classList.add(enterClass);
    oldSlide.classList.add(exitClass);
    oldSlide.inert = true;
    newSlide.inert = false;

    updateDots(next);
    onChange?.(next);

    const durationMs = parseDurationMs(
      getComputedStyle(newSlide).getPropertyValue("--wipe-duration")
    );
    let settled = false;

    const settle = () => {
      if (settled) return;
      settled = true;
      clearTransitionTimer();
      finishTransition(oldSlide, newSlide, next);
    };

    function onAnimEnd(event) {
      if (!newSlide.contains(event.target) && event.target !== newSlide) return;
      settle();
    }

    newSlide.addEventListener("animationend", onAnimEnd, { once: true, signal });
    removeTransitionListener = () => newSlide.removeEventListener("animationend", onAnimEnd);
    transitionTimer = window.setTimeout(settle, durationMs + 100);
  }

  function nextSlide() {
    goTo((current + 1) % slides.length, "forward");
  }

  function previousSlide() {
    goTo((current - 1 + slides.length) % slides.length, "backward");
  }

  const cleanup = () => {
    stopTimer();
    clearTransitionTimer();
    observer?.disconnect();
    controller.abort();
    slides.forEach(clearAnimationClasses);
    slideshows.delete(slideshowEl);
    activeProcessCleanups.delete(cleanup);
  };

  const api = {
    cleanup,
    select(index) {
      clearTransitionTimer();
      animating = false;
      setActiveSlide(index);
      startTimer();
    },
    setPaused(value) {
      paused = value;
      startTimer();
    },
  };
  slideshows.set(slideshowEl, api);

  if (!slideshowEl.hasAttribute("tabindex")) {
    slideshowEl.setAttribute("tabindex", "0");
  }

  setActiveSlide(current);
  if (slides.length < 2) return api;

  dots.forEach((dot, index) => {
    dot.addEventListener(
      "click",
      () => {
        if (animating) return;
        goTo(index, index > current ? "forward" : "backward");
        startTimer();
      },
      { signal }
    );
  });

  slideshowEl.addEventListener("mouseenter", () => {
    hovered = true;
    stopTimer();
  }, { signal });
  slideshowEl.addEventListener("mouseleave", () => {
    hovered = false;
    startTimer();
  }, { signal });
  slideshowEl.addEventListener("focusin", () => {
    focused = true;
    stopTimer();
  }, { signal });
  slideshowEl.addEventListener("focusout", (event) => {
    focused = slideshowEl.contains(event.relatedTarget);
    startTimer();
  }, { signal });
  document.addEventListener("visibilitychange", startTimer, { signal });
  reducedMotion.addEventListener("change", startTimer, { signal });
  slideshowEl.addEventListener(
    "keydown",
    (event) => {
      if (animating || !["ArrowRight", "ArrowLeft"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (slides[current].contains(document.activeElement)) {
        slideshowEl.focus({ preventScroll: true });
      }
      if (event.key === "ArrowRight") nextSlide();
      else previousSlide();
      startTimer();
    },
    { signal }
  );

  observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        visible = entry.intersectionRatio >= 0.5;
        startTimer();
      });
    },
    { threshold: 0.5 }
  );
  observer.observe(slideshowEl);
  return api;
}

// Off-screen loops start (and download) only once scrolled into view. Firefox otherwise downloads
// the whole file at page load even though the video is far below the fold.
function initVisibleVideo(video) {
  if (videoCleanups.has(video)) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        video.play()?.catch(() => {});
      } else {
        video.pause();
      }
    });
  });
  observer.observe(video);

  const cleanup = () => {
    observer.disconnect();
    videoCleanups.delete(video);
    activeProcessCleanups.delete(cleanup);
  };

  videoCleanups.set(video, cleanup);
  activeProcessCleanups.add(cleanup);
}

function initProcessStepToggle(button) {
  if (toggleCleanups.has(button)) return;

  const card = button.closest(".process-step");
  const detailsId = button.getAttribute("aria-controls");
  const details = detailsId ? card?.querySelector(`#${CSS.escape(detailsId)}`) : null;
  if (!card || !details) return;

  const controller = new AbortController();
  const cleanup = () => {
    controller.abort();
    toggleCleanups.delete(button);
    activeProcessCleanups.delete(cleanup);
  };

  button.addEventListener(
    "click",
    () => {
      const expanded = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", String(!expanded));
      details.hidden = expanded;
      card.classList.toggle("is-open", !expanded);
    },
    { signal: controller.signal }
  );

  toggleCleanups.set(button, cleanup);
  activeProcessCleanups.add(cleanup);
}

export function cleanupProcessPage() {
  Array.from(activeProcessCleanups).forEach((cleanup) => cleanup());
}

export function initProcessPage(root = document) {
  const processRoot = root.matches?.(".process-page")
    ? root
    : root.querySelector?.(".process-page");
  if (!processRoot) return;

  processRoot
    .querySelectorAll(".process-row__slideshow")
    .forEach((slideshowEl) => {
      const slideshow = initSlideshow(slideshowEl);
      if (slideshow) activeProcessCleanups.add(slideshow.cleanup);
    });

  processRoot
    .querySelectorAll(".process-step__toggle")
    .forEach((button) => initProcessStepToggle(button));

  processRoot
    .querySelectorAll("video[data-play-when-visible]")
    .forEach((video) => initVisibleVideo(video));
}
