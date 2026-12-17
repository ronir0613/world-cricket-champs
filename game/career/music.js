/* ==========================================================================
   Career Mode music player (the phone's Music app).

   Plays the game's own soundtrack: the original songs in music/ and the
   Creative Commons tracks in assets/story-music (credits from its
   tracks.json). Nothing is streamed. While this player is playing, the menu
   music is held (the wcc:music-hold event index.html listens for) and it is
   released when the player stops or Career Mode closes.

   Preferences (playlist, track, volume) live in the career save.
   ========================================================================== */
const GAME = (file, title) => ({ id: file, src: `music/${file}.mp3`, title, artist: "World Cricket Champs", album: "Original soundtrack" });
const SOUNDTRACK = [
  GAME("after-the-noise", "After the Noise"), GAME("runaway-lights", "Runaway Lights"), GAME("the-other-side", "The Other Side"),
  GAME("when-i-reach-you-reach-back", "When I Reach, You Reach Back"), GAME("move-at-my-own-pace", "Move at My Own Pace"), GAME("not-going-home-yet", "Not Going Home Yet")
];
/* moods: which tracks each playlist uses (by id); story tracks are added once their list loads */
export const PLAYLISTS = [
  { id: "home", label: "Home", tracks: ["after-the-noise", "not-going-home-yet", "the-other-side", "home-was-you", "clear-skies"] },
  { id: "training", label: "Training", tracks: ["runaway-lights", "move-at-my-own-pace", "sentinel", "chronicle"] },
  { id: "matchday", label: "Matchday", tracks: ["runaway-lights", "when-i-reach-you-reach-back", "sentinel", "chronicle"] },
  { id: "travel", label: "Travel", tracks: ["the-other-side", "move-at-my-own-pace", "amberlight", "clear-skies"] },
  { id: "chill", label: "Chill", tracks: ["simplicity", "tears-of-a-distant-sun", "sanctum", "home-was-you", "not-going-home-yet"] }
];

let library = Object.fromEntries(SOUNDTRACK.map((t) => [t.id, t]));
let loaded = null;
function loadLibrary() {
  if (!loaded) {
    loaded = fetch("assets/story-music/tracks.json?v=3").then((r) => (r.ok ? r.json() : null)).then((j) => {
      for (const [id, t] of Object.entries((j && j.tracks) || {})) {
        library[id.replace(/^tears$/, "tears-of-a-distant-sun")] = { id, src: `assets/story-music/${t.file}`, title: t.title, artist: t.artist, album: t.licence ? `${t.licence}` : "", licence: t.licence, url: t.url, gain: t.gain };
      }
      /* the story manifest keys some tracks by short ids: map them by file name too */
      for (const t of Object.values(library)) if (t.src && t.src.includes("story-music")) library[t.src.split("/").pop().replace(/\.mp3$/, "")] = t;
    }).catch(() => null);
  }
  return loaded;
}

export function createMusicPlayer({ getPrefs, setPrefs, onChange = () => {} }) {
  const audio = new Audio();
  audio.preload = "none";
  let playing = false, held = false;
  const tracksOf = (pl) => (PLAYLISTS.find((p) => p.id === pl) || PLAYLISTS[0]).tracks.map((id) => library[id]).filter(Boolean);
  const state = () => {
    const prefs = getPrefs();
    const list = tracksOf(prefs.playlist);
    const track = list[prefs.track % Math.max(1, list.length)] || null;
    return { ...prefs, list, track, playing, position: audio.currentTime || 0, duration: Number.isFinite(audio.duration) ? audio.duration : 0 };
  };
  function hold(on) {
    if (on === held) return;
    held = on;
    window.dispatchEvent(new Event(on ? "wcc:music-hold" : "wcc:music-release"));
  }
  function load() {
    const s = state();
    if (!s.track) return;
    const src = new URL(s.track.src, document.baseURI).href;
    if (audio.src !== src) audio.src = src;
    audio.volume = Math.max(0, Math.min(1, s.volume * (s.track.gain || 1)));
  }
  async function play() {
    await loadLibrary();
    load();
    try { await audio.play(); playing = true; hold(true); } catch (_) { playing = false; }
    onChange(state());
  }
  function pause() { audio.pause(); playing = false; onChange(state()); }
  function step(delta) {
    const s = state();
    const n = s.list.length || 1;
    setPrefs({ track: (s.track ? (s.list.indexOf(s.track) + delta + n) % n : 0) });
    if (playing) play(); else { load(); onChange(state()); }
  }
  audio.addEventListener("ended", () => step(1));
  audio.addEventListener("timeupdate", () => onChange(state()));
  return {
    state, play, pause, toggle: () => (playing ? pause() : play()), next: () => step(1), prev: () => step(-1),
    setVolume(v) { setPrefs({ volume: v }); load(); onChange(state()); },
    setPlaylist(id) { setPrefs({ playlist: id, track: 0 }); if (playing) play(); else onChange(state()); },
    ready: loadLibrary,
    /* leaving Career Mode: stop and give the menu music back */
    stop() { audio.pause(); playing = false; hold(false); onChange(state()); }
  };
}
