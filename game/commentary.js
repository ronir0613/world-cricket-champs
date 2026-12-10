/* ==========================================================================
   Match commentary from recorded clips (assets/commentary, made from the
   commentary/ folder by tools/commentary.py, which also writes catalog.json:
   each clip's category, duration, priority and whether it may be interrupted).

   say(event)    a ball's outcome: "miss-and-leave", "0", "1", "2", "3", "4", "6",
                 "catch", "wide", "noball", "byes". Cuts off an earlier ball's
                 line; picks one of the group's recorded one-liners (Richard),
                 never the same one twice running. When that one-liner has
                 follow-ups (Daniel's replies, listed per clip in the catalogue)
                 and plays to its end, one of them follows now and then
                 (followChance); the next ball's call cuts it.
                 A moment clip ("bowled", "catch-keeper", "inside-edge",
                 "decision-out" ...: categories event / decision / break) is a
                 two-voice piece that plays in full: nothing but stop/skip cuts
                 it. It cuts ball chatter and pace lines; a wicket or decision
                 also cuts a conversation or player line.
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
import { cachedClip } from "./commentary-store.js?v=1";
const BASE = new URL("../assets/commentary/", import.meta.url).href;
const STALL = 4;      /* s without progress (or still loading) before a clip is given up (watch) */
const EVENTS = ["miss-and-leave", "0", "1", "2", "3", "4", "6", "catch", "wide", "noball", "byes"];
/* clips that play in full and hold the game until they end */
export const MOMENT = new Set(["event", "decision", "break"]);
/* what a moment may cut off. Ball chatter always; a conversation or player line
   only for a wicket or an umpire's decision (the broadcast drops the chat for
   those); never the intro, the match-over line or another moment. */
const CHATTER = new Set(["ball", "followup", "special", "pace"]);
const TALK = new Set(["lengthy", "rare", "player"]);
const cutsTalk = (m) => m.category === "decision" || /^wicket/.test(m.trigger || "");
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
  if (EVENTS.includes(slug)) return { slug, category: "ball", priority: slug === "catch" ? 70 : 50, interruptible: true };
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
  rng = Math.random, followChance = 0.4, night = false
} = {}) {
  const clips = new Map();       /* slug -> audio element */
  const missing = new Set();
  const meta = new Map();        /* slug -> catalogue entry */
  let current = null;            /* { slug, audio, kind, priority, interruptible, tag, finish } */
  let paused = false;
  let queue = [];                /* { slug, opts, expires } */
  let idleWaiters = [];
  const groups = new Map();      /* "4" -> ["4-1", "4-2" ...] (variantOf) */
  const lastPick = new Map();    /* group -> slug said last time */
  let lastFollow = null;

  function useCatalog(cat) {
    for (const c of (cat && cat.clips) || []) {
      meta.set(c.slug, c);
      if (c.variantOf) { if (!groups.has(c.variantOf)) groups.set(c.variantOf, []); groups.get(c.variantOf).push(c.slug); }
    }
  }
  if (catalog) useCatalog(catalog);
  const ready = catalog ? Promise.resolve(true)
    : enabled && typeof fetch === "function" ? loadCatalog(base).then((c) => { useCatalog(c); return true; }).catch(() => false)
      : Promise.resolve(false);
  const info = (slug) => meta.get(slug) || guess(slug);

  function clip(slug) {
    if (clips.has(slug)) return clips.get(slug);
    const file = info(slug).file || slug + ".mp3";
    /* fetched in the background from the home screen (game/commentary-store.js) */
    const audio = createAudio((base === BASE && cachedClip(file)) || base + file);
    audio.preload = "auto";
    audio.volume = volume;
    audio.addEventListener("error", () => missing.add(slug));
    clips.set(slug, audio);
    return audio;
  }
  /* warm the short, frequent ones; the long conversations load when first needed */
  if (enabled && catalog) ["match-intro", ...Object.keys(SPECIALS)].forEach(clip);
  ready.then(() => {
    if (!enabled) return;
    for (const c of meta.values()) if (["ball", "followup", "intro"].includes(c.category)) clip(c.slug);
  });

  /* one of a group's one-liners: not the last one said, not a night line by day */
  function variant(slug) {
    const m = meta.get(slug);
    let all = [...(meta.has(slug) ? [slug] : []), ...((m && m.variants) || []), ...(groups.get(slug) || [])];
    all = [...new Set(all)].filter((s) => !missing.has(s) && (night || !(meta.get(s) || {}).nightOnly));
    if (all.length > 1) all = all.filter((s) => s !== lastPick.get(slug));
    if (!all.length) return slug;
    const pick = all[Math.floor(rng() * all.length) % all.length];
    lastPick.set(slug, pick);
    return pick;
  }
  /* a one-liner that played to its end may get Daniel's reply */
  function followUp(slug) {
    const ups = ((meta.get(slug) || {}).followUps || []).filter((s) => !missing.has(s));
    if (!ups.length || current || queue.length || paused || rng() >= followChance) return;
    const options = ups.length > 1 ? ups.filter((s) => s !== lastFollow) : ups;
    const pick = options[Math.floor(rng() * options.length) % options.length];
    lastFollow = pick;
    start(pick, { kind: "followup" });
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
      const onEnded = () => {
        finish(true);
        if (entry.kind === "ball") followUp(slug);
      };
      entry.finish = finish;
      audio.addEventListener("ended", onEnded);
      current = entry;
      try { audio.currentTime = 0; } catch { /* not loaded yet */ }
      const p = audio.play();
      if (p && p.catch) p.catch(() => { missing.add(slug); finish(false); });   /* blocked or missing: carry on silently */
      watch(audio, () => settled, () => finish(false));
    });
  }
  /* Watchdog: a clip that stops moving without "ended" (the phone took the
     audio for a call, the app went to the background, a stalled download)
     would hold play for ever (sayAndWait). If it makes no progress for
     STALL seconds while commentary isn't paused, it counts as finished. */
  function watch(audio, done, give) {
    let last = audio.currentTime || 0, since = now();
    const check = () => {
      if (done()) return;
      if (paused) since = now();
      else if (audio.currentTime > last + 1e-3) { last = audio.currentTime; since = now(); }
      else if (now() - since > STALL) { give(); return; }
      const t = setTimeout(check, 1000);
      if (t && t.unref) t.unref();
    };
    const t = setTimeout(check, 1000);
    if (t && t.unref) t.unref();
  }
  /* may a new line (priority, kind) take over from the one playing? */
  function canCut(m, opts) {
    if (!current) return true;
    const kind = opts.kind || m.category;
    if (MOMENT.has(kind) && (CHATTER.has(current.kind) || (TALK.has(current.kind) && cutsTalk(m)))) return true;
    if (!current.interruptible) return false;
    if (kind === "ball" && (current.kind === "ball" || current.kind === "followup")) return true;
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
    /* stale, or no longer true (valid: the line's own check, e.g. "Kohli still in") */
    queue = queue.filter((q) => q.expires >= t && (!q.opts.valid || q.opts.valid()));
    const next = queue.shift();
    if (!next) return;
    if (next.opts.onStart) next.opts.onStart(next.slug);
    start(next.slug, next.opts);
  }
  function play(slug, opts = {}) {
    if (!enabled || paused || !slug) return false;
    const m = info(slug);
    if (opts.valid && !opts.valid()) return false;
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
    get busy() { return !!current && current.kind !== "ball" && current.kind !== "followup"; },
    /* a moment clip is playing: the game waits for it before the next ball */
    get holding() { return !!current && MOMENT.has(current.kind); },
    set night(v) { night = !!v; },
    get speaking() { return !!current; },
    get current() { return current && { slug: current.slug, kind: current.kind, priority: current.priority, interruptible: current.interruptible, tag: current.tag }; },
    get queued() { return queue.map((q) => q.slug); },
    info, has: (slug) => meta.has(slug),
    play,
    queue(slug, opts = {}) { if (!play(slug, { ...opts, queue: true }) && !current) drain(); },
    say(name) {
      const m = info(name);
      if (MOMENT.has(m.category)) return play(name, {});
      return play(variant(name), { kind: "ball" });
    },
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
    /* something big happened (a wicket, a boundary, an appeal): any chat stops
       now, and whatever was waiting for a gap is dropped */
    hush() {
      queue = queue.filter((q) => MOMENT.has(info(q.slug).category));
      if (current && (TALK.has(current.kind) || current.kind === "pace" || current.kind === "followup" || current.kind === "special")) { stopCurrent(); return true; }
      return false;
    },
    cut(tag) {
      const before = queue.length;
      queue = queue.filter((q) => (q.opts.tag ?? info(q.slug).tag) !== tag);
      if (current && current.tag === tag) { stopCurrent(); return true; }
      return queue.length !== before;
    },
    /* seconds into the clip playing (for syncing pictures to a clip's cue points) */
    position() { return current ? current.audio.currentTime || 0 : 0; },
    get paused() { return paused; },
    remaining() {
      if (!current) return 0;
      const a = current.audio;
      const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : current.duration || 0;
      return Math.max(0, total - (a.currentTime || 0));
    },
    idle() { return current ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve(); },
    skip() { queue = []; stopCurrent(); },
    /* let the voice die away over a second or so (Skip): nothing waits for it */
    fade(seconds = 1.2) {
      queue = [];
      const c = current;
      if (!c) return;
      c.kind = "fading"; c.interruptible = true; c.priority = 0;
      const a = c.audio, v0 = a.volume, t0 = now();
      const step = () => {
        if (current !== c) { a.volume = volume; return; }
        const k = (now() - t0) / seconds;
        if (k >= 1) { stopCurrent(); a.volume = volume; return; }
        a.volume = Math.max(0, v0 * (1 - k));
        setTimeout(step, 50);
      };
      step();
    },
    pause(on) {
      paused = on;
      if (!current) { if (!on) drain(); return; }
      if (on) current.audio.pause(); else { const p = current.audio.play(); if (p && p.catch) p.catch(() => {}); }
    },
    stop() { queue = []; stopCurrent(); clips.forEach((a) => { a.pause(); a.src = ""; }); clips.clear(); settleIdle(); }
  };
}
