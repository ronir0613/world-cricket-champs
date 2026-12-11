/* ==========================================================================
   Fast statistical ball-by-ball simulator. No graphics. It drives
   game/match-rules.js one ball at a time, so the scorecards it leaves are
   real cards: batters, bowlers, extras, fall of wickets.

   simulateMatch({ teams, overs, wickets, format, first, seed, rng })
     teams: two team objects (game/squads.js makeTeam). first: index of the
     side batting first; leave it out for a simulated toss.
     -> { match, result, toss, card }
   simulateTo(match, until, { rng, seed, chooseBowlers, decide })
     plays on from where a live match stands (skipping ahead). until:
     "ball" | "over" | "overs:N" | "innings" | "session" | "day" | "match".
     The captains' calls (bowler, new ball, declaration, follow-on) are made
     by captainCalls() unless decide is false.
   Tests: simulateMatch({ format: "Test", days, oversPerDay, ... }).
   scorecard(match) -> plain data for screens and season stats.

   Ball outcomes come from the batter's bat rating against the bowler's bowl
   rating, the phase (powerplay, middle, death), wickets in hand and the chase
   situation (required rate against the par rate).
   ========================================================================== */
import { createMatch, phaseOf, dismissalText, oversText, runRate } from "./match-rules.js";

/* a small seedable random generator */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* per legal ball for an even contest: W, dot, 1, 2, 3, 4, 6 (dot = the rest) */
const BASE = {
  T20: {
    powerplay: { W: 0.040, 1: 0.33, 2: 0.07, 3: 0.006, 4: 0.142, 6: 0.045 },
    middle: { W: 0.039, 1: 0.43, 2: 0.095, 3: 0.006, 4: 0.086, 6: 0.043 },
    death: { W: 0.075, 1: 0.37, 2: 0.10, 3: 0.006, 4: 0.125, 6: 0.078 }
  },
  ODI: {
    powerplay: { W: 0.018, 1: 0.25, 2: 0.06, 3: 0.008, 4: 0.105, 6: 0.014 },
    middle: { W: 0.019, 1: 0.40, 2: 0.085, 3: 0.008, 4: 0.055, 6: 0.016 },
    death: { W: 0.042, 1: 0.38, 2: 0.11, 3: 0.008, 4: 0.098, 6: 0.044 }
  }
};
/* extras per delivery */
const EXTRAS = {
  T20: { wide: 0.034, noball: 0.005, bye: 0.004, legbye: 0.014 },
  ODI: { wide: 0.020, noball: 0.003, bye: 0.003, legbye: 0.010 }
};
/* a Test: the new ball (first 15 overs of it) and the rest */
BASE.Test = {
  newball: { W: 0.0165, 1: 0.15, 2: 0.035, 3: 0.012, 4: 0.07, 6: 0.002 },
  middle: { W: 0.0125, 1: 0.18, 2: 0.04, 3: 0.01, 4: 0.062, 6: 0.005 }
};
EXTRAS.Test = { wide: 0.006, noball: 0.006, bye: 0.004, legbye: 0.008 };
/* par scoring rate for the chase pressure: runs per ball */
const PAR = { T20: 8.1 / 6, ODI: 5.6 / 6, Test: 3.3 / 6 };

const DEFAULT = { bat: 45, bowl: 40, bowling: "pace" };
function ratingOf(team, name) {
  const p = team.squad && team.squad.find((x) => x.name === name);
  if (p) return p;
  /* teams without ratings (the practice sides): batting order sets the skill */
  const i = team.players.indexOf(name);
  return { name, bat: Math.max(15, 75 - i * 6), bowl: i >= 6 ? 70 : 40, bowling: "pace" };
}

function pick(rng, weights) {
  let total = 0;
  for (const k in weights) total += weights[k];
  let r = rng() * total;
  for (const k in weights) { r -= weights[k]; if (r <= 0) return k; }
  return Object.keys(weights)[0];
}

/* a Test side's intent: block for a draw, push on for a declaration, chase */
function testAggression(match, inn) {
  const info = match.testInfo();
  let a = 1;
  if (inn.target != null) {
    const need = inn.target - inn.runs;
    const ratio = need / Math.max(1, info.ballsLeftMatch) / PAR.Test;
    if (ratio > 1.5) a = 0.55;                       /* out of reach: bat for the draw */
    else a = Math.min(1.45, Math.max(0.8, 0.75 + 0.45 * ratio));
  } else if (match.innings.length === 3 && !inn.followOn && info.lead > 120) a = 1.3;   /* runs for the declaration */
  else if (inn.followOn || (match.innings.length >= 3 && info.lead < 0)) a = 0.85;
  /* the tail swings */
  if (inn.wkts >= 8) a *= 1.15;
  return a;
}

/* how hard the batting side is going: 1 = normal */
function aggression(match, inn, phase) {
  const fmt = match.format;
  if (fmt === "Test") return testAggression(match, inn);
  const ballsLeft = (match.ballsIn ? match.ballsIn(inn) : match.maxBalls) - inn.legal;
  const inHand = match.wickets - inn.wkts;
  let a = 1;
  if (inn.target != null) {
    const need = inn.target - inn.runs;
    const ratio = need / Math.max(1, ballsLeft) / PAR[fmt];
    a *= Math.min(1.6, Math.max(0.75, 0.6 + 0.4 * ratio));
  }
  /* losing wickets early: rebuild */
  const oversLeft = ballsLeft / 6;
  /* fewer wickets in hand than the overs left need (ODI one per 5 overs,
     T20 one per 2): play the anchor role, the harder the fewer */
  const needed = oversLeft / (fmt === "ODI" ? 5 : 2);
  const cushion = needed > 0 ? Math.min(1, inHand / needed) : 1;
  a *= fmt === "ODI" ? 0.45 + 0.55 * cushion : 0.55 + 0.45 * cushion;
  /* wickets in hand at the death: swing */
  if (phase === "death" && inHand >= 6) a *= 1.1;
  return a;
}

/* one delivery's event for match.ball */
/* a shortened Test (fewer than 5 x 90 overs) still has four innings to
   fit in: wickets fall faster in proportion, so results stay possible */
function shortTest(match) {
  if (!match.test) return 1;
  const M = (match.days || 5) * (match.oversPerDay || 90);
  return Math.min(6, Math.max(1, Math.pow(450 / M, 0.8)));
}
export function nextEvent(match, rng = Math.random) {
  const inn = match.current;
  const fmt = match.format === "ODI" ? "ODI" : match.format === "Test" ? "Test" : "T20";
  const batTeam = match.teams[inn.bat], fieldTeam = match.teams[inn.bowl];
  const strikerRec = inn.batters[inn.striker];
  const batter = ratingOf(batTeam, strikerRec.name);
  const bowler = { ...DEFAULT, ...ratingOf(fieldTeam, inn.bowler.name) };
  /* a part-timer outside the main list bowls at his own rating, or a low one */
  const bowlSkill = bowler.bowl || 25;
  const phase = fmt === "Test" ? (inn.legal - (inn.ballFrom || 0) < 90 ? "newball" : "middle") : phaseOf(fmt, inn.overs.length - 1, match.overs);
  const base = BASE[fmt][phase];
  const ex = EXTRAS[fmt];

  /* extras first */
  const control = 1.5 - bowlSkill / 100 * 0.8;
  const r = rng();
  let acc = ex.wide * control;
  if (r < acc) {
    const x = rng();
    return { extra: "wide", runs: x < 0.04 ? 0 : x < 0.09 ? 1 : 0, boundary: x < 0.04 ? 4 : 0, wicket: x > 0.997 ? stumping(match, inn) : null };
  }
  acc += ex.noball * control;
  const noball = r < acc;
  acc += ex.bye;
  if (!noball && r < acc) { const x = rng(); return { extra: "bye", runs: x < 0.25 ? 0 : x < 0.85 ? 1 : 2, boundary: x >= 0.85 && x < 0.95 ? 4 : 0 }; }
  acc += ex.legbye;
  if (!noball && r < acc) { const x = rng(); return { extra: "legbye", runs: x < 0.7 ? 1 : 2, boundary: x > 0.88 ? 4 : 0 }; }

  /* the batter's shot */
  const edge = (batter.bat - bowlSkill) / 100;
  let a = aggression(match, inn, phase);
  if (inn.freeHit) a *= 1.4;
  const settling = strikerRec.balls < 6 ? 1.15 : strikerRec.balls > 30 ? 0.9 : 1;
  const w = {
    W: base.W * Math.exp(-1.3 * edge) * Math.pow(a, 1.4) * settling * shortTest(match),
    1: base[1] * Math.exp(0.35 * edge) * Math.pow(a, 0.3),
    2: base[2] * Math.exp(0.4 * edge) * Math.pow(a, 0.3),
    3: base[3],
    4: base[4] * Math.exp(0.8 * edge) * Math.pow(a, 1.2) / Math.sqrt(settling),
    6: base[6] * Math.exp(1.2 * edge) * Math.pow(a, 1.5) / settling
  };
  let used = 0;
  for (const k in w) used += w[k];
  w[0] = Math.max(0.08, 1 - used);
  const out = pick(rng, w);

  const extra = noball ? "noball" : null;
  if (out === "W") {
    const wicket = dismissal(match, inn, bowler, rng);
    /* free hit or no ball: only a run out counts, so the shot is a dot instead */
    if ((inn.freeHit || noball) && wicket.how !== "run out") return { extra, runs: 0, boundary: 0, wicket: null };
    return { extra, runs: wicket.how === "run out" && rng() < 0.4 ? 1 : 0, boundary: 0, wicket };
  }
  if (out === "4" || out === "6") return { extra, runs: 0, boundary: +out, wicket: null };
  return { extra, runs: +out, boundary: 0, wicket: null };
}

function keeperOf(team) { return team.keeper || team.players[4] || team.players[0]; }
function stumping(match, inn) {
  return { how: "stumped", index: inn.striker, fielder: keeperOf(match.teams[inn.bowl]) };
}
function dismissal(match, inn, bowler, rng) {
  const fieldTeam = match.teams[inn.bowl];
  const spin = (inn.bowler.kind || bowler.bowling) === "spin";
  const keeper = keeperOf(fieldTeam);
  const fielders = fieldTeam.players.filter((n) => n !== keeper && n !== inn.bowler.name);
  const anyFielder = () => fielders[Math.floor(rng() * fielders.length)] || keeper;
  const how = pick(rng, { caught: spin ? 0.55 : 0.6, bowled: 0.18, lbw: spin ? 0.15 : 0.13, stumped: spin ? 0.07 : 0, "run out": 0.06, "hit wicket": 0.004 });
  if (how === "run out") return { how, index: rng() < 0.6 ? inn.striker : inn.nonStriker, fielder: anyFielder() };
  if (how === "stumped") return { how, index: inn.striker, fielder: keeper };
  if (how === "caught") {
    const x = rng();
    const fielder = x < (spin ? 0.1 : 0.22) ? keeper : x < (spin ? 0.16 : 0.26) ? inn.bowler.name : anyFielder();
    return { how, index: inn.striker, fielder };
  }
  return { how, index: inn.striker };
}

/* the fielding captain's choice for the over about to start */
export function chooseBowler(match, rng = Math.random) {
  const inn = match.current;
  if (!inn || inn.overs[inn.overs.length - 1].length) return null;
  const fieldTeam = match.teams[inn.bowl];
  const main = new Set((fieldTeam.bowl || []).map(([n]) => n));
  const all = match.eligibleBowlers();
  let options = all.filter((b) => b.ok && main.has(b.name));
  if (!options.length) return null; /* the rules' fallback picks a part-timer */
  if (match.format === "Test") return chooseTestBowler(match, inn, fieldTeam, options, rng);
  const overIndex = inn.overs.length - 1;
  const oversLeft = match.overs - overIndex;
  const capacity = all.filter((b) => main.has(b.name)).reduce((s, b) => s + Math.max(0, b.left), 0);
  /* running short of main bowlers' overs: share them out evenly */
  if (capacity - oversLeft < match.perBowler) {
    const most = Math.max(...options.map((b) => b.left));
    options = options.filter((b) => b.left >= most - (capacity - oversLeft <= 1 ? 0 : 1));
  }
  const phase = phaseOf(match.format, overIndex, match.overs);
  let best = null, bestScore = -Infinity;
  for (const b of options) {
    const r = { ...DEFAULT, ...ratingOf(fieldTeam, b.name) };
    let score = r.bowl + rng() * 10;
    if (phase === "powerplay" && b.kind === "pace") score += 8;
    if (phase === "middle" && b.kind === "spin") score += 8;
    if (phase === "death") score += (b.kind === "pace" ? 6 : 0) + (r.bowl - 70) * 0.5;
    /* save some of the best bowler's overs for the death */
    if (phase !== "death" && b.left <= Math.ceil(match.perBowler * 0.4) && oversLeft > b.left + 2) score -= 12;
    if (score > bestScore) { bestScore = score; best = b; }
  }
  if (best && best.name !== inn.bowler.name) match.setBowler(best.name);
  return best ? best.name : null;
}

/* a Test captain shares the work out in spells: pace with the new ball,
   spin once it is old, nobody on for more than about seven overs in a row */
function chooseTestBowler(match, inn, fieldTeam, options, rng) {
  const age = (inn.legal - (inn.ballFrom || 0)) / 6;
  const over = inn.overs.length - 1;
  const spellOf = (name) => { let n = 0; for (let i = over - 2; i >= 0 && inn.overBowlers[i] === name; i -= 2) n++; return n; };
  const bowledToday = (name) => inn.overBowlers.slice(Math.max(0, over - 30)).filter((n) => n === name).length;
  let best = null, bestScore = -Infinity;
  for (const b of options) {
    const r = { ...DEFAULT, ...ratingOf(fieldTeam, b.name) };
    let score = r.bowl + rng() * 8;
    if (b.kind === "pace") score += age < 12 ? 12 : age > 40 ? -4 : 0;
    if (b.kind === "spin") score += age > 25 ? 8 : age < 8 ? -10 : 0;
    const spell = spellOf(b.name);
    if (spell >= (b.kind === "spin" ? 9 : 6)) score -= 40;           /* rested */
    else if (spell >= 1) score += 6;                                   /* keep a spell going */
    score -= bowledToday(b.name) * 0.6;
    if (score > bestScore) { bestScore = score; best = b; }
  }
  if (best && best.name !== inn.bowler.name) match.setBowler(best.name);
  return best ? best.name : null;
}

/* ---- the captains' calls in a Test ---- */
/* the batting captain closes the innings: a big first-innings total, or a
   lead to bowl at with time left to bowl them out */
export function shouldDeclare(match) {
  const inn = match.current;
  if (!match.test || !inn || inn.done || inn.target != null || inn.followOn) return false;
  const info = match.testInfo();
  const M = info.matchBalls / 6;
  const s = Math.min(1, M / 450);
  const n = match.innings.length;
  const oversLeft = info.ballsLeftMatch / 6;
  if (n <= 2) {
    if (n === 2 && info.lead <= 0) return false;
    /* a quick, big enough total with time used: close to force a result */
    const rate = (inn.runs * 6) / Math.max(1, inn.legal);
    if (inn.legal / 6 >= 0.32 * M && inn.wkts >= 4 && inn.runs >= Math.max(200 * s, 0.32 * M * 3.2) && rate >= 3.2) return true;
    return (inn.runs >= Math.max(220, 600 * s) && inn.wkts >= 6) || inn.runs >= Math.max(300, 700 * s);
  }
  if (n === 3) {
    if (oversLeft < Math.max(10, 0.12 * M)) return false;               /* too late: bat out the draw */
    const want = Math.min(450, Math.max(60, oversLeft * 2.6));
    return info.lead >= want;
  }
  return false;
}
/* the side ahead enforces the follow-on unless the match has time to spare */
export function shouldEnforceFollowOn(match) {
  const info = match.testInfo();
  return !!info && info.ballsLeftMatch / 6 < 330;
}
/* before each ball: the fielding captain's bowler and new ball, the batting
   captain's declaration, the follow-on. Returns "declared" when the innings
   was closed (the caller should look at match.current again). */
export function captainCalls(match, rng = Math.random, { bowler = true, declare = true, followOn = true, newBall = true } = {}) {
  const inn = match.current;
  if (!inn || match.result) return null;
  if (inn.overs[inn.overs.length - 1].length) return null;
  if (match.test) {
    const offer = match.followOnOffer;
    if (followOn && offer && match.innings.length === 3 && inn.legal === 0 && !offer.decided) {
      offer.decided = true;
      const enforce = shouldEnforceFollowOn(match);
      if (!enforce) match.setFollowOn(false);
      return captainCalls(match, rng, { bowler, declare, followOn, newBall });
    }
    if (declare && shouldDeclare(match)) { match.declare(); return "declared"; }
    if (newBall && match.newBallDue()) match.takeNewBall();
  }
  if (bowler) chooseBowler(match, rng);
  return null;
}

/* a stop test for simulateTo and the 3D match's autoplay: called after each
   ball with its result, true when play should hand back */
export function stopper(match, until = "match") {
  const startInnings = match.innings.length;
  const info0 = match.testInfo ? match.testInfo() : null;
  const m = /^overs:(\d+)$/.exec(until);
  let overs = m ? Math.max(1, +m[1]) : 0;
  return (res) => {
    if (!match.current || match.result) return true;
    if (until === "ball") return true;
    if (until === "over") return !!(res && (res.overEnd || res.inningsEnd));
    if (until === "innings") return match.innings.length !== startInnings || !!(res && res.inningsEnd);
    if (overs) {
      if (res && res.inningsEnd) return true;
      if (res && res.overEnd) overs -= 1;
      return overs <= 0;
    }
    if (until === "session" || until === "day") {
      if (!info0) return !!(res && res.inningsEnd);
      const now = match.testInfo();
      if (now.day !== info0.day) return true;
      return until === "session" && now.session !== info0.session;
    }
    return false;
  };
}

/* play on until the end of the current ball, over, innings or the match */
export function simulateTo(match, until = "match", opts = {}) {
  const rng = opts.rng || (opts.seed != null ? mulberry32(opts.seed) : match.rng || Math.random);
  const choose = opts.chooseBowlers !== false;
  const decide = opts.decide !== false;
  const done = stopper(match, until);
  let guard = 0;
  const limit = match.test ? 20000 : 5000;
  while (match.current && !match.result && guard++ < limit) {
    if (decide) {
      if (captainCalls(match, rng, { bowler: choose }) === "declared") {
        if (done({ inningsEnd: true })) break;
        continue;
      }
    } else if (choose) chooseBowler(match, rng);
    const res = match.ball(nextEvent(match, rng));
    if (done(res)) break;
  }
  return match;
}

export function simulateMatch({ teams, overs, wickets = 10, format, first, seed, rng: given, days, oversPerDay, superOver } = {}) {
  const rng = given || mulberry32(seed != null ? seed : Math.floor(Math.random() * 2 ** 32));
  format = format || (overs > 20 ? "ODI" : "T20");
  overs = overs || (format === "ODI" ? 50 : format === "Test" ? 90 : 20);
  let toss = null;
  if (first == null) {
    const winner = rng() < 0.5 ? 0 : 1;
    const bat = rng() < 0.5;
    toss = { winner, chose: bat ? "bat" : "bowl" };
    first = bat ? winner : 1 - winner;
  }
  const match = createMatch({ overs, wickets, teams, first, format, days, oversPerDay, superOver });
  match.rng = rng;
  simulateTo(match, "match", { rng });
  return { match, result: match.result, toss, card: scorecard(match) };
}

/* the whole card as plain data */
export function scorecard(match) {
  return {
    format: match.format, overs: match.overs, ...(match.test ? { days: match.days, oversPerDay: match.oversPerDay } : {}),
    teams: match.teams.map((t) => ({ code: t.code, name: t.name })),
    result: match.result,
    innings: match.innings.map((inn) => ({
      bat: inn.bat, team: match.teams[inn.bat].code,
      runs: inn.runs, wkts: inn.wkts, balls: inn.legal, overs: oversText(inn.legal),
      runRate: +runRate(inn.runs, inn.legal).toFixed(2), target: inn.target, declared: !!inn.declared, followOn: !!inn.followOn,
      extras: inn.extras, extrasBy: { ...inn.extrasBy }, fours: inn.fours, sixes: inn.sixes,
      batters: inn.batters.filter((b, i) => b.balls || b.dismissal || i === inn.striker || i === inn.nonStriker)
        .map((b) => ({ name: b.name, runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes,
          strikeRate: b.balls ? +((b.runs * 100) / b.balls).toFixed(1) : 0,
          out: !!b.dismissal, how: dismissalText(b.dismissal), dismissal: b.dismissal })),
      didNotBat: inn.batters.filter((b, i) => !b.balls && !b.dismissal && i !== inn.striker && i !== inn.nonStriker).map((b) => b.name),
      bowling: inn.bowling.filter((b) => b.balls || b.runs).map((b) => ({ name: b.name, kind: b.kind,
        overs: oversText(b.balls), balls: b.balls, maidens: b.maidens, runs: b.runs, wkts: b.wkts,
        economy: +runRate(b.runs, b.balls).toFixed(2), wides: b.wides, noballs: b.noballs, dots: b.dots })),
      fow: inn.fow.map((f) => ({ ...f, overs: oversText(f.balls) }))
    }))
  };
}
