/* ==========================================================================
   Story Mode: the pages (create, hub, phone, training, results) and the beat
   runner that plays 3D scenes (game/story/story-stage.js), hero-only
   matches (window.startStoryMatch → game/practice-match.js) and phone beats.

   Uses helpers from index.html's script: showPage, showToast, home,
   careerModesPage, storyModeButton. Exposes window.StoryMode.
   ========================================================================== */
import { createStory, heroLine, textOf } from "./game/story/story-state.js?v=2";
import { BEATS, CAST, CASUAL, CHAPTER, RELATIONSHIPS, VENUES, LOCATIONS, locationOf } from "./game/story/story-data.js?v=2";
import { storyTeam, teamKit, HERO_NAME } from "./game/story/teams.js?v=1";
import { BRANDS, STORY_BOARDS } from "./game/story/brands.js?v=1";
import { storyMusic } from "./game/story/music.js?v=3";
import { scorecard } from "./game/match-sim.js?v=1";

const story = createStory();
const $ = (sel, root = document) => root.querySelector(sel);
const S = (name) => document.querySelector(`[data-story="${name}"]`);
const page = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmt = (n) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : n.toLocaleString("en-GB"));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
const SKILL_NOTES = { Batting: "Timing, footwork and shot range", Bowling: "Line, length and variation", Fielding: "Catching and throwing", Keeping: "Glovework and stumpings", Fitness: "Stamina and running" };
const KIND_ACTION = { scene: "Play scene", match: "Play match", phone: "Open phone", training: "Go to training", end: "See chapter summary" };
const TRAIT_LABEL = { calm: "Calm", balanced: "Balanced", fiery: "Fiery" };

function overall(skills) {
  const v = Object.values(skills).sort((a, b) => b - a);
  return Math.round((v[0] * 2 + v[1] + v[2]) / 4);
}
function skillsHtml(skills) {
  return Object.entries(skills).map(([k, v]) => `<div class="player-skill"><dt>${k}</dt><dd><span class="player-skill-bar"><span style="width:${v}%"></span></span><b>${v}</b></dd></div>`).join("");
}
const roleLine = (h) => `${h.role} · ${h.hand}${h.bowling && h.bowling !== "Doesn't bowl" ? ` · ${h.bowling}` : ""}`;

/* ---------- create ---------- */
const DEFAULT_BOWLING = { Batter: "Doesn't bowl", Wicketkeeper: "Doesn't bowl", Bowler: "Right-arm fast", "All-rounder": "Right-arm medium" };
const BASE = {
  "Batter": { Batting: 66, Bowling: 30, Fielding: 60, Fitness: 64 }, "Bowler": { Batting: 34, Bowling: 66, Fielding: 58, Fitness: 66 },
  "All-rounder": { Batting: 58, Bowling: 58, Fielding: 60, Fitness: 62 }, "Wicketkeeper": { Batting: 62, Bowling: 20, Keeping: 68, Fitness: 62 }
};
const form = page("storyCreateForm");
function createValues() {
  const data = new FormData(form);
  return { role: data.get("storyRole"), hand: data.get("storyHand"), bowling: $("#storyBowling").value, number: Number($("#storyNumber").value) };
}
function updateCreate() {
  const v = createValues();
  S("createRole").textContent = roleLine(v);
  S("createNumber").textContent = Number.isInteger(v.number) && v.number >= 1 && v.number <= 99 ? String(v.number) : "";
  S("createSkills").innerHTML = skillsHtml(BASE[v.role]);
  S("createOvr").textContent = String(overall(BASE[v.role]));
}
form.addEventListener("change", (e) => {
  if (e.target.name === "storyRole") $("#storyBowling").value = DEFAULT_BOWLING[e.target.value];
  updateCreate();
});
form.addEventListener("input", () => { $("#storyNumberError").hidden = true; updateCreate(); });
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = createValues();
  if (!(Number.isInteger(v.number) && v.number >= 1 && v.number <= 99)) { $("#storyNumberError").hidden = false; $("#storyNumber").focus(); return; }
  story.start(v);
  runBeat();
});
function openCreate() {
  $("#storyBowling").value = DEFAULT_BOWLING[createValues().role];
  updateCreate();
  showPage(page("storyCreatePage"), "Jake Marlow | Story Mode");
  form.querySelector("input[name=storyRole]:checked").focus();
}

/* ---------- hub ---------- */
function describe(beat) {
  if (!beat) return "";
  if (beat.kind === "match") return `${beat.subtitle} · ${beat.overs} overs · ${(VENUES[beat.venue] || {}).name || ""}`;
  if (beat.kind === "scene") return `Scene · ${(VENUES[beat.venue] || {}).name || ""}`;
  if (beat.kind === "phone") return "New messages on your phone";
  if (beat.kind === "training") return beat.text || "Spend your training points";
  return "Chapter 1 complete";
}
function renderHub() {
  const st = story.state, beat = story.beat;
  if (!st || !beat) return;
  const h = st.hero;
  S("hubOvr").textContent = String(overall(h.skills));
  S("hubNumber").textContent = String(h.number || "");
  S("hubRole").textContent = roleLine(h);
  S("hubSkills").innerHTML = skillsHtml(h.skills);
  const club = beat.step >= 1 ? "Lancashire" : "Accrington";
  S("hubClub").textContent = `${club} · England`;
  S("hubEyebrow").textContent = `Story Mode · Chapter ${CHAPTER.id}`;
  /* the one thing to do next */
  S("nextKicker").textContent = beat.kind === "end" ? "Chapter complete" : `Up next · ${CHAPTER.steps[beat.step]}`;
  S("nextTitle").textContent = beat.kind === "end" ? endingTitle(st) : beat.title;
  S("nextMeta").textContent = beat.kind === "end" ? endingLine(st) : describe(beat);
  const goals = beat.kind === "match" ? story.objectives(beat) : [];
  S("nextGoals").hidden = !goals.length;
  S("nextGoals").innerHTML = goals.map((o) => `<li class="${o.required ? "" : "is-bonus"}">${esc(o.text)}${o.required ? "" : " <small>Bonus</small>"}</li>`).join("");
  S("go").innerHTML = `${beat.kind === "end" ? "Chapter 2 coming soon" : KIND_ACTION[beat.kind]} <span aria-hidden="true">→</span>`;
  S("go").disabled = beat.kind === "end";
  /* the road */
  S("road").innerHTML = CHAPTER.steps.map((name, i) => `<li class="${i < beat.step || beat.kind === "end" ? "is-done" : i === beat.step ? "is-current" : ""}"><span>${i + 1}</span>${esc(name)}</li>`).join("");
  /* followers, personality, relationships */
  S("followers").textContent = fmt(st.followers);
  const t = story.trait;
  S("trait").textContent = TRAIT_LABEL[t];
  const p = st.personality, total = Math.max(1, p.calm + p.balanced + p.fiery);
  S("traitBar").innerHTML = ["calm", "balanced", "fiery"].map((k) => `<span class="is-${k}" style="flex-grow:${p[k] || 0.0001}" title="${TRAIT_LABEL[k]} ${p[k]}"></span>`).join("");
  S("traitBar").setAttribute("aria-label", `Personality: calm ${Math.round((p.calm / total) * 100)}%, balanced ${Math.round((p.balanced / total) * 100)}%, fiery ${Math.round((p.fiery / total) * 100)}%`);
  S("rel").innerHTML = RELATIONSHIPS.map((r) => {
    const v = st.rel[r.id] ?? 0;
    return `<div class="story-rel-row"><dt>${esc(r.label)}</dt><dd><span class="story-rel-bar" role="img" aria-label="${esc(r.label)}: ${v} out of 100"><span class="${v < 0 ? "is-neg" : ""}" style="width:${Math.abs(v) / 2}%;${v < 0 ? "right:50%" : "left:50%"}"></span></span><b>${v > 0 ? "+" : ""}${v}</b></dd></div>`;
  }).join("");
  const unread = unreadCount();
  S("phoneBadge").hidden = !unread;
  S("phoneBadge").textContent = `${unread} new`;
  S("trainCopy").textContent = st.trainingPoints ? `${st.trainingPoints} points to spend.` : "Build your skills.";
}
function endingTitle(st) { return { lions: "England Lions call", knocking: "Knocking on the door", tough: "A hard lesson" }[st.ending] || "End of Chapter 1"; }
function endingLine(st) {
  const played = Object.values(st.results);
  const runs = played.reduce((s, r) => s + r.line.runs, 0), wkts = played.reduce((s, r) => s + r.line.wkts, 0);
  return `${played.length} matches · ${runs} runs · ${wkts} wickets · ${fmt(st.followers)} followers`;
}
function openHub(focus = true) {
  if (!story.state) { openCreate(); return; }
  renderHub();
  renderCredits();
  showPage(page("storyHubPage"), "Jake Marlow | Story Mode");
  if (focus) S("go").disabled ? $("[data-story-open=phone]").focus() : S("go").focus();
}

/* ---------- phone ---------- */
let phoneTab = "messages";
function phoneItems(app) {
  const st = story.state;
  if (!st) return [];
  if (app === "feed") return st.feed.map((it, i) => ({ ...it, key: `feed:${it.beat}:${st.feed.length - i}` }));
  return st.inbox.filter((it) => it.app === app).map((it, i, all) => ({ ...it, key: `${app}:${it.beat}:${all.length - i}` }));
}
function unreadCount() {
  const st = story.state;
  if (!st) return 0;
  const read = new Set(st.read || []);
  return ["messages", "mail", "feed"].flatMap(phoneItems).filter((it) => !read.has(it.key)).length;
}
function who(id) { if (id === "fan") return "A fan"; if (id === "jake") return "You"; return (CAST[id] && CAST[id].name) || id; }
function renderPhone() {
  const st = story.state;
  document.querySelectorAll("[data-phone-tab]").forEach((b) => {
    const on = b.dataset.phoneTab === phoneTab;
    b.setAttribute("aria-selected", String(on));
    b.tabIndex = on ? 0 : -1;
  });
  const items = phoneItems(phoneTab);
  const read = new Set(st.read || []);
  S("phoneList").innerHTML = items.length ? items.map((it) => `
    <li class="story-msg${read.has(it.key) ? "" : " is-new"}">
      <p class="story-msg-from">${esc(it.app === "mail" ? it.from : who(it.from))}${it.likes ? `<span>${fmt(it.likes)} likes</span>` : ""}</p>
      ${it.subject ? `<p class="story-msg-subject">${esc(it.subject)}</p>` : ""}
      <p class="story-msg-text">${esc(it.text)}</p>
    </li>`).join("") : `<li class="story-msg-empty">Nothing here yet.</li>`;
  /* opening a tab reads it */
  story.markRead(items.map((i) => i.key));
  const beat = story.beat;
  S("phoneDone").hidden = !(beat && beat.kind === "phone");
}
/* the feed is the story world's social app */
$('[data-phone-tab="feed"]').textContent = BRANDS.social;
document.querySelectorAll("[data-phone-tab]").forEach((b) => b.addEventListener("click", () => { phoneTab = b.dataset.phoneTab; renderPhone(); }));
$(".story-phone-tabs").addEventListener("keydown", (e) => {
  const tabs = [...document.querySelectorAll("[data-phone-tab]")];
  const i = tabs.findIndex((t) => t.dataset.phoneTab === phoneTab);
  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  phoneTab = tabs[(i + d + tabs.length) % tabs.length].dataset.phoneTab;
  renderPhone();
  $(`[data-phone-tab="${phoneTab}"]`).focus();
});
function openPhone(tab) {
  const beat = story.beat;
  if (beat && beat.kind === "phone") story.deliverPhone(beat);
  if (tab) phoneTab = tab;
  else if (beat && beat.kind === "phone") phoneTab = beat.items[0].app;
  renderPhone();
  showPage(page("storyPhonePage"), "Phone | Story Mode");
  $(`[data-phone-tab="${phoneTab}"]`).focus();
}
S("phoneDone").addEventListener("click", () => { story.advance(); runBeat(); });

/* ---------- training ---------- */
function renderTraining() {
  const st = story.state, beat = story.beat;
  S("trainNote").textContent = beat && beat.kind === "training" ? beat.text : "Points come from matches. Each one adds 2 to a skill.";
  S("points").textContent = String(st.trainingPoints);
  S("trainList").innerHTML = Object.entries(st.hero.skills).map(([k, v]) => `
    <li class="training-row story-skill">
      <span><b>${k}</b><small>${SKILL_NOTES[k] || ""}</small></span>
      <span class="player-skill-bar"><span style="width:${v}%"></span></span>
      <b class="story-skill-value">${v}</b>
      <button class="btn-back" type="button" data-skill="${k}" ${st.trainingPoints && v < 95 ? "" : "disabled"} aria-label="Train ${k}, plus 2">+2</button>
    </li>`).join("");
  S("trainDone").hidden = !(beat && beat.kind === "training");
}
S("trainList").addEventListener("click", (e) => {
  const b = e.target.closest("[data-skill]");
  if (!b) return;
  if (story.spendPoint(b.dataset.skill)) { renderTraining(); const again = $(`[data-skill="${b.dataset.skill}"]`); if (again && !again.disabled) again.focus(); else S("trainDone").hidden || S("trainDone").focus(); }
});
function openTraining() {
  story.arrive();
  renderTraining();
  showPage(page("storyTrainingPage"), "Training | Story Mode");
  const first = $("#storyTrainingPage [data-skill]:not([disabled])") || $("#storyTrainingPage [data-story-back]");
  first.focus();
}
S("trainDone").addEventListener("click", () => { story.advance(); runBeat(); });

/* ---------- results ---------- */
function openResults() {
  const st = story.state;
  const done = BEATS.filter((b) => b.kind === "match" && st.results[b.id]);
  S("results").innerHTML = done.length ? done.map((b) => {
    const r = st.results[b.id];
    return `<li class="hub-tile story-result">
      <span class="hub-tile-kicker">${esc(b.subtitle)}</span>
      <h2>${esc(b.title)} · ${r.line.won ? "Won" : r.line.tied ? "Tied" : "Lost"}</h2>
      <p class="hub-tile-meta">${esc(r.summary)} · +${fmt(r.followersGained)} followers</p>
      <ul class="story-goals">${r.objectives.map((o) => `<li class="${o.done ? "is-done" : "is-missed"}${o.required ? "" : " is-bonus"}">${esc(o.text)}<span class="sr-only">${o.done ? " (done)" : " (missed)"}</span></li>`).join("")}</ul>
    </li>`;
  }).join("") : `<li class="story-msg-empty">No matches played yet.</li>`;
  showPage(page("storyResultsPage"), "Results | Story Mode");
  $("#storyResultsPage [data-story-back]").focus();
}

/* ---------- the beat runner ---------- */
let busy = false;
async function runBeat() {
  const beat = story.beat;
  if (!beat || busy) return;
  if (beat.kind === "scene") { await playScene(beat); return; }
  if (beat.kind === "match") { playMatch(beat); return; }
  if (beat.kind === "phone") { openPhone(); return; }
  if (beat.kind === "training") { openTraining(); return; }
  openHub();
}

/* the ground for a scene or match: the real one once built, else its stand-in */
let groundsList = null;
async function groundFor(venueKey) {
  const v = VENUES[venueKey];
  if (!v) return "";
  if (!groundsList) {
    try { groundsList = (await import("./game/grounds.js?v=25")).GROUNDS; } catch (_) { groundsList = {}; }
  }
  return groundsList[v.ground] ? v.ground : v.standIn;
}

let rigKitFn = null;
async function kitFor(id, beat) {
  if (!rigKitFn) {
    const m = await import("./game/squad-nets.js?v=15");
    rigKitFn = m.rigKit;
    /* the cast who also play look themselves in matches too */
    for (const c of Object.values(CAST)) m.registerLook(c.name, c.look);
  }
  const c = CAST[id];
  let outfit = c.outfit;
  if (id === "jake" && beat.jakeIn) outfit =beat.jakeIn === "casual" ? CASUAL.jakeCasual : beat.jakeIn;
  if (id === "ryan" && beat.ryanIn) outfit = beat.ryanIn;
  const isTeam = typeof outfit === "string";
  const kit = isTeam ? teamKit(outfit) : outfit;
  const k = rigKitFn(kit, c.skin);
  return isTeam ? k : { ...k, sleeve: kit.shirt };
}

async function playScene(beat) {
  busy = true;
  if (typeof showLoading === "function") showLoading("Story Mode");
  const host = document.createElement("div");
  host.className = "story-screen";
  /* shown until the scene's own screen covers it */
  host.innerHTML = `<p class="story-screen-wait" role="status">Setting the scene</p>`;
  document.body.appendChild(host);
  document.documentElement.classList.add("game-on");
  window.dispatchEvent(new Event("wcc:game-start"));
  let stage = null;
  const mood = typeof beat.mood === "function" ? beat.mood(story.state) : beat.mood;
  if (mood) storyMusic.play(mood);
  try {
    if (beat.mode === "novel") stage = await novelFor(beat, host);
    else stage = await stageFor(beat, host);
    await stage.play(story.lines(beat), {
      resolve: (t) => textOf(t, story.state),
      onChoice: (option) => story.choose(option)
    });
  } catch (error) {
    console.error(error);
    if (typeof showToast === "function") showToast("The scene couldn't play on this device. The story carries on.");
  } finally {
    if (stage) stage.destroy();
    host.remove();
    document.documentElement.classList.remove("game-on");
    window.dispatchEvent(new Event("wcc:game-end"));
    busy = false;
  }
  story.advance();
  /* scenes run straight on into the next scene; anything else goes via the hub */
  if (story.beat && story.beat.kind === "scene") runBeat();
  else openHub();
}

/* the big moments: the live 3D stage */
async function stageFor(beat, host) {
    const { createStage } = await import("./game/story/story-stage.js?v=2");
    const people = await Promise.all(beat.cast.map(async (id) => ({
      id, name: CAST[id].name, short: CAST[id].short, look: CAST[id].look, kit: await kitFor(id, beat),
      role: "bowler"
    })));
    const venue = await groundFor(beat.venue);
    return createStage(host, { venue, hour: beat.hour, spot: beat.spot, people, boards: STORY_BOARDS[venue] || null, reduceMotion: reduceMotion() });
}

/* every other scene: the visual novel, with rig portraits over stills of the world */
async function novelFor(beat, host) {
  const [{ createNovel }, { renderPlayerPhoto }, { sceneStill }, { backdropView }] = await Promise.all([
    import("./game/story/story-novel.js?v=1"), import("./game/player-photos.js?v=2"),
    import("./game/venue-preview.js?v=23"), import("./game/story/spots.js?v=1")
  ]);
  const kits = Object.fromEntries(await Promise.all(beat.cast.map(async (id) => [id, await kitFor(id, beat)])));
  const backdrop = async (at) => {
    const loc = LOCATIONS[at];
    if (!loc) throw new Error("no location " + at);
    if (loc.room) {
      const { roomStill } = await import("./game/story/rooms.js?v=1");
      return roomStill(loc.room, { hour: loc.hour ?? beat.hour });
    }
    const venue = await groundFor(loc.venue);
    return sceneStill(venue, { ...backdropView(loc.spot), hour: loc.hour ?? beat.hour, title: "LANCASHIRE CRICKET", boards: STORY_BOARDS[venue] || null });
  };
  return createNovel(host, {
    cast: beat.cast.map((id) => ({ id, name: CAST[id].name, short: CAST[id].short })),
    portrait: (id, mouth) => renderPlayerPhoto({
      role: "bowler", clip: "portrait_idle", shot: "portrait", size: [640, 640], backdrop: "none", as: "dataURL",
      rig: kits[id], skin: CAST[id].skin, look: { cap: false, ...CAST[id].look }, mouth: mouth ? 0.85 : 0
    }),
    backdrop, place: (at) => (LOCATIONS[at] && LOCATIONS[at].label) || "",
    start: locationOf(beat), reduceMotion: reduceMotion(),
    onMood: (m) => storyMusic.play(m)
  });
}

async function playMatch(beat) {
  const st = story.state;
  await kitFor("jake", beat);      /* registers the cast's faces */
  const heroCode = beat.heroTeam === "home" ? beat.home : beat.away;
  const otherCode = beat.heroTeam === "home" ? beat.away : beat.home;
  const mine = storyTeam(heroCode, st.hero), theirs = storyTeam(otherCode);
  const homeFirst = beat.battingFirst(st) === "home";
  const heroFirst = homeFirst === (beat.heroTeam === "home");
  const objectives = story.objectives(beat);
  let card = null;
  storyMusic.stop();
  window.startStoryMatch({
    teams: [mine, theirs], overs: beat.overs, startHour: beat.startHour, level: beat.level,
    label: `${beat.broadcast || "Story Mode"} · ${beat.title}`, venue: await groundFor(beat.venue),
    boards: STORY_BOARDS[await groundFor(beat.venue)] || null,
    story: {
      hero: HERO_NAME, first: heroFirst ? 0 : 1, bowls: st.hero.bowling !== "Doesn't bowl",
      objectives, line: (match) => heroLine(scorecard(match), 0)
    },
    onComplete(match) { card = scorecard(match); story.recordMatch(card, 0); },
    onExit() {
      if (card) { story.advance(); if (story.beat && story.beat.kind === "scene") { runBeat(); return; } }
      openHub();
    }
  });
}

/* ---------- navigation ---------- */
S("go").addEventListener("click", runBeat);
document.querySelectorAll("[data-story-open]").forEach((b) => b.addEventListener("click", () => {
  const what = b.dataset.storyOpen;
  if (what === "phone") openPhone(phoneTab);
  if (what === "training") openTraining();
  if (what === "results") openResults();
}));
document.querySelectorAll("[data-story-back]").forEach((b) => b.addEventListener("click", () => {
  if (b.dataset.storyBack === "hub") { openHub(false); const from = $(`[data-story-open="${b.closest("section").id === "storyPhonePage" ? "phone" : b.closest("section").id === "storyTrainingPage" ? "training" : "results"}"]`); if (from) from.focus(); return; }
  showPage(careerModesPage, "Career | World Cricket Champs");
  storyModeButton.focus();
}));
S("restart").addEventListener("click", () => {
  if (!confirm("Restart the story from the cup final? Your Story Mode progress will be lost.")) return;
  story.reset();
  openCreate();
});

/* the debug jump: ?storybeat=<beat id> */
const jump = new URLSearchParams(location.search).get("storybeat");
if (jump && story.state) story.jump(jump);

window.StoryMode = {
  open() { if (story.state) openHub(); else openCreate(); },
  summary() {
    const st = story.state, beat = story.beat;
    if (!st || !beat) return null;
    return { title: beat.kind === "end" ? endingTitle(st) : beat.title, step: CHAPTER.steps[beat.step], followers: fmt(st.followers), unread: unreadCount(), ovr: overall(st.hero.skills), role: st.hero.role };
  },
  get story() { return story; }
};
window.dispatchEvent(new Event("wcc:story-ready"));

/* ---------- music: the story's own on its pages and in scenes; the menu music
   steps aside while you're in Story Mode, and matches have their crowd ---------- */
let holding = false;
function syncMusic() {
  if (document.querySelector(".story-screen")) return;              /* scenes choose their own */
  const onStory = !!document.querySelector(".story-page:not([hidden])");
  const inMatch = document.documentElement.classList.contains("game-on");
  if (onStory || (inMatch && holding)) {
    if (!holding) { holding = true; window.dispatchEvent(new Event("wcc:music-hold")); }
    if (onStory && !inMatch) storyMusic.play("home");
    return;
  }
  if (holding) { holding = false; storyMusic.stop(); window.dispatchEvent(new Event("wcc:music-release")); }
}
const pageWatch = new MutationObserver(() => window.requestAnimationFrame(syncMusic));
document.querySelectorAll(".story-page").forEach((el) => pageWatch.observe(el, { attributes: true, attributeFilter: ["hidden"] }));
window.addEventListener("wcc:game-end", () => window.setTimeout(syncMusic, 50));

async function renderCredits() {
  const list = await storyMusic.credits();
  const box = S("credits");
  box.hidden = !list.length;
  S("creditList").innerHTML = list.map((t) => `<li><b>${esc(t.title)}</b> by ${esc(t.artist)}, ${esc(t.licence)}. <a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a></li>`).join("");
}
