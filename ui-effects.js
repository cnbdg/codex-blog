(() => {
  "use strict";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const precise = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)");

  function initEntrances() {
    if (reduced.matches || !window.IntersectionObserver) return;
    const active = new Set();
    const easing = getComputedStyle(document.documentElement).getPropertyValue("--motion-ease-out").trim() || "ease-out";
    const observer = new IntersectionObserver(entries => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        observer.unobserve(target);
        if (reduced.matches || !target.animate || target.contains(document.activeElement)) return;
        // Move bounded informational sections, never a page or a live feed.
        const animation = target.animate([
          { opacity: .76, transform: "translate3d(0, 7px, 0)" },
          { opacity: 1, transform: "translate3d(0, 0, 0)" }
        ], { duration: 200, easing });
        active.add(animation);
        const done = () => active.delete(animation);
        animation.finished.then(done, done);
      });
    }, { threshold: .12 });
    document.querySelectorAll([
      "#home .feed-head > span", "#forum .forum-toolbar > div",
      "#about .about-box > div:last-child", "#friends .apply-card"
    ].join(",")).forEach(node => observer.observe(node));
    reduced.addEventListener("change", () => {
      if (!reduced.matches) return;
      observer.disconnect();
      active.forEach(animation => animation.cancel());
    });
  }

  function initCounters() {
    if (reduced.matches || !window.IntersectionObserver) return;
    const counters = document.querySelectorAll("#home .author-card .stats b");
    const visible = new Set();
    const active = new Map();
    const pending = new Map();
    let frame = 0;

    // The visible count is decoration, not part of the authoritative value.
    function readValue(target) {
      const visual = active.get(target)?.visual;
      const raw = visual
        ? [...target.childNodes].filter(node => node !== visual).map(node => node.textContent || "").join("")
        : target.textContent;
      return Number(raw.trim());
    }

    function finish(target) {
      active.get(target)?.visual.remove();
      active.delete(target);
      target.removeAttribute("data-hud-counting");
    }

    function tick(now) {
      for (const [target, state] of active) {
        const { visual, start } = state;
        const elapsed = Math.min(1, Math.max(0, (now - start) / 300));
        if (!target.isConnected || elapsed >= 1) {
          finish(target);
          continue;
        }
        // A feed refresh can replace the real text and drop the decoration.
        // Resume from the fresh total without extending the original deadline.
        if (!target.contains(visual)) {
          const next = readValue(target);
          if (!Number.isSafeInteger(next) || next <= 0) {
            finish(target);
            continue;
          }
          state.value = next;
          target.append(visual);
        }
        const count = String(Math.round(state.value * (1 - (1 - elapsed) ** 3)));
        if (visual.textContent !== count) visual.textContent = count;
      }
      frame = active.size ? requestAnimationFrame(tick) : 0;
    }

    function start(target) {
      const value = readValue(target);
      if (reduced.matches || !visible.has(target) || !Number.isSafeInteger(value) || value <= 0) return;

      pending.get(target)?.disconnect();
      pending.delete(target);
      observer.unobserve(target);
      visible.delete(target);
      // The real number stays in the DOM for screen readers and data updates.
      // The decorative count overlays it without changing the box width.
      const visual = document.createElement("span");
      visual.setAttribute("aria-hidden", "true");
      visual.setAttribute("data-hud-count-visual", "");
      visual.textContent = "0";
      target.append(visual);
      target.setAttribute("data-hud-counting", "");
      active.set(target, { visual, value, start: performance.now() });
      if (!frame) frame = requestAnimationFrame(tick);
    }

    const observer = new IntersectionObserver(entries => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) {
          visible.delete(target);
          pending.get(target)?.disconnect();
          pending.delete(target);
          return;
        }
        visible.add(target);
        // Wait for legitimate async totals if the placeholder is still zero.
        if (!pending.has(target)) {
          const watch = new MutationObserver(() => start(target));
          watch.observe(target, { childList: true, characterData: true, subtree: true });
          pending.set(target, watch);
        }
        start(target);
      });
    }, { threshold: .6 });
    counters.forEach(target => observer.observe(target));

    reduced.addEventListener("change", () => {
      if (!reduced.matches) return;
      observer.disconnect();
      pending.forEach(watch => watch.disconnect());
      pending.clear();
      visible.clear();
      active.forEach((_, target) => finish(target));
      cancelAnimationFrame(frame);
      frame = 0;
    });
  }

  function initHeroGlow() {
    const art = document.querySelector("#home .hero-visual");
    if (!art) return;
    let halo;
    let point;
    let frame = 0;

    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      if (halo) halo.hidden = true;
    }
    art.addEventListener("pointermove", event => {
      if (reduced.matches || !precise.matches || event.pointerType !== "mouse") return;
      point = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = art.getBoundingClientRect();
        if (!halo) {
          halo = document.createElement("span");
          halo.setAttribute("aria-hidden", "true");
          halo.setAttribute("data-hud-pointer-glow", "");
          art.append(halo);
        }
        const x = (point.x - bounds.left) * art.offsetWidth / bounds.width;
        const y = (point.y - bounds.top) * art.offsetHeight / bounds.height;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        halo.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        halo.hidden = false;
      });
    }, { passive: true });
    art.addEventListener("pointerleave", clear, { passive: true });
    reduced.addEventListener("change", clear);
    precise.addEventListener("change", clear);
  }

  function init() {
    initEntrances();
    initCounters();
    initHeroGlow();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
