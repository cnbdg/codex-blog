// Deterministic contract check: real page markup, controllable animation clocks.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { parseHTML } from "linkedom";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const [html, script] = await Promise.all([read("../index.html"), read("../motion-system.js")]);

function fixture(mobile, reduced = false) {
  const { document, HTMLElement } = parseHTML(html);
  const window = { matchMedia: q => ({ matches: q.includes("max-width") ? mobile : q.includes("reduced-motion") && reduced }) };
  const tracks = [];
  // Test only the public routing contract, independent of startup observers.
  Object.defineProperty(document, "readyState", { value: "loading" });
  const original = HTMLElement.prototype.animate;
  HTMLElement.prototype.animate = function (frames, options) {
    let finish, reject;
    const finished = new Promise((ok, fail) => { finish = ok; reject = fail; });
    const track = { element: this, frames, options, finished, finish,
      cancelled: false, cancel() { this.cancelled = true; reject(new Error("cancelled")); } };
    tracks.push(track);
    return track;
  };
  runInNewContext(script, { document, window, getComputedStyle: () => ({ opacity: "1", transform: "none" }) });
  function navigate(to) {
    const from = document.querySelector(".page.active");
    const next = document.getElementById(to);
    const done = window.blogMotion.transitionPage({ from: from.id, to, update() {
      from.classList.remove("active");
      next.classList.add("active");
    } });
    assert.deepEqual([...document.querySelectorAll(".page.active")].map(p => p.id), [to]);
    return done;
  }
  const restore = () => {
    if (original) HTMLElement.prototype.animate = original;
    else delete HTMLElement.prototype.animate;
  };
  return { tracks, navigate, state: window.blogMotion.state, restore };
}

for (const mobile of [true, false]) {
  const { tracks, navigate, state, restore } = fixture(mobile);
  try {
    const first = navigate("messages");
    const old = tracks.slice();
    assert.equal(old.length, 2, "message header and inbox label should enter independently");
    const next = navigate("notifications");
    const fresh = tracks.slice(old.length);
    assert.equal(fresh.length, 2);
    assert.equal(old.every(t => t.cancelled), true);
    await first;
    assert.ok(state.activeTransition, "obsolete completion must not clear current transition");
    assert.equal(state.lastDirection, mobile ? "forward" : "backward");
    assert.match(fresh[0].frames[0].transform, mobile ? /translate3d\([1-9]\d*px, 0, 0\)/ : /translate3d\(0, -[1-9]\d*px, 0\)/);
    assert.ok(fresh[0].options.duration < fresh[1].options.duration);
    fresh.forEach(t => t.finish());
    await next;
    assert.equal(state.activeTransition, null);
    assert.equal(tracks.every(t => !t.element.style.willChange), true);
  } finally { restore(); }
}
const reduced = fixture(true, true);
try {
  await reduced.navigate("forum");
  assert.equal(reduced.tracks.length, 0);
  assert.equal(reduced.state.activeTransition, null);
} finally { reduced.restore(); }
console.log("PASS nav motion: mobile/desktop direction, two tracks, interruption, reduced motion");
