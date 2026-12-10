/* Node tests for the commentary catalogue, game/commentary.js and
   game/match-director.js. Run:  node --test tests/
   Uses a fake Audio element and a virtual clock, the real match rules, and a
   scripted ball-by-ball event stream (seeded, so every run is the same). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCommentary } from "../game/commentary.js";
import { createDirector, memoryStore } from "../game/match-director.js";
import { createMatch } from "../game/match-rules.js";
import { createEvents } from "../game/match-events.js";

const ASSETS = fileURLToPath(new URL("../assets/commentary/", import.meta.url));
const catalog = JSON.parse(readFileSync(ASSETS + "catalog.json", "utf8"));
const byslug = new Map(catalog.clips.map((c) => [c.slug, c]));
const LONG = new Set(["lengthy", "rare"]);

function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---- a fake audio world with a virtual clock ---- */
function audioWorld() {
  let t = 0;
  const playing = new Set();
  const plays = [];          /* { t, slug, cut, ctx } */
  let context = () => null;
  const duration = new Map(catalog.clips.map((c) => [c.file, c.duration]));
  class FakeAudio {
    constructor(url) { this.file = url.split("/").pop(); this.duration = duration.get(this.file) ?? NaN; this.currentTime = 0; this.l = {}; this.paused = true; }
    addEventListener(n, f) { (this.l[n] ||= new Set()).add(f); }
    removeEventListener(n, f) { this.l[n] && this.l[n].delete(f); }
    play() {
      if (!duration.has(this.file)) return Promise.reject(new Error("missing"));
      if (this.paused && this.currentTime === 0) { this.entry = { t, slug: this.file.replace(/\.mp3$/, ""), cut: false, ctx: context() }; plays.push(this.entry); }
      this.paused = false; playing.add(this);
      return Promise.resolve();
    }
    pause() {
      if (!this.paused && this.currentTime < this.duration - 0.05 && this.entry) { this.entry.cut = true; this.entry.cutAt = t; }
      this.paused = true; playing.delete(this);
    }
    set src(v) { /* stop() clears it */ }
  }
  return {
    createAudio: (url) => new FakeAudio(url),
    now: () => t,
    plays,
    setContext(fn) { context = fn; },
    advance(dt) {
      const end = t + dt;
      while (t < end - 1e-9) {
        const step = Math.min(0.1, end - t);
        t += step;
        for (const a of [...playing]) {
          a.currentTime += step;
          if (a.currentTime >= a.duration) { a.paused = true; playing.delete(a); a.currentTime = 0; (a.l.ended || new Set()).forEach((f) => f()); }
        }
      }
    }
  };
}
function setup({ seed = 1, matchInfo = {}, memory = memoryStore(), events = createEvents() } = {}) {
  const world = audioWorld();
  const rng = seeded(seed);
  const commentary = createCommentary({ catalog, createAudio: world.createAudio, now: world.now, rng });
  const director = createDirector({ commentary, rng, matchInfo, events, memory });
  return { world, rng, commentary, director, events, memory };
}

/* ---- the catalogue ---- */
test("catalogue: every recording, categorised, with its MP3", () => {
  assert.equal(catalog.clips.length, 155);
  assert.equal(catalog.clips.filter((c) => c.category === "toss").length, 10);
  const count = (cat) => catalog.clips.filter((c) => c.category === cat).length;
  assert.deepEqual([count("intro"), count("matchOver"), count("pace"), count("player"), count("lengthy"), count("rare")], [5, 8, 9, 10, 10, 5]);
  assert.deepEqual([count("ball"), count("followup"), count("event"), count("decision"), count("break")], [53, 22, 9, 12, 2]);
  /* the old long 0/1/2/3/4/6 lines are gone: Richard's one-liners are the calls */
  for (const g of ["0", "1", "2", "3", "4", "6"]) {
    assert.ok(!byslug.has(g), `old ${g} line still listed`);
    assert.ok(catalog.clips.filter((c) => c.variantOf === g).every((c) => c.speaker === "richard" && /richard\//.test(c.source)));
  }
  /* each follow-up belongs to the same kind of ball as the line it answers */
  for (const c of catalog.clips.filter((x) => x.followUps)) {
    for (const f of c.followUps) assert.equal(byslug.get(f).followUpOf, c.variantOf, `${c.slug} -> ${f}`);
  }
  assert.ok(!byslug.get("2-4").followUps, "'Two more added to the total' has no reply");
  assert.ok(byslug.get("6-7").nightOnly);
  /* review stories carry the cue points the match syncs to */
  for (const slug of ["batter-review-overturned", "batter-review-out", "fielding-review-overturned"]) {
    const c = byslug.get(slug);
    assert.ok(c.cues.pause > 0 && c.cues.decision > c.cues.pause && c.cues.decision < c.duration, slug);
  }
  assert.ok(byslug.get("umpire-referral-out").cues.decision < byslug.get("umpire-referral-out").duration);
  assert.ok(!catalog.clips.some((c) => c.category === "unknown"));
  for (const c of catalog.clips) {
    assert.ok(existsSync(ASSETS + c.file), c.file);
    assert.ok(c.duration > 0.5, c.slug);
    assert.ok(typeof c.priority === "number" && typeof c.interruptible === "boolean" && c.slug && c.category);
    if (LONG.has(c.category) || c.category === "intro" || c.category === "matchOver") assert.equal(c.interruptible, false, c.slug);
  }
  assert.ok(byslug.get("rare-weather").dayOnly);
  assert.equal(catalog.clips.filter((c) => c.variantOf === "4").length, 8);
  assert.equal(byslug.get("kohli-rhythm").tag, "kohli");
});

/* ---- commentary.js ---- */
test("commentary: ball calls replace ball calls; specials are never interrupted", () => {
  const { world, commentary } = setup();
  commentary.say("1");
  world.advance(1);
  commentary.say("catch");
  assert.equal(world.plays.length, 2);
  assert.ok(world.plays[0].cut);
  world.advance(7);
  assert.equal(commentary.special("smith"), true);
  world.advance(1);
  commentary.say("4");
  commentary.say("catch");
  assert.equal(commentary.special("starc"), false);
  assert.equal(commentary.current.slug, "smith");
  assert.equal(commentary.busy, true);
  world.advance(25);
  assert.equal(commentary.speaking, false);
  assert.ok(!world.plays.some((p) => p.slug === "smith" && p.cut));
});

test("commentary: wait queues behind a call, wickets cut pace lines, queue entries expire", () => {
  const { world, commentary } = setup();
  commentary.say("6");
  commentary.play("pace-high-rate", { wait: true, ttl: 10 });
  assert.equal(commentary.current.kind, "ball");
  assert.deepEqual(commentary.queued, ["pace-high-rate"]);
  world.advance(7);
  assert.equal(commentary.current.slug, "pace-high-rate");
  commentary.say("0");                       /* a dot does not cut the pace line */
  assert.equal(commentary.current.slug, "pace-high-rate");
  commentary.say("bowled");                  /* a wicket does */
  assert.equal(commentary.current.slug, "bowled");
  assert.equal(commentary.holding, true);    /* a moment: the game waits for it */
  commentary.say("4");                       /* and nothing cuts it */
  assert.equal(commentary.current.slug, "bowled");
  commentary.play("lengthy-01", { wait: true, ttl: 2 });
  world.advance(17);                         /* the moment outlasts the ttl: dropped */
  assert.equal(commentary.speaking, false);
  assert.equal(world.plays.filter((p) => p.slug === "lengthy-01").length, 0);
});

test("commentary: intro by time of day, with the plain intro as fallback", async () => {
  const { world, commentary } = setup();
  commentary.intro("night");
  assert.equal(commentary.current.slug, "match-intro-night");
  commentary.skip();
  const p = commentary.intro("dawn");
  assert.equal(commentary.current.slug, "match-intro");
  world.advance(25);
  assert.equal(await p, true);
  commentary.intro();
  assert.equal(commentary.current.slug, "match-intro");
});

test("commentary: cut(tag) stops a Kohli line so the wicket call plays", () => {
  const { world, commentary } = setup();
  commentary.play("kohli-rhythm");
  world.advance(3);
  commentary.say("catch");                    /* ordinary call: dropped */
  assert.equal(commentary.current.slug, "kohli-rhythm");
  assert.equal(commentary.cut("other"), false);
  assert.equal(commentary.cut("kohli"), true);
  commentary.say("catch");
  assert.equal(commentary.current.slug, "catch");
  commentary.play("lengthy-03-fast-bowlers");
  assert.equal(commentary.cut("kohli"), false); /* a conversation is never cut */
});

test("commentary: the Quick Match's calls still work without a catalogue", async () => {
  const world = audioWorld();
  const c = createCommentary({ createAudio: world.createAudio, now: world.now });   /* fetch of file:// fails: falls back */
  await c.ready;
  const intro = c.intro();
  await Promise.resolve(); await Promise.resolve();
  assert.equal(c.current && c.current.slug, "match-intro");
  c.skip();
  assert.equal(await intro, true);
  c.say("1");
  assert.equal(c.busy, false);
  assert.equal(c.special("virat"), true);
  assert.equal(c.busy, true);
  c.say("4");
  assert.equal(c.current.slug, "virat");
  c.pause(true); c.pause(false);
  c.stop();
  assert.equal(c.speaking, false);
});

/* ---- the director, event by event ---- */
const TEAMS = [
  { name: "India", code: "IND", players: ["Rohit Sharma", "Shubman Gill", "Virat Kohli", "Shreyas Iyer", "KL Rahul", "Hardik Pandya", "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav", "Jasprit Bumrah", "Mohammed Siraj"],
    bowl: [["Jasprit Bumrah", "pace"], ["Mohammed Siraj", "pace"], ["Kuldeep Yadav", "spin"], ["Hardik Pandya", "pace"], ["Ravindra Jadeja", "spin"]] },
  { name: "Australia", code: "AUS", players: ["Travis Head", "Mitchell Marsh", "Steve Smith", "Marnus Labuschagne", "Glenn Maxwell", "Josh Inglis", "Marcus Stoinis", "Pat Cummins", "Mitchell Starc", "Adam Zampa", "Josh Hazlewood"],
    bowl: [["Mitchell Starc", "pace"], ["Josh Hazlewood", "pace"], ["Adam Zampa", "spin"], ["Pat Cummins", "pace"], ["Glenn Maxwell", "spin"]] }
];

test("director: Kohli comes in, his line is cut when he is out, then 'Kohli goes out'", () => {
  const { world, director, events } = setup({ matchInfo: { overs: 20 } });
  const match = createMatch({ overs: 20, wickets: 10, teams: TEAMS, first: 0 });
  const inn = match.current;
  inn.legal = 30; inn.striker = 2;
  events.emit("batterIn", { match, innings: inn, batter: "Virat Kohli", chasing: false });
  assert.equal(world.plays.at(-1).slug, "kohli-in-first");
  world.advance(5);
  assert.equal(director.isBusy(), true);
  const g = director.gap();
  assert.equal(g.slug, "kohli-in-first");
  assert.ok(g.remaining > 12 && g.remaining < 14);
  events.emit("ballStart", { match, innings: inn });
  events.emit("wicket", { match, innings: inn, how: "bowled", batter: inn.batters[2], bowler: inn.bowler });
  const kohliIn = world.plays.find((p) => p.slug === "kohli-in-first");
  assert.ok(kohliIn.cut, "Kohli's line was cut");
  assert.equal(world.plays.at(-1).slug, "bowled");
  world.advance(17);
  assert.equal(world.plays.at(-1).slug, "kohli-out");
  assert.ok(!world.plays.at(-1).cut);
});

test("director: 'Kohli goes out' already said by the game is not said again later", () => {
  const { world, commentary, director, events } = setup({ matchInfo: { overs: 20 } });
  const match = createMatch({ overs: 20, wickets: 10, teams: TEAMS, first: 0 });
  const inn = match.current;
  inn.legal = 30; inn.striker = 2;
  /* the game plays it as the wicket call, then the replay and review take longer than the clip */
  assert.equal(commentary.play("kohli-out", { priority: 95 }), true);
  director.said("kohli-out");
  world.advance(30);
  inn.batters[2].out = true;
  events.emit("wicket", { match, innings: inn, how: "bowled", batter: inn.batters[2], bowler: inn.bowler });
  world.advance(40);
  assert.equal(world.plays.filter((p) => p.slug === "kohli-out").length, 1);
});

test("director: Kohli to chase, fifty and century lines after the call", () => {
  const { world, events } = setup({ matchInfo: { overs: 20 } });
  /* India batting with Kohli on strike: his lines need him at the crease */
  const match = createMatch({ overs: 20, wickets: 10, teams: [TEAMS[1], TEAMS[0]], first: 1 });
  match.current.striker = 2;
  events.emit("batterIn", { batter: { name: "Virat Kohli" }, chasing: true });
  assert.equal(world.plays.at(-1).slug, "kohli-in-chase");
  world.advance(20);
  events.emit("ballStart", { match });
  events.emit("boundary", { match, runs: 4, batter: "Virat Kohli" });
  events.emit("milestone", { match, batter: "Virat Kohli", runs: 50 });
  assert.equal(world.plays.at(-1).slug.replace(/-\d+$/, ""), "4");
  world.advance(8);
  assert.equal(world.plays.at(-1).slug, "kohli-fifty");
  world.advance(15);
  events.emit("milestone", { match, batter: "Virat Kohli", runs: 100 });
  assert.equal(world.plays.at(-1).slug, "kohli-century");
  events.emit("milestone", { match, batter: "Steve Smith", runs: 50 });
  assert.equal(world.plays.at(-1).slug, "kohli-century");
});

test("director: the right match-over clip", () => {
  const { director } = setup({ matchInfo: { overs: 20, userTeam: 0 } });
  const r = (o) => director.endClip(o);
  assert.equal(r({ result: { winner: 0, by: "runs", margin: 3, text: "India won by 3 runs" } }), "over-close");
  assert.equal(r({ result: { winner: null, by: "tie", margin: 0, text: "Match tied" } }), "over-close");
  assert.equal(r({ result: { winner: 0, by: "runs", margin: 60 } }), "over-dominant");
  assert.equal(r({ result: { winner: 1, by: "wickets", margin: 8 } }), "over-defeat");
  assert.equal(r({ result: { winner: 1, by: "runs", margin: 20 } }), "over-defeat");
  assert.equal(r({ result: { winner: 0, by: "runs", margin: 20 }, upset: true }), "over-upset");
  assert.equal(r({ result: { winner: 0, by: "runs", margin: 20 }, leadChanges: 4 }), "over-fortunes");
  assert.equal(r({ result: { winner: 0, by: "runs", margin: 20 }, knockout: true }), "over-memorable");
  assert.equal(r({ result: { winner: 0, by: "runs", margin: 20 }, sixes: 18 }), "over-entertaining");
  assert.equal(r({ result: { winner: 0, by: "wickets", margin: 5 }, sixes: 3 }), "over-team-effort");
});

/* ---- a scripted match, ball by ball ---- */
const SHOTS = ["cover drive", "pull", "flick", "cut", "straight drive", "defend", "sweep"];
function simulate({ seed, overs = 20, memory = memoryStore(), timeOfDay = "evening", first = 0, wickets = 10, script = {} }) {
  const env = setup({ seed, memory, matchInfo: { overs, timeOfDay, userTeam: 0 } });
  const { world, events, director } = env;
  const rng = seeded(seed * 7919 + 13);
  const match = createMatch({ overs, wickets, teams: TEAMS, first });
  const emit = (name, extra = {}) => events.emit(name, { match, innings: match.current, ...extra });
  world.setContext(() => {
    const inn = match.current;
    if (!inn) return { over: true };
    const at = [inn.batters[inn.striker], inn.batters[inn.nonStriker]].filter((b) => b && !b.out).map((b) => b.name);
    return { innIndex: match.innings.indexOf(inn), legal: inn.legal, need: inn.target != null ? inn.target - inn.runs : null, ballsLeft: overs * 6 - inn.legal, at, bowler: inn.bowler && inn.bowler.name, total: match.innings.reduce((s, i) => s + i.legal, 0) };
  });
  director.intro();
  world.advance(30);
  const struck = new Set();
  let innings = null;
  while (match.current) {
    const inn = match.current;
    if (inn !== innings) {
      innings = inn;
      emit("batterIn", { batter: inn.batters[0].name, chasing: inn.target != null });
      emit("batterIn", { batter: inn.batters[1].name, chasing: inn.target != null });
      world.advance(8);
    }
    const striker = inn.batters[inn.striker];
    emit("ballStart", { striker, nonStriker: inn.batters[inn.nonStriker], bowler: inn.bowler });
    if (!struck.has(striker.name)) { struck.add(striker.name); emit("firstStrike", { batter: striker.name }); }
    world.advance(3);
    const r = rng();
    const ev = { runs: 0, boundary: 0, extra: null, wicket: null };
    const strong = script.batting && script.batting(inn) ? 0.1 : 0;
    if (r < 0.04) { ev.extra = "wide"; emit("extra", { type: "wide" }); }
    else if (r < 0.055) { ev.extra = "noball"; emit("extra", { type: "noball" }); }
    else if (r < 0.105 - strong / 3) {
      const how = ["bowled", "caught", "run out", "lbw"][Math.floor(rng() * 4)];
      ev.wicket = { how, index: inn.striker };
      if (how !== "bowled" && how !== "lbw") emit("contact", { shot: SHOTS[Math.floor(rng() * SHOTS.length)] });
      emit("wicket", { how, batter: striker, bowler: inn.bowler });
    } else if (r < 0.4 - strong) { if (rng() < 0.5) emit("contact", { shot: "defend", kind: "defend" }); ev.kind = rng() < 0.5 ? "leave" : "defend"; }
    else {
      const shot = SHOTS[Math.floor(rng() * SHOTS.length)];
      emit("contact", { shot, direction: 0, predicted: 1 });
      const x = rng();
      if (x < 0.15 + strong) { ev.boundary = 4; emit("boundary", { runs: 4, batter: striker.name }); }
      else if (x < 0.22 + strong) { ev.boundary = 6; emit("boundary", { runs: 6, batter: striker.name }); }
      else {
        ev.runs = x < 0.85 ? 1 : x < 0.97 ? 2 : 3;
        if (rng() < 0.03) emit("dropped", { fielder: "x" });
        if (rng() < 0.04) emit("misfield", { fielder: "x" });
        emit("runCalled", { runs: ev.runs });
      }
    }
    world.advance(2);
    const before = striker.runs;
    const res = match.ball(ev);
    emit("ballDone", { event: ev, innings: inn });
    for (const m of [50, 100]) if (before < m && striker.runs >= m) emit("milestone", { innings: inn, batter: striker.name, runs: m });
    if (ev.wicket && !res.inningsEnd) emit("batterIn", { innings: inn, batter: inn.batters[inn.next - 1].name, chasing: inn.target != null });
    world.advance(14);
    if (res.overEnd) {
      emit("overEnd", { innings: inn, over: inn.overs.length - 1 });
      if (rng() < 0.25) emit("fieldChanged", { innings: inn, legGap: rng() < 0.4 });
      if (rng() < 0.08) emit("bowlerSideChanged", { innings: inn });
      world.advance(20);
    }
    if (res.inningsEnd) { events.emit("inningsEnd", { match, innings: inn }); world.advance(60); }
  }
  events.emit("matchEnd", { match, result: match.result });
  world.advance(200);
  return { ...env, match, plays: world.plays };
}

function checkRules(plays, overs, label) {
  const longs = plays.filter((p) => LONG.has(byslug.get(p.slug)?.category));
  for (const p of plays) {
    const c = byslug.get(p.slug);
    if (LONG.has(c.category) && p.cut) {
      const by = plays.find((q) => q.t >= p.cutAt - 0.01 && q.t <= p.cutAt + 0.01 && q !== p);
      const m = by && byslug.get(by.slug);
      assert.ok(m && (m.category === "decision" || /^wicket/.test(m.trigger || "")), `${label}: ${p.slug} was interrupted by ${by && by.slug}`);
    } else if (LONG.has(c.category) || c.category === "intro" || c.category === "matchOver") assert.ok(!p.cut, `${label}: ${p.slug} was interrupted`);
  }
  for (const p of longs) {
    assert.ok(p.ctx.total >= 6, `${label}: ${p.slug} in the first over`);
    assert.ok(p.ctx.ballsLeft > 6, `${label}: ${p.slug} in the last over of an innings`);
    if (p.ctx.innIndex === 1 && p.ctx.need > 0) assert.ok(p.ctx.ballsLeft > 12, `${label}: ${p.slug} in the last 2 overs of a chase`);
  }
  for (let i = 1; i < longs.length; i++) assert.ok(longs[i].ctx.total - longs[i - 1].ctx.total >= 30, `${label}: long conversations ${longs[i - 1].slug} and ${longs[i].slug} too close`);
  /* nothing starts on top of a conversation */
  for (const p of longs) {
    const end = p.cut ? p.cutAt : p.t + byslug.get(p.slug).duration;
    const during = plays.filter((q) => q.t > p.t + 0.01 && q.t < end - 0.2);
    assert.deepEqual(during.map((q) => q.slug), [], `${label}: clips started during ${p.slug}`);
  }
  const lengthy = longs.filter((p) => byslug.get(p.slug).category === "lengthy");
  assert.ok(lengthy.length <= Math.max(1, Math.round((overs * 2) / 5)), `${label}: ${lengthy.length} lengthy conversations`);
  assert.equal(new Set(lengthy.map((p) => p.slug)).size, lengthy.length, `${label}: a lengthy conversation repeated`);
  /* player lines only while the player is involved */
  for (const p of plays) {
    const c = byslug.get(p.slug);
    if (c.category !== "player" || !p.ctx || p.ctx.over) continue;
    if (p.slug === "kohli-out") continue;
    if (c.trigger === "player:bowl") assert.equal(p.ctx.bowler, c.player, `${label}: ${p.slug} while ${p.ctx.bowler} bowls`);
    else assert.ok(p.ctx.at.includes(c.player), `${label}: ${p.slug} while ${c.player} is not batting (${p.ctx.at})`);
  }
  /* pace lines: never two within the rate limit */
  const pace = plays.filter((p) => byslug.get(p.slug).category === "pace" && p.slug !== "first-strike");
  for (let i = 1; i < pace.length; i++) assert.ok(pace[i].ctx.total - pace[i - 1].ctx.total >= 12, `${label}: pace lines too close`);
  return { longs, lengthy, pace };
}

test("director: simulated 20-over matches keep every rule", () => {
  const memory = memoryStore();
  let lengthyTotal = 0, rareTotal = 0, paceTotal = 0, matches = 0;
  const seen = new Set();
  for (let seed = 1; seed <= 24; seed++) {
    const { plays, director } = simulate({ seed, memory, timeOfDay: seed % 2 ? "afternoon" : "night", first: seed % 2 });
    const { lengthy, longs, pace } = checkRules(plays, 20, `match ${seed}`);
    lengthyTotal += lengthy.length; paceTotal += pace.length; matches += 1;
    const rare = longs.filter((p) => byslug.get(p.slug).category === "rare");
    assert.ok(rare.length <= 1);
    rareTotal += rare.length;
    if (seed % 2 === 0) assert.ok(!rare.some((p) => p.slug === "rare-weather"), "weather talk in a night match");
    const ends = plays.filter((p) => byslug.get(p.slug).category === "matchOver");
    assert.equal(ends.length, 1, `match ${seed}: one match-over clip`);
    assert.equal(ends[0].slug, director.history.at(-1).slug);
    const intro = plays[0];
    assert.equal(intro.slug, seed % 2 ? "match-intro-afternoon" : "match-intro-night");
    plays.forEach((p) => seen.add(p.slug));
  }
  console.log(`  24 x 20 overs: ${(lengthyTotal / matches).toFixed(1)} lengthy / match, ${rareTotal} rare, ${(paceTotal / matches).toFixed(1)} pace lines / match, ${seen.size} different clips`);
  assert.ok(lengthyTotal / matches >= 2 && lengthyTotal / matches <= 8, "lengthy conversations are rare but do happen");
  assert.ok(rareTotal >= 24 / 5 && rareTotal <= 24 / 2.5, `rare conversations: ${rareTotal} in 24 matches`);
  assert.ok(paceTotal / matches >= 1, "pace lines happen");
});

test("director: 5-over Quick Matches stay sparse", () => {
  const memory = memoryStore();
  let lengthy = 0;
  for (let seed = 101; seed <= 130; seed++) {
    const { plays } = simulate({ seed, overs: 5, memory, first: seed % 2 });
    lengthy += checkRules(plays, 5, `quick ${seed}`).lengthy.length;
  }
  console.log(`  30 x 5 overs: ${(lengthy / 30).toFixed(2)} lengthy / match`);
  assert.ok(lengthy / 30 <= 2);
});

test("director: Kohli's lines in a simulated innings follow him", () => {
  let kohliLines = 0, cuts = 0;
  for (let seed = 200; seed < 230; seed++) {
    const { plays } = simulate({ seed, first: 0, script: { batting: (inn) => inn.bat === 0 } });
    for (const p of plays) {
      const c = byslug.get(p.slug);
      if (c.tag === "kohli") { kohliLines += 1; if (p.cut) { cuts += 1; assert.match(plays[plays.indexOf(p) + 1].slug, /^(catch|bowled|runout)$/); } }
    }
    const out = plays.findIndex((p) => p.slug === "kohli-out");
    if (out > 0) assert.match(plays[out - 1].slug, /^(catch|bowled|runout|kohli-)/);
  }
  console.log(`  30 innings with Kohli: ${kohliLines} Kohli lines, ${cuts} cut by his dismissal`);
  assert.ok(kohliLines >= 30);
});

/* COMMENTARY_TIMELINE=<seed> node --test tests/commentary-director.test.mjs prints one match's choices */
if (process.env.COMMENTARY_TIMELINE) {
  test("timeline", () => {
    const r = simulate({ seed: Number(process.env.COMMENTARY_TIMELINE), first: 0, timeOfDay: "afternoon", script: { batting: (i) => i.bat === 0 } });
    for (const h of r.director.history) console.log(`  ball ${String(h.ball).padStart(3)}  ${h.category.padEnd(9)} ${h.slug.padEnd(24)} ${h.reason}`);
    console.log("  " + r.match.result.text);
  });
}

test("director: a Kohli line still queued when his side stops batting is dropped", () => {
  const { world, commentary, events } = setup({ matchInfo: { overs: 20 } });
  const match = createMatch({ overs: 20, wickets: 10, teams: TEAMS, first: 0 });
  const inn = match.current;
  inn.legal = 30; inn.striker = 2;
  events.emit("ballStart", { match, innings: inn });
  /* something long is talking, so his fifty line waits in the queue */
  commentary.play("lengthy-01");
  events.emit("milestone", { match, innings: inn, batter: "Virat Kohli", runs: 50 });
  assert.ok(commentary.queued.includes("kohli-fifty"));
  /* the innings ends and Australia start batting before the gap comes */
  const aus = { ...inn, bat: 1, bowl: 0, batters: TEAMS[1].players.map((name) => ({ name, runs: 0, balls: 0, out: null })), striker: 0, nonStriker: 1 };
  events.emit("ballStart", { innings: aus });
  world.advance(200);
  assert.ok(!world.plays.some((p) => p.slug === "kohli-fifty"), "Kohli's fifty line played while Australia batted");
});

test("director: Kohli coming in after a wicket waits for the next ball, not the celebration", () => {
  const { world, events } = setup({ matchInfo: { overs: 20 } });
  const match = createMatch({ overs: 20, wickets: 10, teams: TEAMS, first: 0 });
  const inn = match.current;
  inn.legal = 30; inn.striker = 0; inn.nonStriker = 2;
  world.advance(30);
  const before = world.plays.length;
  /* the wicket falls: the fielders celebrate, the replay runs */
  events.emit("batterIn", { match, innings: inn, batter: "Virat Kohli", chasing: false, afterWicket: true });
  world.advance(20);
  assert.ok(!world.plays.slice(before).some((p) => p.slug.startsWith("kohli-") || p.slug === "virat"), "nothing about Kohli while the bowling side celebrates");
  /* the next ball: he is out in the middle (here at the non-striker's end) */
  events.emit("ballStart", { match, innings: inn });
  assert.equal(world.plays.at(-1).slug, "kohli-in-first");
});

test("director: the first-strike clip is Kohli's only", () => {
  const { world, events } = setup({ matchInfo: { overs: 20 } });
  const match = createMatch({ overs: 20, wickets: 10, teams: TEAMS, first: 0 });
  const inn = match.current;
  for (let i = 0; i < 40; i++) events.emit("firstStrike", { match, innings: inn, batter: "Rohit Sharma" });
  world.advance(30);
  assert.ok(!world.plays.some((p) => p.slug === "first-strike"), "first-strike played for someone other than Kohli");
});

test("director: Kohli's line goes with his walk out to the middle", () => {
  const { world, events } = setup({ matchInfo: { overs: 20 } });
  const match = createMatch({ overs: 20, wickets: 10, teams: TEAMS, first: 0 });
  const inn = match.current;
  inn.legal = 30; inn.striker = 2; inn.nonStriker = 0;
  world.advance(30);
  events.emit("batterIn", { match, innings: inn, batter: "Virat Kohli", chasing: false, afterWicket: true });
  world.advance(5);
  events.emit("batterWalkIn", { match, innings: inn, batter: "Virat Kohli" });
  assert.equal(world.plays.at(-1).slug, "kohli-in-first");
});

/* ---- the watchdog: a clip that stalls (the phone took the audio) must not hold play ---- */
test("commentary: a clip that stops without ending is given up, so play goes on", async () => {
  let t = 0;
  class StuckAudio {
    constructor() { this.currentTime = 0; this.paused = true; this.l = {}; }
    addEventListener(n, f) { (this.l[n] ||= new Set()).add(f); }
    removeEventListener(n, f) { this.l[n] && this.l[n].delete(f); }
    play() { this.paused = false; return Promise.resolve(); }   /* plays, never moves, never ends */
    pause() { this.paused = true; }
    set src(v) { /* stop() clears it */ }
  }
  const c = createCommentary({ createAudio: () => new StuckAudio(), now: () => t });
  await c.ready;
  const intro = c.intro();
  await Promise.resolve(); await Promise.resolve();
  assert.ok(c.current, "the intro is playing");
  const idle = c.idle();
  t = 10;                                                       /* time passes with no progress */
  const done = await Promise.race([idle.then(() => "idle"), new Promise((r) => setTimeout(() => r("stuck"), 3500))]);
  assert.equal(done, "idle");
  assert.equal(await intro, false);
});
