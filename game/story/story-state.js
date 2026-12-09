/* ==========================================================================
   Story Mode state: the save, choices, objectives and moving through beats.
   No DOM and no 3D here, so node tests can drive a whole chapter.

   const story = createStory({ storage })   storage: { get(), set(value) }
   story.state                 the save (null before a story is started)
   story.start(hero)           hero: { role, hand, bowling, number }
   story.beat                  the current beat (story-data.js)
   story.lines(beat)           its lines with conditions and variants resolved
   story.choose(option)        apply a choice option's effects (scene choices)
   story.recordMatch(card)     a finished match's scorecard (match-sim.js
                               scorecard()) for the current match beat: judges
                               the objectives, posts to the feed, followers
   story.advance()             on to the next beat
   story.trait                 "calm" | "balanced" | "fiery"
   ========================================================================== */
import { BEATS, BEAT_BY_ID, FIRST_BEAT, RELATIONSHIPS, START_FOLLOWERS, MATCH_POSTS, CAST } from "./story-data.js?v=2";
import { HERO_NAME, RIVAL_NAME } from "./teams.js?v=1";

export const STORY_KEY = "world-cricket-champs-story";
const VERSION = 1;
const ROLE_SKILLS = {
  "Batter": { Batting: 66, Bowling: 30, Fielding: 60, Fitness: 64 },
  "Bowler": { Batting: 34, Bowling: 66, Fielding: 58, Fitness: 66 },
  "All-rounder": { Batting: 58, Bowling: 58, Fielding: 60, Fitness: 62 },
  "Wicketkeeper": { Batting: 62, Bowling: 20, Keeping: 68, Fitness: 62 }
};

export function localStorageStore(key = STORY_KEY) {
  return {
    get() { try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (_) { return null; } },
    set(v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) { /* storage may be unavailable */ } }
  };
}

export function newState(hero = {}) {
  const role = ROLE_SKILLS[hero.role] ? hero.role : "Batter";
  return {
    v: VERSION, chapter: 1, beat: FIRST_BEAT, started: new Date().toISOString(),
    hero: { role, hand: hero.hand || "Right-hand bat", bowling: hero.bowling || "Doesn't bowl", number: hero.number || 18, skills: { ...ROLE_SKILLS[role] } },
    trainingPoints: 0, personality: { calm: 0, balanced: 0, fiery: 0 },
    followers: START_FOLLOWERS, rel: Object.fromEntries(RELATIONSHIPS.map((r) => [r.id, r.start])),
    flags: {}, results: {}, feed: [], inbox: [], seen: [], ending: null
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* Jake's figures from a scorecard: batting, bowling and the result, plus Ryan's */
export function heroLine(card, heroTeam, name = HERO_NAME, rival = RIVAL_NAME) {
  const line = { runs: 0, balls: 0, fours: 0, sixes: 0, out: false, batted: false, how: "",
    wkts: 0, bowlBalls: 0, conceded: 0, economy: 0, won: false, tied: false,
    rival: { runs: 0, balls: 0, out: false, outBy: null, wkts: 0 } };
  for (const inn of card.innings || []) {
    for (const b of inn.batters || []) {
      if (b.name === name && inn.bat === heroTeam) Object.assign(line, { runs: line.runs + b.runs, balls: line.balls + b.balls, fours: line.fours + b.fours, sixes: line.sixes + b.sixes, out: b.out, batted: true, how: b.how });
      if (b.name === rival) Object.assign(line.rival, { runs: line.rival.runs + b.runs, balls: line.rival.balls + b.balls, out: b.out, outBy: b.dismissal ? b.dismissal.bowler : null });
    }
    for (const w of inn.bowling || []) {
      if (w.name === name && inn.bat !== heroTeam) { line.wkts += w.wkts; line.bowlBalls += w.balls; line.conceded += w.runs; }
      if (w.name === rival) line.rival.wkts += w.wkts;
    }
  }
  line.economy = line.bowlBalls ? +((line.conceded * 6) / line.bowlBalls).toFixed(2) : 0;
  const r = card.result || {};
  line.won = r.winner === heroTeam;
  line.tied = r.winner == null && r.by === "tie";
  const parts = [];
  if (line.batted) parts.push(`${line.runs}${line.out ? "" : "*"} (${line.balls})`);
  if (line.bowlBalls) parts.push(`${line.wkts}/${line.conceded} (${Math.floor(line.bowlBalls / 6)}${line.bowlBalls % 6 ? "." + (line.bowlBalls % 6) : ""} ov)`);
  line.summary = parts.join(", ") || "didn't get a bat or a bowl";
  return line;
}

/* judge a match beat's objectives against Jake's line */
export function judge(objectives, line) {
  const checked = objectives.map((o) => ({ id: o.id, text: o.text, required: !!o.required, done: !!o.test(line) }));
  const req = checked.filter((o) => o.required);
  return { objectives: checked, passed: req.length ? req.every((o) => o.done) : checked.some((o) => o.done), all: checked.every((o) => o.done) };
}

export function createStory({ storage = localStorageStore() } = {}) {
  let state = storage.get();
  if (state && state.v !== VERSION) state = null;
  const save = () => storage.set(state);

  const api = {
    get state() { return state; },
    get beat() { return state ? BEAT_BY_ID.get(state.beat) || null : null; },
    get trait() { return trait(state); },
    start(hero) { state = newState(hero); save(); return state; },
    reset() { state = null; storage.set(null); },
    /* jump to a beat (debug: ?storybeat=id) */
    jump(id) { if (state && BEAT_BY_ID.has(id)) { state.beat = id; save(); } },
    lines(beat = api.beat) { return resolveLines(beat, state); },
    /* a scene choice: { effects } from the beat's choice options */
    choose(option) {
      if (!state || !option) return;
      applyEffects(state, option.effects || {});
      state.seen.push(`${state.beat}:${option.tone}`);
      save();
    },
    objectives(beat = api.beat) { return beat && beat.objectives ? beat.objectives(state) : []; },
    heroTeamIndex(beat = api.beat) {
      /* match teams are [home, away]; 0 or 1 */
      return beat && beat.heroTeam === "away" ? 1 : 0;
    },
    /* heroIndex: the hero's side in the card (the 3D match always puts him
       first; a straight [home, away] simulation uses the beat's heroTeam) */
    recordMatch(card, heroIndex = api.heroTeamIndex(api.beat)) {
      const beat = api.beat;
      if (!state || !beat || beat.kind !== "match") return null;
      const line = heroLine(card, heroIndex);
      const verdict = judge(api.objectives(beat), line);
      const scale = beat.followerScale || 1;
      let gain = Math.round((line.runs * 12 + line.sixes * 30 + line.wkts * 150 + (line.won ? 200 : 0) + (verdict.passed ? 150 : 0)) * scale);
      if (state.flags.agent === "signed") gain = Math.round(gain * 1.25);
      state.followers += gain;
      state.trainingPoints += verdict.passed ? 2 : 1;
      state.results[beat.id] = { line, ...verdict, summary: line.summary, followersGained: gain, at: new Date().toISOString() };
      const tier = verdict.all ? "great" : verdict.passed ? "good" : "quiet";
      const posts = MATCH_POSTS[tier].map((make) => make(line, beat));
      if (state.flags.agent === "signed" && verdict.passed) posts.push(MATCH_POSTS.sponsor(line));
      for (const p of posts) state.feed.unshift({ ...p, beat: beat.id, likes: Math.round(gain / 3) + 40 });
      if (beat.id === "roses") state.ending = verdict.passed && line.won ? "lions" : verdict.passed || line.won ? "knocking" : "tough";
      save();
      return state.results[beat.id];
    },
    /* phone beats put their items in the feed / inbox once */
    deliverPhone(beat = api.beat) {
      if (!state || !beat || beat.kind !== "phone" || state.seen.includes(`phone:${beat.id}`)) return [];
      const items = beat.items.filter((it) => !it.if || it.if(state)).map(({ if: _if, ...it }) => ({ ...it, text: typeof it.text === "function" ? it.text(state) : it.text, beat: beat.id }));
      for (const it of items) (it.app === "feed" ? state.feed : state.inbox).unshift(it);
      if (beat.followers) state.followers += beat.followers;
      state.seen.push(`phone:${beat.id}`);
      save();
      return items;
    },
    /* phone items read (story-ui.js keys) */
    markRead(keys) {
      if (!state) return;
      state.read = [...new Set([...(state.read || []), ...keys])];
      save();
    },
    spendPoint(skill) {
      if (!state || state.trainingPoints <= 0 || !(skill in state.hero.skills)) return false;
      state.hero.skills[skill] = Math.min(95, state.hero.skills[skill] + 2);
      state.trainingPoints -= 1;
      save();
      return true;
    },
    advance() {
      const beat = api.beat;
      if (!state || !beat) return null;
      if (beat.kind === "training" && !state.seen.includes("training:" + beat.id)) {
        state.trainingPoints += beat.points || 0;
        state.seen.push("training:" + beat.id);
      }
      const next = typeof beat.next === "function" ? beat.next(state) : beat.next;
      if (next && BEAT_BY_ID.has(next)) state.beat = next;
      save();
      return api.beat;
    },
    /* training beats grant points on arrival, so the Training page can spend them */
    arrive() {
      const beat = api.beat;
      if (state && beat && beat.kind === "training" && !state.seen.includes("training:" + beat.id)) {
        state.trainingPoints += beat.points || 0;
        state.seen.push("training:" + beat.id);
        save();
      }
    },
    progress() {
      const beat = api.beat;
      const i = beat ? BEATS.indexOf(beat) : 0;
      return { index: i, total: BEATS.length, step: beat ? beat.step : 0 };
    },
    cast: CAST
  };
  return api;
}

export function trait(state) {
  if (!state) return "balanced";
  const p = state.personality;
  const top = Math.max(p.calm, p.balanced, p.fiery);
  /* nothing yet, or a tie at the top (calm and fiery pulling level, or either
     level with balanced) reads as balanced */
  if (top === 0 || p.balanced === top || (p.calm === top && p.fiery === top)) return "balanced";
  return p.calm === top ? "calm" : "fiery";
}

export function applyEffects(state, effects) {
  for (const [k, n] of Object.entries(effects.p || {})) state.personality[k] = (state.personality[k] || 0) + n;
  for (const [k, n] of Object.entries(effects.rel || {})) state.rel[k] = clamp((state.rel[k] || 0) + n, -100, 100);
  if (effects.followers) state.followers = Math.max(0, state.followers + effects.followers);
  if (effects.skillPoints) state.trainingPoints += effects.skillPoints;
  Object.assign(state.flags, effects.flags || {});
}

/* a beat's lines with `if` and trait variants resolved; a choice stays a choice */
export function resolveLines(beat, state) {
  if (!beat || !beat.lines) return [];
  const t = trait(state);
  const out = [];
  for (const line of beat.lines) {
    if (line.if && !line.if(state)) continue;
    if (line.choice) { out.push(line); continue; }
    out.push({ ...line, text: textOf(line.text, state, t) });
  }
  return out;
}
export function textOf(text, state, t = trait(state)) {
  if (typeof text === "function") return text(state);
  if (text && typeof text === "object") return text[t] || text.default || text.balanced || "";
  return text || "";
}
