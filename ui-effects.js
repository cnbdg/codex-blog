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

  function initCollectorEggs() {
    if (!window.addEventListener || !document.body?.classList) return;
    const body = document.body;
    const qs = selector => document.querySelector(selector);
    const create = (className, tag = "span") => Object.assign(document.createElement(tag), { className });
    const keys = ["gravity", "tod", "cat", "firefly"];
    const labels = ["反重力", "时间旅行", "迷路的像素猫", "萤火"];
    const storageKey = "cnbdg-eggs";
    function readStamps() {
      try {
        const stored = JSON.parse(localStorage.getItem(storageKey)) || {};
        return Object.fromEntries(keys.filter(key => stored[key] === true).map(key => [key, true]));
      } catch { return {}; }
    }
    let stamps = readStamps(), badge, glimmer;
    function displayStamps() {
      const count = keys.filter(key => stamps[key]).length;
      const complete = count === keys.length;
      if (!count) { badge?.remove(); badge = null; }
      if (count && !badge) {
        const reference = qs(body.dataset.readerKind ? "[data-reader-theme]" : "#notificationBtn");
        if (reference) {
          badge = create("egg-stamps", "button");
          badge.type = "button";
          badge.addEventListener("click", () => window.toast?.(badge.title));
          reference.before(badge);
        }
      }
      if (badge) {
        const text = complete ? "你找到了所有彩蛋" : `已发现 ${count}/4 个彩蛋`;
        badge.textContent = "★".repeat(count) + (complete ? " ✦" : "");
        badge.title = text;
        badge.setAttribute("aria-label", text);
        badge.classList.toggle("is-complete", complete);
      }
      body.classList.toggle("egg-completed", complete);
      if (complete && !glimmer) {
        glimmer = create("egg-glimmer");
        glimmer.setAttribute("aria-hidden", "true");
        body.append(glimmer);
      } else if (!complete) { glimmer?.remove(); glimmer = null; }
    }
    function stamp(key) {
      stamps = { ...readStamps(), ...stamps };
      if (stamps[key]) return;
      stamps[key] = true;
      const count = keys.filter(name => stamps[name]).length;
      try { localStorage.setItem(storageKey, JSON.stringify(count === 4 ? { ...stamps, completed: true } : stamps)); } catch {}
      displayStamps();
      const text = `彩蛋 ${count}/4 · ${labels[keys.indexOf(key)]}`;
      window.toast?.(count === 4 ? `${text} · 已解锁微光模式` : text);
    }
    displayStamps();
    window.addEventListener("storage", event => {
      if (event.key === storageKey || event.key === null) { stamps = readStamps(); displayStamps(); }
    });

    // Floating transformation is additive so card hover/entrances keep their own transforms.
    let gravity, gravitySettleTimer = 0;
    const fine = matchMedia("(hover: hover) and (pointer: fine)");
    function stopGravity(immediate = false) {
      if (!gravity) return;
      const active = gravity;
      gravity = null;
      clearTimeout(active.timer);
      cancelAnimationFrame(active.frame);
      delete body.dataset.eggGravity;
      for (const { node, animation } of active.items) {
        animation.cancel();
        node.style.removeProperty("--egg-avoid-x");
        node.style.removeProperty("--egg-avoid-y");
        if (immediate) node.classList.remove("egg-floating");
      }
      if (!immediate) gravitySettleTimer = setTimeout(() => {
        for (const { node } of active.items) if (!gravity?.items.some(item => item.node === node)) node.classList.remove("egg-floating");
      }, 240);
    }
    function startGravity() {
      stamp("gravity");
      if (reduced.matches || gravity || !Element.prototype.animate) return;
      clearTimeout(gravitySettleTimer);
      document.querySelectorAll(".egg-floating").forEach(node => node.classList.remove("egg-floating"));
      const duration = 8000;
      const nodes = [...document.querySelectorAll(".page.active :is(.glass-card,.post-item,.thread-card), #readerMain .glass-card")];
      const items = nodes.map((node, i) => {
        node.classList.add("egg-floating");
        const frames = Array.from({ length: 41 }, (_, j) => {
          const t = j / 40, strength = Math.min(1, t / .045, (1 - t) / .07);
          const y = Math.sin((t * duration + (i % 12) * 137) * Math.PI / 1800) * 3 * strength;
          return { transform: `translateY(${y.toFixed(2)}px)` };
        });
        return { node, rect: node.getBoundingClientRect(), near: false, animation: node.animate(frames, { duration, composite: "add" }) };
      });
      body.dataset.eggGravity = "active";
      gravity = { items, timer: setTimeout(stopGravity, duration), frame: 0, dirty: false };
    }
    const invalidateGravity = () => { if (gravity) gravity.dirty = true; };
    window.addEventListener("scroll", invalidateGravity, { passive: true });
    window.addEventListener("resize", invalidateGravity, { passive: true });
    let pointerX = 0, pointerY = 0;
    function aimAway() {
      const state = gravity;
      if (!state) return;
      state.frame = 0;
      if (state.dirty) { state.items.forEach(item => { item.rect = item.node.getBoundingClientRect(); }); state.dirty = false; }
      for (const item of state.items) {
        const box = item.rect;
        const edge = Math.hypot(Math.max(box.left - pointerX, pointerX - box.right, 0), Math.max(box.top - pointerY, pointerY - box.bottom, 0));
        if (edge >= 160 || !item.node.isConnected) {
          if (item.near) {
            item.near = false;
            item.node.style.removeProperty("--egg-avoid-x");
            item.node.style.removeProperty("--egg-avoid-y");
          }
          continue;
        }
        const x = box.left + box.width / 2 - pointerX, y = box.top + box.height / 2 - pointerY;
        const ratio = 2 * (1 - edge / 160) / Math.max(1, Math.hypot(x, y));
        item.near = true;
        item.node.style.setProperty("--egg-avoid-x", `${(x * ratio).toFixed(2)}px`);
        item.node.style.setProperty("--egg-avoid-y", `${(y * ratio).toFixed(2)}px`);
      }
    }
    document.addEventListener("pointermove", event => {
      if (!gravity || !fine.matches || event.pointerType === "touch") return;
      pointerX = event.clientX; pointerY = event.clientY;
      if (!gravity.frame) gravity.frame = requestAnimationFrame(aimAway);
    }, { passive: true });
    document.addEventListener("pointerleave", () => {
      if (!gravity) return;
      pointerX = pointerY = -10000;
      if (!gravity.frame) gravity.frame = requestAnimationFrame(aimAway);
    }, { passive: true });

    let wash, todTimer, washCleanup, washFrame;
    function timeTravel() {
      stamp("tod");
      const hour = new Date().getHours();
      const tone = hour >= 5 && hour < 9 ? "morning" : hour >= 9 && hour < 17 ? "noon" : hour >= 17 && hour < 20 ? "dusk" : "night";
      clearTimeout(todTimer);
      clearTimeout(washCleanup);
      cancelAnimationFrame(washFrame);
      if (!wash) {
        wash = create("egg-timewash");
        wash.setAttribute("aria-hidden", "true");
        body.prepend(wash);
      }
      body.dataset.tod = tone;
      wash.dataset.tone = tone;
      if (reduced.matches) wash.classList.add("is-on");
      else washFrame = requestAnimationFrame(() => { washFrame = requestAnimationFrame(() => wash?.classList.add("is-on")); });
      todTimer = setTimeout(() => {
        delete body.dataset.tod;
        wash.classList.remove("is-on");
        const clear = () => { wash?.remove(); wash = null; };
        if (reduced.matches) clear();
        else washCleanup = setTimeout(clear, 620);
      }, 5000);
    }

    const gravityKeys = ["arrowdown","arrowdown","arrowup","arrowup","arrowleft","arrowright","arrowleft","arrowright","a","b"];
    let gravityKey = 0, taps = 0, lastT = -Infinity;
    document.addEventListener("keydown", event => {
      if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.("input,textarea,select,[contenteditable]:not([contenteditable=false]),dialog") || qs("dialog[open]")) {
        gravityKey = taps = 0;
        return;
      }
      const key = event.key.toLowerCase(), now = performance.now();
      gravityKey = key === gravityKeys[gravityKey] ? gravityKey + 1 : Number(key === gravityKeys[0]);
      if (gravityKey === gravityKeys.length) { gravityKey = 0; startGravity(); }
      taps = key === "t" ? (now - lastT < 900 ? taps + 1 : 1) : 0;
      if (key === "t") lastT = now;
      if (taps === 3) { taps = 0; timeTravel(); }
    });
    const mobile = matchMedia("(max-width: 1023px)");
    const hero = qs("#home .hero-copy h1");
    let lastTap = -Infinity, lastDouble = -Infinity, firstTouch;
    function doubleHero(now) {
      if (now - lastDouble < 480 || !mobile.matches) return;
      lastDouble = now;
      startGravity();
    }
    hero?.addEventListener("dblclick", () => doubleHero(performance.now()));
    hero?.addEventListener("pointerdown", event => {
      if (event.pointerType === "touch" && event.isPrimary && mobile.matches) {
        firstTouch = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now() };
      }
    });
    hero?.addEventListener("pointercancel", () => { firstTouch = null; lastTap = -Infinity; });
    hero?.addEventListener("pointerup", event => {
      const touch = firstTouch, now = performance.now();
      firstTouch = null;
      if (touch?.id !== event.pointerId || now - touch.time > 330 || Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 12) return;
      if (now - lastTap < 320) { lastTap = -Infinity; doubleHero(now); }
      else lastTap = now;
    });

    for (const theme of document.querySelectorAll("#themeBtn,[data-reader-theme]")) {
      let held, holdTimer, suppressUntil = 0;
      const cancelHold = event => {
        if (!held || (event && event.pointerId !== held.id)) return;
        clearTimeout(holdTimer);
        if (held.fired) suppressUntil = performance.now() + 550;
        held = null;
        theme.classList.remove("egg-holding");
      };
      theme.addEventListener("pointerdown", event => {
        if (event.pointerType !== "touch" || !event.isPrimary || !mobile.matches) return;
        held = { id: event.pointerId, x: event.clientX, y: event.clientY, fired: false };
        theme.classList.add("egg-holding");
        holdTimer = setTimeout(() => { if (held) { held.fired = true; timeTravel(); } }, 1500);
      });
      theme.addEventListener("pointermove", event => {
        if (held?.id === event.pointerId && !held.fired && Math.hypot(event.clientX - held.x, event.clientY - held.y) > 10) cancelHold(event);
      });
      theme.addEventListener("pointerleave", cancelHold);
      theme.addEventListener("pointerup", cancelHold);
      theme.addEventListener("pointercancel", cancelHold);
      window.addEventListener("blur", () => cancelHold());
      theme.addEventListener("contextmenu", event => { if (held) event.preventDefault(); });
      theme.addEventListener("click", event => {
        if ((held?.fired || performance.now() < suppressUntil) && event.detail > 0) {
          event.preventDefault();
          event.stopImmediatePropagation();
          suppressUntil = 0;
        }
      }, true);
    }

    const screenLayer = (className, decorative = true) => {
      const layer = create(className, "div");
      if (decorative) layer.setAttribute("aria-hidden", "true");
      body.append(layer);
      return layer;
    };
    let catLayer, catTimer, catRide;
    function clearCat() {
      clearTimeout(catTimer);
      catRide?.cancel();
      catRide = null;
      catLayer?.remove();
      catLayer = null;
    }
    function showCat() {
      stamp("cat");
      clearCat();
      catLayer = screenLayer("egg-cat-layer", false);
      const cat = create("egg-cat", "button");
      cat.type = "button";
      cat.setAttribute("aria-label", "和迷路的像素猫打招呼");
      cat.innerHTML = `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <path fill="#392657" d="M1 0h3v2h2v1h4V2h2V0h3v8h1v5h-2v2H2v-2H0V8h1z"/>
        <path fill="#ffb38d" d="M2 2h2v2h2v1h4V4h2V2h2v6h1v4h-2v2H3v-2H1V8h1z"/>
        <path fill="#e77998" d="M2 2h2v2H2zm10 0h2v2h-2zM2 10h2v1H2zm10 0h2v1h-2z"/>
        <path fill="#fff1d0" d="M4 10h8v3H4z"/><path fill="#392657" d="M4 7h2v2H4zm6 0h2v2h-2zm-3 3h2v1H7z"/>
      </svg><span class="egg-cat-speech" aria-hidden="true"></span>`;
      catLayer.append(cat);
      if (!reduced.matches && cat.animate) catRide = cat.animate([
        { transform: "translate(120px, 12px)", offset: 0 },
        { transform: "translate(-112px, 0)", offset: .24 },
        { transform: "translate(-65px, 0)", offset: .60 },
        { transform: "translate(120px, 8px)", offset: 1 }
      ], { duration: 5000, easing: "linear", fill: "both" });
      catTimer = setTimeout(clearCat, 5000);
      let pet = 0;
      cat.addEventListener("click", () => {
        pet++;
        clearTimeout(catTimer);
        catRide?.pause();
        if (pet < 3) {
          cat.querySelector(".egg-cat-speech").textContent = pet === 1 ? "？" : "！";
          cat.setAttribute("aria-label", pet === 1 ? "像素猫好奇地看着你" : "像素猫认出你了");
          catTimer = setTimeout(clearCat, 7000);
          return;
        }
        if (reduced.matches) { clearCat(); return; }
        const box = cat.getBoundingClientRect();
        cat.remove();
        for (let i=0; i<8; i++) {
          const heart = create("egg-heart");
          heart.setAttribute("aria-hidden", "true");
          const angle = Math.PI * i / 4;
          heart.textContent = "♥";
          heart.style.left = `${box.x + box.width / 2}px`;
          heart.style.top = `${box.y + box.height / 2}px`;
          heart.style.setProperty("--egg-x", `${Math.cos(angle) * 46}px`);
          heart.style.setProperty("--egg-y", `${Math.sin(angle) * 42 - 12}px`);
          catLayer.append(heart);
        }
        catTimer = setTimeout(clearCat, 750);
      });
    }
    const input = qs("#searchInput");
    const isCat = () => input.value.trim() === "404";
    function quietCatQuery(event) {
      if (event.isComposing || !isCat()) return;
      event.stopImmediatePropagation();
      // Clearing results also invalidates a pending request for the previous input.
      window.search?.("");
    }
    input?.addEventListener("input", quietCatQuery, true);
    input?.addEventListener("compositionend", quietCatQuery, true);
    input?.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || !isCat() || !qs("#searchDialog")?.open) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      window.closeDialog?.(qs("#searchDialog"));
      showCat();
    }, true);

    let flies, flyTimer;
    function clearFlies() { clearTimeout(flyTimer); flies?.remove(); flies = null; }
    function fireflies() {
      stamp("firefly");
      if (reduced.matches || flies) return;
      flies = screenLayer("egg-fireflies");
      for (let i = 0; i < 24; i++) {
        const dot = create("egg-firefly");
        dot.style.left = `${7 + Math.random() * 86}%`;
        dot.style.top = `${19 + Math.random() * 72}%`;
        dot.style.setProperty("--egg-size", `${3 + Math.random() * 3}px`);
        dot.style.setProperty("--egg-x", `${Math.random() * 100 - 50}px`);
        dot.style.setProperty("--egg-y", `${-45 - Math.random() * 90}px`);
        dot.style.setProperty("--egg-drift", `${5 + Math.random() * 4}s`);
        dot.style.setProperty("--egg-phase", `${-Math.random() * 4}s`);
        flies.append(dot);
      }
      flyTimer = setTimeout(clearFlies, 10000);
    }
    if (["article", "thread"].includes(body.dataset.readerKind)) {
      let laps = 0, edge = "top", edgeAt = -Infinity;
      window.addEventListener("scroll", event => {
        if (event.target !== document) return;
        const scroll = document.scrollingElement, now = performance.now();
        const limit = scroll ? scroll.scrollHeight - scroll.clientHeight : 0;
        if (limit < 100) return;
        if (scroll.scrollTop >= limit - 8 && edge !== "bottom") {
          if (now - edgeAt >= 4000) laps = 0;
          edge = "bottom"; edgeAt = now;
        } else if (scroll.scrollTop <= 8 && edge === "bottom") {
          laps = now - edgeAt < 4000 ? laps + 1 : 0;
          edge = "top"; edgeAt = now;
          if (laps === 3) { laps = 0; fireflies(); }
        }
      }, { passive: true });
    }
    reduced.addEventListener("change", () => {
      if (!reduced.matches) return;
      stopGravity(true);
      clearCat();
      clearFlies();
    });
    window.addEventListener("blog-page-change", () => stopGravity(true));
  }

  function init() {
    initEntrances();
    initCounters();
    initGlassLights();
    initHeroParallax();
    initHeroGlow();
    initScrollProgress();
    initEasterEggs();
    initCollectorEggs();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
