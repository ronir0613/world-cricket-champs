/* Story Mode: the save, choices, objectives and a whole Chapter 1 played
   through with simulated matches, for every role. Run:  node --test tests/ */
import test from "node:test";
import assert from "node:assert/strict";
import { createStory, heroLine, judge, resolveLines, trait } from "../game/story/story-state.js";
import { BEATS, BEAT_BY_ID, CAST } from "../game/story/story-data.js";
import { storyTeam, allStoryNames, HERO_NAME, RIVAL_NAME } from "../game/story/teams.js";
import { simulateMatch, scorecard, mulberry32 } from "../game/match-sim.js";
import { SQUADS } from "../game/squads.js";

const mem = () => { let v = null; return { get: () => (v ? JSON.parse(JSON.stringify(v)) : null), set: (x) => { v = x == null ? null : JSON.parse(JSON.stringify(x)); } }; };
const ROLES = [
  { role: "Batter", hand: "Left-hand bat", bowling: "Doesn't bowl" },
  { role: "Bowler", hand: "Right-hand bat", bowling: "Right-arm fast" },
  { role: "All-rounder", hand: "Right-hand bat", bowling: "Right-arm off spin" },
  { role: "Wicketkeeper", hand: "Right-hand bat", bowling: "Doesn't bowl" }
];

test("every story side has an XI, and Jake goes in by role", () => {
  for (const code of ["ACC", "HAS", "LAR", "LAB", "LAN2", "LAN", "DUR2", "DER2", "YOR"]) {
    const t = storyTeam(code);
    assert.equal(t.players.length, 11, code);
    assert.ok(t.bowl.length >= 5, `${code} has bowlers`);
  }
  const slot = { Batter: 0, Wicketkeeper: 1, "All-rounder": 5, Bowler: 8 };
  for (const h of ROLES) {
    const t = storyTeam("LAN2", h);
    assert.equal(t.players.length, 11);
    assert.equal(t.players.indexOf(HERO_NAME), slot[h.role], h.role);
    if (h.role === "Wicketkeeper") assert.equal(t.keeper, HERO_NAME);
    if (h.role === "Bowler") assert.ok(t.bowl.some(([n]) => n === HERO_NAME), "a bowler Jake is in the bowling list");
  }
  assert.ok(storyTeam("YOR").players.includes(RIVAL_NAME));
});

test("no fictional name is a real international player", () => {
  const real = new Set(Object.values(SQUADS).filter((t) => !t.placeholder).flatMap((t) => t.squad.map((p) => p.name)));
  for (const n of [...allStoryNames(), ...Object.values(CAST).map((c) => c.name)]) assert.ok(!real.has(n), n);
});

test("every beat links to a real beat and every line has text", () => {
  for (const b of BEATS) {
    if (b.next) assert.ok(typeof b.next === "function" || BEAT_BY_ID.has(b.next), `${b.id} → ${b.next}`);
    for (const l of b.lines || []) {
      if (l.choice) { assert.equal(l.choice.options.length, 3, `${b.id} choice`); continue; }
      assert.ok(l.who === "caption" || CAST[l.who], `${b.id}: unknown speaker ${l.who}`);
    }
  }
});

test("heroLine and judge read Jake's figures from a scorecard", () => {
  const card = {
    result: { winner: 0, by: "runs" },
    innings: [
      { bat: 0, batters: [{ name: HERO_NAME, runs: 31, balls: 20, fours: 3, sixes: 1, out: false, how: "not out" }], bowling: [] },
      { bat: 1, batters: [{ name: RIVAL_NAME, runs: 12, balls: 9, fours: 1, sixes: 0, out: true, dismissal: { bowler: HERO_NAME } }],
        bowling: [{ name: HERO_NAME, balls: 24, runs: 26, wkts: 2 }] }
    ]
  };
  const l = heroLine(card, 0);
  assert.equal(l.runs, 31); assert.equal(l.out, false); assert.equal(l.wkts, 2); assert.equal(l.economy, 6.5); assert.equal(l.won, true);
  assert.equal(l.rival.outBy, HERO_NAME);
  assert.equal(l.summary, "31* (20), 2/26 (4 ov)");
  const v = judge([{ id: "a", text: "", required: true, test: (x) => x.runs >= 30 }, { id: "b", text: "", required: false, test: (x) => x.wkts >= 3 }], l);
  assert.equal(v.passed, true); assert.equal(v.all, false);
});

test("choices move personality, relationships and followers", () => {
  const story = createStory({ storage: mem() });
  story.start({ role: "Batter" });
  const choice = story.lines().find((l) => l.choice).choice;
  const before = story.state.followers;
  story.choose(choice.options[2]);
  assert.equal(story.trait, "fiery");
  assert.equal(story.state.rel.ryan, 33);
  assert.equal(story.state.followers, before);
  assert.equal(trait(null), "balanced");
});

for (const hero of ROLES) {
  test(`a whole chapter as a ${hero.role}, with saves surviving reloads`, () => {
    const store = mem();
    let story = createStory({ storage: store });
    story.start(hero);
    const rng = mulberry32(7 + hero.role.length);
    let guard = 0, matches = 0;
    while (story.beat && story.beat.kind !== "end" && guard++ < 60) {
      const beat = story.beat;
      if (beat.kind === "scene") {
        for (const l of story.lines()) {
          if (l.choice) story.choose(l.choice.options[Math.floor(rng() * 3)]);
          else assert.ok(l.text && l.text.length > 2, `${beat.id} line text`);
        }
      } else if (beat.kind === "phone") {
        const items = story.deliverPhone();
        assert.ok(items.length > 0 && items.every((i) => i.text), beat.id);
      } else if (beat.kind === "match") {
        const home = storyTeam(beat.home, beat.heroTeam === "home" ? story.state.hero : null);
        const away = storyTeam(beat.away, beat.heroTeam === "away" ? story.state.hero : null);
        const first = beat.battingFirst(story.state) === "home" ? 0 : 1;
        const sim = simulateMatch({ teams: [home, away], overs: beat.overs, first, rng });
        const res = story.recordMatch(scorecard(sim.match));
        assert.ok(res && res.objectives.length > 0, beat.id);
        matches++;
      } else if (beat.kind === "training") {
        story.arrive();
        while (story.state.trainingPoints > 0) assert.ok(story.spendPoint("Fitness"));
      }
      story.advance();
      story = createStory({ storage: store });     /* reload from the save every beat */
    }
    assert.equal(story.beat.id, "end");
    assert.equal(matches, 5);
    assert.ok(["lions", "knocking", "tough"].includes(story.state.ending));
    assert.ok(story.state.feed.length >= 5);
    /* the ending scene has lines for whichever ending this was */
    assert.ok(resolveLines(BEAT_BY_ID.get("ending"), story.state).length >= 3);
  });
}

import { heroOverPlan, isHeroBall } from "../game/story/hero-plan.js";
import { createMatch } from "../game/match-rules.js";
import { nextEvent, chooseBowler } from "../game/match-sim.js";

test("the hero's overs: never back to back, inside the match, the right number", () => {
  for (const overs of [2, 6, 10, 20, 50]) {
    for (const spin of [false, true]) {
      const perBowler = Math.max(1, Math.ceil(overs / 5));
      const plan = heroOverPlan({ overs, perBowler, spin });
      assert.equal(plan.length, Math.min(perBowler, Math.ceil(overs / 2)), `${overs} ${spin}`);
      plan.forEach((o, i) => { assert.ok(o >= 0 && o < overs); if (i) assert.ok(o - plan[i - 1] >= 2, `${overs}: ${plan}`); });
    }
  }
  assert.deepEqual(heroOverPlan({ overs: 6, perBowler: 2 }), [3, 5]);
  assert.deepEqual(heroOverPlan({ overs: 20, perBowler: 4 }), [0, 2, 17, 19]);
  assert.deepEqual(heroOverPlan({ overs: 1, perBowler: 1, superOver: true }), [0]);
});

/* the same loop as practice-match's hero-only mode: the hero's overs are his,
   every other ball is simulated; count the balls that would be his to play */
test("hero-only play: he bowls his overs and faces only when on strike", () => {
  const rng = mulberry32(99);
  const hero = { role: "All-rounder", bowling: "Right-arm medium" };
  const me = storyTeam("LAN2", hero), them = storyTeam("DUR2");
  const match = createMatch({ overs: 20, wickets: 10, teams: [me, them], first: 1, format: "T20" });
  match.rng = rng;
  const plans = new Map();
  let heroBalls = 0, heroBowled = 0, guard = 0;
  while (!match.result && guard++ < 1000) {
    const inn = match.current;
    if (inn.bowl === 0 && !inn.overs[inn.overs.length - 1].length) {
      if (!plans.has(match.innings.length)) plans.set(match.innings.length, new Set(heroOverPlan({ overs: 20, perBowler: match.perBowler })));
      const mine = plans.get(match.innings.length).has(inn.overs.length - 1);
      const ok = match.eligibleBowlers().find((b) => b.name === HERO_NAME);
      if (mine && ok && ok.ok) match.setBowler(HERO_NAME);
      else { chooseBowler(match, rng); if (inn.bowler.name === HERO_NAME) match.setBowler(match.eligibleBowlers().find((b) => b.ok && b.name !== HERO_NAME).name); }
    }
    if (isHeroBall(inn, HERO_NAME, 0)) { if (inn.bat === 0) heroBalls++; else heroBowled++; }
    match.ball(nextEvent(match, rng));
  }
  assert.ok(match.result, "the match finishes");
  const card = scorecard(match);
  const line = heroLine(card, 0);
  /* every legal ball he bowled was one of his own to play (wides and no-balls add a few more) */
  assert.ok(heroBowled >= line.bowlBalls && heroBowled - line.bowlBalls <= 8, `played ${heroBowled}, legal ${line.bowlBalls}`);
  assert.ok(line.bowlBalls <= 24 && line.bowlBalls >= 6, `bowled ${line.bowlBalls} balls`);
  /* and every ball he faced was one he played */
  assert.ok(heroBalls >= line.balls && heroBalls - line.balls <= 6, `faced ${line.balls}, played ${heroBalls}`);
});
