/* ==========================================================================
   Story Mode music: one looping track per mood, crossfaded.
     storyMusic.play("warm")   fade to the warm track (no-op if already on it)
     storyMusic.stop()         fade out (matches have their own crowd)
     await storyMusic.credits() the tracks in use, for the credits block
   The tracks and their levels are in assets/story-music/tracks.json:
     { "tracks": { id: { file, title, artist, licence, url, gain } },
       "moods": { mood: trackId } }
   A mood with no track is silent. The game's own music switch and volume
   (index.html, the wcc:music-settings event) apply here too.
   ========================================================================== */
const BASE = "./assets/story-music/";
const FADE = 1200;
const ENABLED_KEY = "world-cricket-champs-music-enabled";
const VOLUME_KEY = "world-cricket-champs-music-volume";

let manifest = null;
function loadManifest() {
  if (!manifest) {
    manifest = fetch(BASE + "tracks.json?v=3").then((r) => (r.ok ? r.json() : { tracks: {}, moods: {} }))
      .catch(() => ({ tracks: {}, moods: {} }));
  }
  return manifest;
}

function storedSettings() {
  if (typeof window.wccMusicSettings === "function") return window.wccMusicSettings();
  let enabled = true, volume = 0.4;
  try {
    const e = localStorage.getItem(ENABLED_KEY);
    if (e !== null) enabled = e === "true";
    const v = Number(localStorage.getItem(VOLUME_KEY));
    if (localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v)) volume = Math.max(0, Math.min(1, v));
  } catch (_) { /* storage blocked */ }
  return { enabled, volume };
}

const settings = storedSettings();
let current = null;        /* { id, audio, gain } */
let wanted = null;         /* the mood asked for last, kept while music is off */
let ask = 0;               /* each play/stop call; a late load for an older call is dropped */
const fading = new Map();  /* audio element -> interval */

function level(gain) { return Math.max(0, Math.min(1, settings.volume * gain)); }

function fadeTo(audio, target, ms, done) {
  clearInterval(fading.get(audio));
  const from = audio.volume, began = performance.now();
  const timer = setInterval(() => {
    const k = Math.min(1, (performance.now() - began) / ms);
    audio.volume = from + (target - from) * k;
    if (k >= 1) { clearInterval(timer); fading.delete(audio); if (done) done(); }
  }, 40);
  fading.set(audio, timer);
}

function release(entry, ms = FADE) {
  if (!entry) return;
  fadeTo(entry.audio, 0, ms, () => { entry.audio.pause(); entry.audio.removeAttribute("src"); entry.audio.load(); });
}

async function play(mood) {
  wanted = mood;
  const mine = ++ask;
  if (!settings.enabled) return;
  const m = await loadManifest();
  if (mine !== ask) return;
  const id = m.moods && m.moods[mood];
  const track = id && m.tracks[id];
  if (!track) { stop(); return; }
  if (current && current.id === id) { fadeTo(current.audio, level(current.gain), 300); return; }
  const gain = Number(track.gain) || 1;
  const audio = await start(BASE + track.file);
  if (!audio) return;   /* blocked until the player interacts: the next mood change tries again */
  if (mine !== ask) { audio.pause(); return; }
  release(current);
  current = { id, audio, gain, src: BASE + track.file };
  fadeTo(audio, level(gain), FADE);
  watchLoop(current);
}

async function start(src) {
  const audio = new Audio(src);
  audio.preload = "auto";
  audio.volume = 0;
  try { await audio.play(); return audio; } catch (_) { return null; }
}

/* a loop that doesn't jump: these tracks end big and start quiet, so a fresh
   copy fades in from the top while the old one finishes */
function watchLoop(entry) {
  const audio = entry.audio;
  let handing = false;
  audio.addEventListener("timeupdate", async function near() {
    if (handing || current !== entry || !Number.isFinite(audio.duration)) return;
    if (audio.duration - audio.currentTime > 3) return;
    handing = true;
    audio.removeEventListener("timeupdate", near);
    const next = await start(entry.src);
    if (!next || current !== entry) return;
    const fresh = { ...entry, audio: next };
    release(entry, 2500);
    current = fresh;
    fadeTo(next, level(entry.gain), 2500);
    watchLoop(fresh);
  });
}

function stop(ms = FADE) {
  ask++;
  wanted = null;
  release(current, ms);
  current = null;
}

window.addEventListener("wcc:music-settings", (e) => {
  const d = e.detail || {};
  const was = settings.enabled;
  if (typeof d.volume === "number") settings.volume = d.volume;
  if (typeof d.enabled === "boolean") settings.enabled = d.enabled;
  if (!settings.enabled) { const keep = wanted; stop(300); wanted = keep; return; }
  if (!was && wanted) { play(wanted); return; }
  if (current) fadeTo(current.audio, level(current.gain), 200);
});

async function credits() {
  const m = await loadManifest();
  const used = new Set(Object.values(m.moods || {}));
  return [...used].map((id) => m.tracks[id]).filter(Boolean);
}

export const storyMusic = { play, stop, credits, get mood() { return wanted; } };
