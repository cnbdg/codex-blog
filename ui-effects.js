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

  function initGlassLights() {
    const selector = ".desktop-context-card, #home .post-item, #forum .thread-card, .social-hero, .forum-hero";
    const lights = new WeakMap();
    let target = null, point, frame = 0;
    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      target?.classList.remove("has-glass-light");
      target = null;
    }
    document.addEventListener("pointermove", event => {
      if (!precise.matches || reduced.matches || event.pointerType !== "mouse") return;
      const card = event.target.closest?.(selector);
      if (card !== target) {
        clear();
        target = card;
      }
      if (!card) return;
      point = { x: event.clientX, y: event.clientY };
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (target !== card || !card.isConnected) return;
        const bounds = card.getBoundingClientRect();
        let light = lights.get(card);
        if (!light) {
          light = document.createElement("i");
          light.className = "glass-pointer-light";
          light.setAttribute("aria-hidden", "true");
          lights.set(card, light);
          card.append(light);
        }
        light.style.setProperty("--mx", `${point.x - bounds.left}px`);
        light.style.setProperty("--my", `${point.y - bounds.top}px`);
        card.classList.add("has-glass-light");
      });
    }, { passive: true });
    document.addEventListener("pointerout", event => {
      if (target?.contains(event.target) && (!event.relatedTarget?.nodeType || !target.contains(event.relatedTarget))) clear();
    }, { passive: true });
    window.addEventListener?.("blur", clear);
    reduced.addEventListener("change", clear);
    precise.addEventListener("change", clear);
  }

  function initHeroParallax() {
    const art = document.querySelector("#home .glass-hero-tiles");
    if (!art) return;
    const hero = art.closest(".social-hero");
    let frame = 0, point = null, lastTime = 0, returnedAt = 0;
    let x = 0, y = 0, toX = 0, toY = 0;
    const clamp = value => Math.max(-1, Math.min(1, value));

    function clear() {
      cancelAnimationFrame(frame);
      frame = 0;
      point = null;
      x = y = toX = toY = lastTime = returnedAt = 0;
      art.style.removeProperty("transform");
    }
    function tick(time) {
      frame = 0;
      if (point) {
        const bounds = hero.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return clear();
        toX = clamp((point.x - bounds.left) / bounds.width * 2 - 1);
        toY = clamp((point.y - bounds.top) / bounds.height * 2 - 1);
        point = null;
      }
      const lerp = 1 - Math.pow(.92, Math.min((time - lastTime) || 16.667, 32) / 16.667);
      lastTime = time;
      x += (toX - x) * lerp;
      y += (toY - y) * lerp;
      if (returnedAt && (time - returnedAt >= 600 || Math.hypot(x,y) < .008)) return clear();
      const length = Math.max(1, Math.hypot(x,y));
      art.style.transform = `perspective(1100px) translate3d(${x * 6 / length}px,${y * 6 / length}px,0) rotateX(${-y * 4}deg) rotateY(${x * 4}deg) scale(.9)`;
      if (returnedAt || Math.hypot(toX-x,toY-y) > .008) frame = requestAnimationFrame(tick);
      else lastTime = 0;
    }
    hero.addEventListener("pointermove", event => {
      if (reduced.matches || !precise.matches || event.pointerType !== "mouse") return;
      point = { x: event.clientX, y: event.clientY };
      returnedAt = 0;
      if (!frame) frame = requestAnimationFrame(tick);
    }, { passive: true });
    hero.addEventListener("pointerleave", () => {
      if (!frame && !x && !y) return;
      point = null;
      toX = toY = 0;
      returnedAt = performance.now();
      if (!frame) frame = requestAnimationFrame(tick);
    }, { passive: true });
    window.addEventListener("blur", clear);
    reduced.addEventListener("change", clear);
    precise.addEventListener("change", clear);
  }

  function initHeroGlow() {
    const art = document.querySelector("#home .hero-visual");
    if (!art) return;
    let halo, point, frame = 0;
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
        const x = (point.x - bounds.left) * art.offsetWidth / bounds.width;
        const y = (point.y - bounds.top) * art.offsetHeight / bounds.height;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (!halo) {
          halo = document.createElement("span");
          halo.setAttribute("aria-hidden", "true");
          halo.setAttribute("data-hud-pointer-glow", "");
          art.append(halo);
        }
        halo.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
        halo.hidden = false;
      });
    }, { passive: true });
    art.addEventListener("pointerleave", clear, { passive: true });
    reduced.addEventListener("change", clear);
    precise.addEventListener("change", clear);
  }

  function initScrollProgress() {
    const button = document.querySelector("#toTop");
    if (!button) return;
    const ns = "http://www.w3.org/2000/svg";
    const ring = document.createElementNS(ns, "svg");
    ring.setAttribute("class", "scroll-progress-ring");
    ring.setAttribute("viewBox", "0 0 40 40");
    ring.setAttribute("aria-hidden", "true");
    const circle = document.createElementNS(ns, "circle");
    for (const [name, value] of Object.entries({ cx: 20, cy: 20, r: 18, pathLength: 1 })) circle.setAttribute(name, value);
    ring.append(circle);
    button.append(ring);
    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.scrollingElement;
      if (!root) return;
      const limit = root.scrollHeight - root.clientHeight;
      const progress = limit > 0 ? Math.max(0, Math.min(1, root.scrollTop / limit)) : 0;
      circle.style.strokeDashoffset = 1 - progress;
      button.classList.toggle("show", root.scrollTop > 500);
      button.classList.toggle("is-scroll-complete", limit > 0 && limit - root.scrollTop <= 1);
    };
    window.addEventListener("scroll", () => {
      if (!frame) frame = requestAnimationFrame(update);
    }, { passive: true });
    update();
  }

  function initEasterEggs() {
    const sequence = ["arrowup","arrowup","arrowdown","arrowdown","arrowleft","arrowright","arrowleft","arrowright","b","a"];
    let step = 0, starTimer = 0, stars;
    function setStars(on) {
      clearTimeout(starTimer);
      if (on && !stars) {
        stars = document.createElement("span");
        stars.className = "starfield";
        stars.setAttribute("aria-hidden", "true");
        document.body.append(stars);
      }
      document.body.classList.toggle("starmode", on);
      if (on) starTimer = setTimeout(() => setStars(false), 5000);
    }
    document.addEventListener("keydown", event => {
      if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.("input,textarea,select,[contenteditable]:not([contenteditable=false]),dialog") ||
          document.querySelector("dialog[open]")) { step = 0; return; }
      const key = event.key.toLowerCase();
      step = key === sequence[step] ? step + 1 : Number(key === sequence[0]);
      if (step === sequence.length) {
        step = 0;
        setStars(!document.body.classList.contains("starmode"));
      }
    });

    const logo = document.querySelector(".topbar .logo");
    if (!logo) return;
    let clicks = [], burst, burstTimer;
    function clearBurst() {
      clearTimeout(burstTimer);
      burst?.remove();
      burst = null;
    }
    logo.addEventListener("click", event => {
      if (reduced.matches || !event.detail) return;
      const time = performance.now();
      clicks = clicks.filter(click => time - click <= 3000);
      clicks.push(time);
      if (clicks.length < 5) return;
      clicks = [];
      clearBurst();
      const bounds = (logo.querySelector(".logo-mark") || logo).getBoundingClientRect();
      burst = document.createElement("span");
      burst.className = "logo-confetti";
      burst.setAttribute("aria-hidden", "true");
      burst.style.left = `${bounds.left + bounds.width/2}px`;
      burst.style.top = `${bounds.top + bounds.height/2}px`;
      const colors = ["#56d5e5","#60a5fa","#c084fc","#f5b544","#34d399","#fb7185"];
      for (let i=0; i<12; i++) {
        const dot = document.createElement("span"), angle = i * Math.PI / 6, distance = 42 + (i % 3) * 15;
        dot.style.setProperty("--confetti-x", `${Math.cos(angle)*distance}px`);
        dot.style.setProperty("--confetti-y", `${Math.sin(angle)*distance}px`);
        dot.style.backgroundColor = colors[i % colors.length];
        burst.append(dot);
      }
      document.body.append(burst);
      burst.addEventListener("animationend", clearBurst, { once: true });
      burstTimer = setTimeout(clearBurst, 1150);
    });
    reduced.addEventListener("change", () => { if (reduced.matches) clearBurst(); });
  }

  function init() {
    initEntrances();
    initCounters();
    initGlassLights();
    initHeroParallax();
    initHeroGlow();
    initScrollProgress();
    initEasterEggs();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
