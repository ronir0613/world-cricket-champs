/* ==========================================================================
   Commentary in the background. The recorded commentary is ~150 MP3s (~16 MB);
   fetched clip by clip as a match needs them, the first lines of a match wait
   on the network. Once the home screen is up, warmCommentary() quietly fetches
   every clip into its own Cache Storage (wcc-commentary) and keeps each one as
   an in-memory blob URL, so the match plays them at once. On later visits they
   come straight out of the cache.

   warmCommentary()     start (once); resolves when every clip is in
   cachedClip(file)     a blob URL for "toss-call-heads.mp3", or null if not in yet
   commentaryProgress() { done, total }

   Order: the intro and toss lines first (they play first), then the ball calls,
   the moments, and the long conversations last. A clip is stored under its URL
   plus ?d=<duration>, so a re-recorded clip replaces the old copy; entries no
   longer in the catalogue are dropped. Skipped when the browser asks to save
   data, or there is no Cache Storage (then the match fetches clips as before).
   ========================================================================== */
const BASE = new URL("../assets/commentary/", import.meta.url).href;
const STORE = "wcc-commentary";
const ORDER = ["intro", "toss", "ball", "event", "decision", "followup", "break", "pace", "player", "matchOver", "lengthy", "rare"];
const PARALLEL = 3;

const urls = new Map();          /* file -> blob URL */
let warming = null;
const progress = { done: 0, total: 0 };

export function cachedClip(file) { return urls.get(file) || null; }
export function commentaryProgress() { return { ...progress }; }

export function warmCommentary() {
  if (warming) return warming;
  const conn = typeof navigator !== "undefined" && navigator.connection;
  if (typeof caches === "undefined" || typeof fetch !== "function" || (conn && conn.saveData)) return (warming = Promise.resolve(false));
  warming = (async () => {
    const catalog = await fetch(BASE + "catalog.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null));
    if (!catalog) return false;
    const rank = (c) => { const i = ORDER.indexOf(c.category); return i < 0 ? ORDER.length : i; };
    const clips = [...catalog.clips].sort((a, b) => rank(a) - rank(b));
    const key = (c) => `${BASE}${c.file}?d=${c.duration}`;
    const cache = await caches.open(STORE);
    /* drop what the catalogue no longer lists (re-recorded or removed clips) */
    const wanted = new Set(clips.map(key));
    for (const req of await cache.keys()) if (!wanted.has(req.url)) cache.delete(req);
    progress.total = clips.length;
    let next = 0;
    async function worker() {
      while (next < clips.length) {
        const c = clips[next++];
        try {
          let res = await cache.match(key(c));
          if (!res) {
            const net = await fetch(BASE + c.file);
            if (!net.ok) throw new Error(String(net.status));
            await cache.put(key(c), net.clone());
            res = net;
          }
          if (!urls.has(c.file)) urls.set(c.file, URL.createObjectURL(await res.blob()));
        } catch { /* left to load the old way when the match needs it */ }
        progress.done++;
      }
    }
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    return true;
  })().catch(() => false);
  return warming;
}
