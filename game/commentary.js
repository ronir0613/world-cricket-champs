/* ==========================================================================
   Match commentary from recorded clips (assets/commentary, made from the
   commentary/ folder by tools/commentary.py, which also writes catalog.json:
   each clip's category, duration, priority and whether it may be interrupted).

   say(event)    a ball's outcome: "miss-and-leave", "0", "1", "2", "3", "4", "6",
                 "catch", "bowled", "runout", "wide", "noball", "byes". Cuts off an
                 earlier ball's line; picks one of the clip's recorded variants.
   special(name) a longer piece ("virat", "bumrah", "smith", "starc", or any
                 catalogue clip). Nothing interrupts it: ball calls are dropped
                 until it ends.
   intro(when)   the match intro for "morning" | "afternoon" | "evening" | "night"
                 (falls back to the plain intro); resolves when it ends or is skipped.
   play(slug, { priority, interruptible, tag, queue, wait, ttl, onStart })
                 the general form. A clip may cut the one playing only if that one
                 is interruptible and the new one's priority is at least as high
                 (ball calls always replace ball calls). Otherwise it is dropped,
                 or with queue: true waits in a small queue for the gap (ttl in
                 seconds; stale entries are thrown away). wait: true never cuts
                 anything: it plays now if silent, else queues. onStart(slug) runs
                 when it actually starts. Returns true if it started now.
   cut(tag)      stop the clip playing (and anything queued) carrying that tag,
                 even an uninterruptible one: the Kohli lines when Kohli is out.
   remaining()   seconds left of the clip playing; idle() resolves when it ends.
   A clip that is missing or fails to play is simply skipped.

   For tests: createCommentary({ catalog, createAudio, now }) - see tests/.
   ========================================================================== */
const BASE = new URL("../assets/commentary/", import.meta.url).href;
const EVENTS = ["miss-and-leave", "0", "1", "2", "3", "4", "6", "catch", "bowled", "runout", "wide", "noball", "byes"];
/* who each special is about: it plays when that team is batting or bowling */
export const SPECIALS = {
  virat: { team: "IND", role: "bat" },
  bumrah: { team: "IND", role: "bowl" },
  smith: { team: "AUS", role: "bat" },
  starc: { team: "AUS", role: "bowl" }
};
const QUEUE_MAX = 3;

/* rules for a clip the catalogue does not know (or before it has loaded) */
function guess(slug) {
  if (EVENTS.includes(slug)) return { slug, category: "ball", priority: ["catch", "bowled", "runout"].includes(slug) ? 70 : 50, interruptible: true };
  if (slug.startsWith("match-intro")) return { slug, category: "intro", priority: 90, interruptible: false };
  return { slug, category: "special", priority: 65, interruptible: false, tag: slug === "virat" || slug.startsWith("kohli-") && slug !== "kohli-out" ? "kohli" : undefined };
}

export async function loadCatalog(base = BASE) {
  const res = await fetch(base + "catalog.json");
  if (!res.ok) throw new Error(`commentary catalogue: ${res.status}`);
  return res.json();
}

export function createCommentary({
  volume = 0.9, enabled = true, catalog = null, base = BASE,
  createAudio = (url) => new Audio(url),
  now = () => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000,
  rng = Math.random
} = {}) {
  const clips = new Map();       /* slug -> audio element */
  const missing = new Set();
  const meta = new Map();        /* slug -> catalogue entry */
  let current = null;            /* { slug, audio, kind, priority, interruptible, tag, finish } */
  let paused = false;
  let queue = [];                /* { slug, opts, expires } */
  let idleWaiters = [];

  function useCatalog(cat) {
    for (const c of (cat && cat.clips) || []) meta.set(c.slug, c);
  }
  if (catalog) useCatalog(catalog);
  const ready = catalog ? Promise.resolve(true)
    : enabled && typeof fetch === "function" ? loadCatalog(base).then((c) => { useCatalog(c); return true; }).catch(() => false)
      : Promise.resolve(false);
  const info = (slug) => meta.get(slug) || guess(slug);

  function clip(slug) {
    if (clips.has(slug)) return clips.get(slug);
    const audio = createAudio(base + (info(slug).file || slug + ".mp3"));
    audio.preload = "auto";
    audio.volume = volume;
    audio.addEventListener("error", () => missing.add(slug));
    clips.set(slug, audio);
    return audio;
  }
  /* warm the short, frequent ones; the long conversations load when first needed */
  if (enabled) ["match-intro", ...EVENTS, ...Object.keys(SPECIALS)].forEach(clip);
  ready.then(() => {
    if (!enabled) return;
    for (const c of meta.values()) if (c.category === "ball" || c.category === "intro") clip(c.slug);
  });

  function variant(slug) {
    const m = meta.get(slug);
    const all = [slug, ...((m && m.variants) || [])].filter((s) => !missing.has(s));
    return all.length ? all[Math.floor(rng() * all.length) % all.length] : slug;
  }
  function settleIdle() {
    if (current) return;
    const w = idleWaiters; idleWaiters = [];
    w.forEach((fn) => fn());
  }
  function stopCurrent() {
    if (!current) return;
    const c = current;
    current = null;
    c.audio.pause();
    c.finish(true, false);          /* whoever stopped it decides what plays next */
  }
  function start(slug, opts) {
    const m = info(slug);
    return new Promise((resolve) => {
      if (!enabled || missing.has(slug)) { resolve(false); return; }
      const audio = clip(slug);
      let settled = false;
      const entry = {
        slug, audio, kind: opts.kind || m.category,
        priority: opts.priority ?? m.priority ?? 50,
        interruptible: opts.interruptible ?? m.interruptible ?? true,
        tag: opts.tag ?? m.tag, started: now(), duration: m.duration
      };
      const finish = (played, next = true) => {
        if (settled) return;
        settled = true;
        audio.removeEventListener("ended", onEnded);
        if (current === entry) current = null;
        resolve(played);
        if (!current && next) drain();
        settleIdle();
      };
      const onEnded = () => finish(true);
      entry.finish = finish;
      audio.addEventListener("ended", onEnded);
      current = entry;
      try { audio.currentTime = 0; } catch { /* not loaded yet */ }
      const p = audio.play();
      if (p && p.catch) p.catch(() => { missing.add(slug); finish(false); });   /* blocked or missing: carry on silently */
    });
  }
  /* may a new line (priority, kind) take over from the one playing? */
  function canCut(m, opts) {
    if (!current) return true;
    if (!current.interruptible) return false;
    const kind = opts.kind || m.category;
    if (kind === "ball" && current.kind === "ball") return true;
    return (opts.priority ?? m.priority ?? 50) >= current.priority;
  }
  function enqueue(slug, opts) {
    const ttl = opts.ttl ?? 10;
    queue = queue.filter((q) => q.slug !== slug);
    queue.push({ slug, opts, expires: now() + ttl });
    queue.sort((a, b) => (b.opts.priority ?? info(b.slug).priority ?? 0) - (a.opts.priority ?? info(a.slug).priority ?? 0));
    if (queue.length > QUEUE_MAX) queue.length = QUEUE_MAX;
  }
  function drain() {
    if (current || paused || !enabled) return;
    const t = now();
    queue = queue.filter((q) => q.expires >= t);
    const next = queue.shift();
    if (!next) return;
    if (next.opts.onStart) next.opts.onStart(next.slug);
    start(next.slug, next.opts);
  }
  function play(slug, opts = {}) {
    if (!enabled || paused || !slug) return false;
    const m = info(slug);
    if (current && opts.wait) { enqueue(slug, opts); return false; }
    if (!canCut(m, opts)) {
      if (opts.queue) enqueue(slug, opts);
      return false;
    }
    stopCurrent();
    if (opts.onStart) opts.onStart(slug);
    start(slug, opts);
    return true;
  }

  return {
    ready,
    get busy() { return !!current && current.kind !== "ball"; },
    get speaking() { return !!current; },
    get current() { return current && { slug: current.slug, kind: current.kind, priority: current.priority, interruptible: current.interruptible, tag: current.tag }; },
    get queued() { return queue.map((q) => q.slug); },
    info, has: (slug) => meta.has(slug),
    play,
    queue(slug, opts = {}) { if (!play(slug, { ...opts, queue: true }) && !current) drain(); },
    say(name) { return play(variant(name), { kind: "ball" }); },
    special(name) {
      if (!enabled || paused || (current && current.kind !== "ball")) return false;
      return play(name, { interruptible: false, kind: info(name).category === "ball" ? "special" : undefined });
    },
    intro(when) {
      stopCurrent();
      queue = [];
      const slug = when && when !== true ? `match-intro-${when}` : "match-intro";
      const go = () => {
        const chosen = meta.size && !meta.has(slug) ? "match-intro" : slug;
        return start(chosen, { kind: "intro" }).then((ok) => ok || chosen === "match-intro" ? ok : start("match-intro", { kind: "intro" }));
      };
      return meta.size ? go() : ready.then(go);
    },
    cut(tag) {
      const before = queue.length;
      queue = queue.filter((q) => (q.opts.tag ?? info(q.slug).tag) !== tag);
      if (current && current.tag === tag) { stopCurrent(); return true; }
      return queue.length !== before;
    },
    remaining() {
      if (!current) return 0;
      const a = current.audio;
      const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : current.duration || 0;
      return Math.max(0, total - (a.currentTime || 0));
    },
    idle() { return current ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve(); },
    skip() { queue = []; stopCurrent(); },
    pause(on) {
      paused = on;
      if (!current) { if (!on) drain(); return; }
      if (on) current.audio.pause(); else { const p = current.audio.play(); if (p && p.catch) p.catch(() => {}); }
    },
    stop() { queue = []; stopCurrent(); clips.forEach((a) => { a.pause(); a.src = ""; }); clips.clear(); settleIdle(); }
  };
}
