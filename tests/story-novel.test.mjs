/* Story Mode part 2: novel or cinematic scenes, locations, invented brands
   and the music manifest. Run:  node --test tests/ */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BEATS, BEAT_BY_ID, CAST, LOCATIONS, MOODS, locationOf } from "../game/story/story-data.js";
import { BRANDS, BRAND_NAMES, STORY_BOARDS } from "../game/story/brands.js";
import { SPOTS } from "../game/story/spots.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const scenes = BEATS.filter((b) => b.kind === "scene");
const ROOMS = ["kitchen", "bakery", "studio", "office", "dressing"];

test("every scene is novel or cinematic, with a mood", () => {
  for (const b of scenes) {
    assert.ok(["novel", "cinematic"].includes(b.mode), `${b.id} has a mode`);
    const moods = typeof b.mood === "function" ? ["calm", "tough", "lions"].map((e) => b.mood({ ending: e })) : [b.mood];
    for (const m of moods) assert.ok(MOODS.includes(m), `${b.id} mood ${m}`);
  }
  /* only the big moments stay live 3D */
  assert.deepEqual(scenes.filter((b) => b.mode === "cinematic").map((b) => b.id), ["open", "roses-eve", "ending"]);
});

test("every novel scene starts somewhere real, and every `at` exists", () => {
  for (const b of scenes.filter((s) => s.mode === "novel")) {
    const start = locationOf(b);
    assert.ok(LOCATIONS[start], `${b.id} starts at ${start}`);
    const lines = [...b.lines, ...b.lines.filter((l) => l.choice).flatMap((l) => l.choice.options.flatMap((o) => o.reply || []))];
    for (const l of lines) if (l.at) assert.ok(LOCATIONS[l.at], `${b.id} line at ${l.at}`);
    for (const l of lines) if (l.who && l.who !== "caption") assert.ok(b.cast.includes(l.who), `${b.id}: ${l.who} is in the cast`);
    for (const id of b.cast) assert.ok(CAST[id], `${b.id}: ${id} has a cast entry`);
  }
  for (const [key, loc] of Object.entries(LOCATIONS)) {
    assert.ok(loc.label, `${key} has a place card`);
    if (loc.room) assert.ok(ROOMS.includes(loc.room), `${key} room ${loc.room}`);
    else assert.ok(SPOTS[loc.spot], `${key} spot ${loc.spot}`);
  }
});

test("the beats still run in one chain to the end", () => {
  const seen = new Set();
  let b = BEATS[0];
  const state = { flags: {}, results: {}, rel: {}, hero: { role: "Batter" } };
  while (b && !seen.has(b.id)) { seen.add(b.id); const n = typeof b.next === "function" ? b.next(state) : b.next; b = n && BEAT_BY_ID.get(n); }
  assert.equal(seen.size, BEATS.length, "every beat is reached once");
});

test("brands: every one is used, none is real", () => {
  const story = read("../game/story/story-data.js") + read("../game/story/rooms.js") + read("../game/story/brands.js");
  for (const [k, name] of Object.entries(BRANDS)) assert.ok(name.length > 2, k);
  assert.equal(new Set(BRAND_NAMES).size, BRAND_NAMES.length, "no two brands share a name");
  /* each brand turns up in the script, the rooms or the boards */
  const used = read("../game/story/story-data.js") + read("../game/story/rooms.js") + JSON.stringify(STORY_BOARDS);
  for (const key of Object.keys(BRANDS)) assert.match(used, new RegExp(`B\\.${key}|BRANDS\\.${key}|${BRANDS[key].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), `${key} is used`);
  /* real sponsors, kit makers, channels and apps must never appear in the story world */
  const REAL = ["Emirates", "Gray-Nicolls", "Kookaburra", "Gunn & Moore", "New Balance", "Adidas", "Nike", "Puma", "Asics",
    "Sky Sports", "BBC", "TNT Sports", "Instagram", "TikTok", "Twitter", "Facebook", "YouTube", "Lucozade", "Gatorade",
    "Red Bull", "Greggs", "Hovis", "Nationwide", "Vitality", "Spotify", "Stagecoach", "Arriva"];
  for (const name of REAL) assert.ok(!story.includes(name), `no real brand: ${name}`);
});

test("boards at the story grounds use the story's brands", () => {
  for (const [ground, list] of Object.entries(STORY_BOARDS)) {
    assert.ok(list.length >= 4, ground);
    for (const t of list) assert.ok(BRAND_NAMES.includes(t) || /^[A-Z ]+$/.test(t), `${ground}: ${t}`);
  }
});

const manifest = JSON.parse(read("../assets/story-music/tracks.json"));
test("music manifest: every track is credited, every pick exists", () => {
  for (const [id, t] of Object.entries(manifest.tracks)) {
    for (const k of ["file", "title", "artist", "licence", "url"]) assert.ok(t[k], `${id}.${k}`);
    assert.ok(/^CC0|^CC BY/.test(t.licence), `${id} is CC0 or CC BY`);
    assert.ok(Number(t.gain) > 0 && Number(t.gain) <= 1, `${id} gain`);
  }
  for (const [mood, id] of Object.entries(manifest.moods)) {
    assert.ok(MOODS.includes(mood), mood);
    assert.ok(manifest.tracks[id], `${mood} → ${id}`);
  }
  for (const [mood, ids] of Object.entries(manifest.candidates || {})) for (const id of ids) assert.ok(manifest.tracks[id], `${mood} candidate ${id}`);
});

test("music: every mood has a track", () => {
  for (const m of MOODS) assert.ok(manifest.moods[m], m);
});
