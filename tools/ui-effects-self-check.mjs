import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { parseHTML } from "linkedom";

const source = await readFile(new URL("../ui-effects.js", import.meta.url), "utf8");

function fixture(reducedAtStartup = false, preciseAtStartup = true) {
  const { document, Event } = parseHTML('<section id="home"><div class="hero-visual" aria-hidden="true"></div><div class="feed-head"><span>最新博客</span></div><div class="author-card"><div class="stats"><b>0</b><b>3</b></div></div></section>');
  const frames = new Map(), observers = [], animations = [];
  const preference = matches => ({ matches, change: null, addEventListener(_, handler) {
    const previous = this.change;
    this.change = () => { previous?.(); handler(); };
  } });
  const reduced = preference(reducedAtStartup), precise = preference(preciseAtStartup);
  let time = 0, id = 0, mutation;
  const io = class {
    constructor(callback) { observers.push(this); this.callback = callback; this.nodes = new Set(); }
    observe(target) { this.nodes.add(target); }
    unobserve(target) { this.nodes.delete(target); }
    disconnect() { this.nodes.clear(); }
    show(target) { if (this.nodes.has(target)) this.callback([{ target, isIntersecting: true }]); }
  };
  const art = document.querySelector(".hero-visual");
  art.getBoundingClientRect = () => ({ left: 20, top: 30, width: 100, height: 100 });
  Object.defineProperties(art, { offsetWidth: { value: 100 }, offsetHeight: { value: 100 } });
  const block = document.querySelector(".feed-head > span");
  block.animate = (steps, options) => {
    const animation = { steps, options, cancel() {}, finished: Promise.resolve() };
    animations.push(animation);
    return animation;
  };
  runInNewContext(source, {
    document, window: { IntersectionObserver: io }, IntersectionObserver: io,
    MutationObserver: class { constructor(callback) { mutation = callback; } observe() {} disconnect() {} },
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    matchMedia: query => query.includes("reduced-motion") ? reduced : precise,
    performance: { now: () => time },
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: key => frames.delete(key)
  });
  return {
    document, observers, block, art, reduced, animations, frames,
    mutate: () => mutation?.(),
    step(now) {
      time = now;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach(callback => callback(now));
    },
    move(pointerType, x = 70) {
      art.dispatchEvent(Object.assign(new Event("pointermove"), { pointerType, clientX: x, clientY: 80 }));
    }
  };
}

const normal = fixture();
const [entrance, counts] = normal.observers;
entrance.show(normal.block);
entrance.show(normal.block);
assert.equal(normal.animations.length, 1, "section animates once");
assert.deepEqual(Object.keys(normal.animations[0].steps[0]).sort(), ["opacity", "transform"]);
const metric = normal.document.querySelector(".stats b");
counts.show(metric);
assert.equal(metric.hasAttribute("data-hud-counting"), false, "wait for async totals");
metric.textContent = "42";
normal.mutate();
normal.step(140);
const overlay = metric.querySelector("[data-hud-count-visual]");
assert.equal(overlay.getAttribute("aria-hidden"), "true");
assert.equal(metric.firstChild.textContent, "42", "counter leaves the data value unchanged");
assert.ok(Number(overlay.textContent) > 0 && Number(overlay.textContent) < 42);
// Same write shape as script.js when the cloud feed replaces its cached totals.
metric.textContent = "96";
assert.equal(overlay.isConnected, false);
normal.step(200);
const refreshed = metric.querySelector("[data-hud-count-visual]");
assert.ok(refreshed, "a feed rewrite must not cut the animation short");
assert.equal(metric.firstChild.textContent, "96");
assert.ok(Number(refreshed.textContent) > 0 && Number(refreshed.textContent) < 96, "count cannot read its own overlay");
normal.step(320);
counts.show(metric);
assert.equal(metric.textContent, "96");
assert.equal(metric.hasAttribute("data-hud-counting"), false, "counter cleans up and cannot replay");

normal.move("touch");
assert.equal(normal.frames.size, 0);
normal.move("mouse");
normal.move("mouse", 88);
assert.equal(normal.frames.size, 1, "mouse movements share the next frame");
normal.step(360);
const halo = normal.art.querySelector("[data-hud-pointer-glow]");
assert.equal(halo.getAttribute("aria-hidden"), "true");
assert.match(halo.style.transform, /translate3d\(68px, 50px/);
normal.reduced.matches = true;
normal.reduced.change();
assert.equal(halo.hidden, true);

const reduced = fixture(true);
assert.equal(reduced.observers.length, 0);
reduced.move("mouse");
assert.equal(reduced.frames.size, 0);
const mobile = fixture(false, false);
mobile.move("mouse");
assert.equal(mobile.frames.size, 0);
console.log("PASS UI effects: one-shot reveal and count-up, real totals, frame batching, mobile and reduced motion");
