/* ==========================================================================
   CWC27 season: the 57-match schedule, results, standings and progression,
   exactly as CWC27_SPEC.md sets them out. Pure data, no DOM; the save lives
   in localStorage when there is one (createSeason({ store }) for tests).

   Teams use the tournament codes (cwc27.js): NZL here is NZ in squads.js.
   Stages: Super Series (3), Group Stage (30), Super 7 (21), Semi-Finals (2), Final (1).
   Points: win 2, tie / no result 1, loss 0; they reset at every stage.
   Order: points, wins, net run rate, head-to-head, initial seeding.
   ========================================================================== */
import { SQUADS, makeTeam } from "./squads.js?v=4";
import { simulateMatch, mulberry32 } from "./match-sim.js?v=1";

export const SQUAD_CODE = { NZL: "NZ" };
export const toSquad = (code) => SQUAD_CODE[code] || code;
export const fromSquad = (code) => Object.keys(SQUAD_CODE).find((k) => SQUAD_CODE[k] === code) || code;

/* initial ICC seeding, the last tiebreaker */
export const SEEDING = ["IND", "AUS", "ENG", "SA", "NZL", "PAK", "SL", "AFG", "BAN", "ZIM", "Q-A", "QF1", "QF2", "QF3"];
export const GROUP_A = ["IND", "AUS", "PAK", "AFG", "ZIM", "Q-A"];
export const GROUP_B = ["NZL", "SA", "ENG", "SL", "BAN", "Q-B"];
export const SLOTS = [
  { code: "A1", seed: "IND", group: "A" }, { code: "A2", seed: "AUS", group: "A" }, { code: "A3", seed: "PAK", group: "A" },
  { code: "B1", seed: "NZL", group: "B" }, { code: "B2", seed: "SA", group: "B" }, { code: "B3", seed: "SL", group: "B" },
  { code: "AB4", seed: "ENG", group: null }
];
export const VENUES = {
  johannesburg: { name: "The Wanderers Stadium", city: "Johannesburg" },
  "cape-town": { name: "Newlands", city: "Cape Town" },
  durban: { name: "Kingsmead", city: "Durban" },
  harare: { name: "Harare Sports Club", city: "Harare" },
  bulawayo: { name: "Queens Sports Club", city: "Bulawayo" },
  centurion: { name: "SuperSport Park", city: "Centurion" },
  windhoek: { name: "Wanderers Cricket Ground", city: "Windhoek" }
};
/* each group has its own grounds, as at a real World Cup: Group A (with the
   hosts Zimbabwe) in Zimbabwe and Johannesburg, Group B (with the hosts South
   Africa) in Cape Town, Durban and Centurion. A host nation plays at home. */
const GROUND = { "Group A": ["harare", "johannesburg", "bulawayo"], "Group B": ["cape-town", "durban", "centurion"] };
const HOME = { ZIM: ["harare", "bulawayo"], SA: ["cape-town", "durban", "centurion"] };
const SUPER7_GROUNDS = ["johannesburg", "cape-town", "durban", "centurion", "harare"];
const WICKETS = 10, FULL_OVERS = 50;
const KEY = "wcc.cwc27.season.v1";

function roundRobin(codes) {
  const rot = [...codes];
  if (rot.length % 2) rot.push(null);
  const rounds = [];
  for (let r = 0; r < rot.length - 1; r++) {
    const games = [];
    for (let i = 0; i < rot.length / 2; i++) {
      const a = rot[i], b = rot[rot.length - 1 - i];
      if (a && b) games.push([a, b]);
    }
    rounds.push(games);
    rot.splice(1, 0, rot.pop());
  }
  return rounds;
}
const day = (month, date) => `2027-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
function addDays(iso, n) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* every fixture, numbered 1-57, with date, local start time and venue */
export function buildSchedule() {
  const list = [];
  const add = (f) => list.push({ no: list.length + 1, ...f });
  /* Super Series: Windhoek, 2-6 October, each team plays twice */
  roundRobin(["QF1", "QF2", "QF3"]).flat().forEach(([home, away], i) =>
    add({ stage: "Super Series", round: i + 1, home, away, date: addDays(day(10, 2), i * 2), start: 10.5, venue: "windhoek" }));
  /* Group stage: 9-31 October, a Group A day game and a Group B day/night game most days */
  const ra = roundRobin(GROUP_A), rb = roundRobin(GROUP_B);
  const turn = { "Group A": 0, "Group B": 0 };
  const groundFor = (group, home, away) => {
    const host = HOME[home] || HOME[away];
    const list = host || GROUND[group];
    return list[turn[group]++ % list.length];
  };
  let slot = 0;
  for (let r = 0; r < 5; r++) {
    const games = [];
    for (let i = 0; i < 3; i++) { games.push(["Group A", ...ra[r][i]]); games.push(["Group B", ...rb[r][i]]); }
    for (const [group, home, away] of games) {
      add({ stage: "Group Stage", group, round: r + 1, home, away, date: addDays(day(10, 9), Math.floor(slot / 2) * 1.5 | 0),
        start: slot % 2 ? 14 : 10.5, venue: groundFor(group, home, away) });
      slot++;
    }
  }
  /* Super 7: from 1 November, at most two games a day and never a team on
     consecutive days; numbered in the order they are played */
  const left = roundRobin(SLOTS.map((s) => s.code)).flatMap((games, r) => games.map(([home, away]) => ({ round: r + 1, home, away })));
  const lastDay = {};
  const placed = [];
  for (let d = 0; left.length && d < 30; d++) {
    let today = 0;
    for (let i = 0; i < left.length && today < 2;) {
      const g = left[i];
      const free = [g.home, g.away].every((t) => lastDay[t] == null || d - lastDay[t] >= 2);
      if (!free) { i++; continue; }
      lastDay[g.home] = lastDay[g.away] = d;
      placed.push({ ...g, d, start: today ? 14 : 10.5 });
      left.splice(i, 1);
      today++;
    }
  }
  placed.forEach((g, i) => add({ stage: "Super 7", round: g.round, home: g.home, away: g.away, date: addDays(day(11, 1), g.d), start: g.start,
    venue: SUPER7_GROUNDS[i % SUPER7_GROUNDS.length] }));
  add({ stage: "Semi-Finals", round: "Semi-Final 1", home: "S7-1", away: "S7-4", date: day(11, 18), start: 14, venue: "johannesburg" });
  add({ stage: "Semi-Finals", round: "Semi-Final 2", home: "S7-2", away: "S7-3", date: day(11, 19), start: 14, venue: "cape-town" });
  add({ stage: "Final", round: "Final", home: "SF1", away: "SF2", date: day(11, 21), start: 14, venue: "johannesburg" });
  return list;
}
export const SCHEDULE = buildSchedule();

/* ---------------------------------------------------------------- results */
/* the parts of a finished match the season keeps (scores and player figures) */
export function compactResult(match, { played = false, overs } = {}) {
  const codes = match.teams.map((t) => fromSquad(t.code));
  const res = match.result || {};
  return {
    winner: res.winner == null ? null : codes[res.winner], by: res.by || "tie", margin: res.margin || 0, text: res.text || "",
    overs: overs || match.overs, played,
    /* the main innings only: a super over decides the winner, not the scorecard or NRR */
    innings: match.innings.filter((inn) => !inn.super).map((inn) => ({
      team: codes[inn.bat], runs: inn.runs, wkts: inn.wkts, balls: inn.legal,
      bat: inn.batters.filter((b) => b.balls || b.dismissal).map((b) => [b.name, b.runs, b.balls, b.dismissal ? 1 : 0]),
      bowl: inn.bowling.filter((b) => b.balls).map((b) => [b.name, b.balls, b.runs, b.wkts])
    }))
  };
}

/* --------------------------------------------------------------- the save */
function browserStore() {
  return {
    get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } }
  };
}

export function createSeason({ store = typeof localStorage !== "undefined" ? browserStore() : null, seed } = {}) {
  let state = (store && store.get()) || null;
  if (!state || state.version !== 1) state = fresh(null);
  function fresh(team) { return { version: 1, team, seed: seed ?? Math.floor(Math.random() * 2 ** 31), results: {} }; }
  const save = () => store && store.set(state);

  const result = (no) => state.results[no] || null;
  const stageDone = (stage) => SCHEDULE.filter((f) => f.stage === stage).every((f) => result(f.no));

  /* ------------------------------------------------------- standings */
  /* tables are recomputed only when a result changes */
  const memo = new Map();
  let memoAt = -1;
  function cached(key, fn) {
    const v = Object.keys(state.results).length + ":" + state.seed;
    if (v !== memoAt) { memo.clear(); memoAt = v; }
    if (!memo.has(key)) memo.set(key, fn());
    return memo.get(key);
  }
  function table(stage, codes, group = null) {
    return cached(`t:${stage}:${group}:${codes.join(",")}`, () => computeTable(stage, codes, group));
  }
  function computeTable(stage, codes, group) {
    const rows = new Map(codes.map((c) => [c, { code: c, p: 0, w: 0, l: 0, t: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0, nrr: 0 }]));
    for (const f of SCHEDULE.filter((x) => x.stage === stage && (!group || x.group === group))) {
      const r = result(f.no);
      if (!r) continue;
      for (const inn of r.innings) {
        const other = r.innings.find((i) => i !== inn);
        const quota = r.overs * 6;
        /* all out counts as the full quota of overs */
        const faced = inn.wkts >= WICKETS ? quota : inn.balls;
        const me = rows.get(inn.team);
        if (!me) continue;
        me.p += 1;
        me.rf += inn.runs; me.bf += faced;
        if (other) { me.ra += other.runs; me.bb += other.wkts >= WICKETS ? quota : other.balls; }
        if (r.winner === inn.team) { me.w += 1; me.pts += 2; } else if (r.winner == null) { me.t += 1; me.pts += 1; } else me.l += 1;
      }
    }
    for (const row of rows.values()) row.nrr = (row.bf ? (row.rf * 6) / row.bf : 0) - (row.bb ? (row.ra * 6) / row.bb : 0);
    const h2h = (a, b) => {
      const f = SCHEDULE.find((x) => x.stage === stage && ((resolve(x.home) === a && resolve(x.away) === b) || (resolve(x.home) === b && resolve(x.away) === a)));
      const r = f && result(f.no);
      return r && r.winner ? (r.winner === a ? -1 : r.winner === b ? 1 : 0) : 0;
    };
    const seedOf = (c) => { const i = SEEDING.indexOf(c === "Q-B" ? resolve("Q-B") || c : c); return i < 0 ? 99 : i; };
    return [...rows.values()].sort((a, b) => b.pts - a.pts || b.w - a.w || b.nrr - a.nrr || h2h(a.code, b.code) || seedOf(a.code) - seedOf(b.code));
  }
  const groupCodes = (g) => (g === "A" ? GROUP_A : GROUP_B).map((c) => resolve(c) || c);
  function standings(stage) {
    if (stage === "Super Series") return table(stage, ["QF1", "QF2", "QF3"]);
    if (stage === "Group A" || stage === "Group B") {
      const t = tableFor(stage === "Group A" ? "A" : "B");
      return t;
    }
    if (stage === "Super 7") return table("Super 7", SLOTS.map((s) => resolve(s.code) || s.code));
    return [];
  }
  /* group tables: only that group's matches count */
  function tableFor(g) {
    return table("Group Stage", groupCodes(g), g === "A" ? "Group A" : "Group B");
  }

  /* the fourth-placed team with the better record: points, wins, net run rate */
  function wildcard() {
    const a = tableFor("A")[3], b = tableFor("B")[3];
    const seedOf = (c) => SEEDING.indexOf(c);
    return [a, b].sort((x, y) => y.pts - x.pts || y.w - x.w || y.nrr - x.nrr || seedOf(x.code) - seedOf(y.code))[0];
  }
  /* Super 7 slots: a seed that advanced keeps its slot; the unseeded qualifiers
     from its group take the open ones (the wildcard takes AB4 if open) */
  function slotTeams() { return cached("slots", computeSlots); }
  function computeSlots() {
    if (!stageDone("Group Stage")) return null;
    const A = tableFor("A").slice(0, 3).map((r) => r.code), B = tableFor("B").slice(0, 3).map((r) => r.code);
    const wc = wildcard().code;
    const advancing = [...A, ...B, wc];
    const out = {};
    for (const s of SLOTS) if (advancing.includes(s.seed)) out[s.code] = s.seed;
    const placed = new Set(Object.values(out));
    const open = () => SLOTS.filter((s) => !out[s.code]);
    const groupOf = (c) => (A.includes(c) ? "A" : B.includes(c) ? "B" : groupCodes("A").includes(c) ? "A" : "B");
    if (!placed.has(wc) && !out.AB4) { out.AB4 = wc; placed.add(wc); }
    for (const c of advancing) {
      if (placed.has(c)) continue;
      const s = open().find((x) => x.group === groupOf(c)) || open()[0];
      out[s.code] = c; placed.add(c);
    }
    return out;
  }
  /* a fixture side's team code, or null while it is still to be decided */
  function resolve(code) {
    if (!code) return null;
    if (SEEDING.includes(code)) return code;
    if (code === "Q-B") return stageDone("Super Series") ? table("Super Series", ["QF1", "QF2", "QF3"])[0].code : null;
    if (SLOTS.some((s) => s.code === code)) { const t = slotTeams(); return t ? t[code] : null; }
    if (/^S7-\d$/.test(code)) return stageDone("Super 7") ? table("Super 7", SLOTS.map((s) => slotTeams()[s.code]))[+code[3] - 1].code : null;
    if (code === "SF1" || code === "SF2") { const r = result(code === "SF1" ? 55 : 56); return r ? r.winner : null; }
    return null;
  }
  const label = (code) => ({ "Q-B": "Super Series winner", "S7-1": "Super 7 1st", "S7-2": "Super 7 2nd", "S7-3": "Super 7 3rd", "S7-4": "Super 7 4th", SF1: "Winner SF1", SF2: "Winner SF2" }[code]
    || (SLOTS.find((s) => s.code === code) ? `Slot ${code}` : code));

  function fixtures() {
    return SCHEDULE.map((f) => ({ ...f, homeTeam: resolve(f.home), awayTeam: resolve(f.away), homeLabel: label(f.home), awayLabel: label(f.away), result: result(f.no) }));
  }
  const involves = (f, code) => f.homeTeam === code || f.awayTeam === code;
  function nextUnplayed() { return fixtures().find((f) => !f.result) || null; }
  function nextUserFixture() {
    if (!state.team) return null;
    for (const f of fixtures()) {
      if (f.result) continue;
      if (involves(f, state.team)) return f;
      if (!f.homeTeam || !f.awayTeam) {
        /* undecided: is the user's team still in it? */
        if (eliminated()) return null;
      }
    }
    return null;
  }
  function eliminated() {
    const t = state.team;
    if (!t) return false;
    if (["QF1", "QF2", "QF3"].includes(t) && stageDone("Super Series") && resolve("Q-B") !== t) return true;
    const st = slotTeams();
    if (st && !Object.values(st).includes(t)) return true;
    if (stageDone("Super 7") && ![1, 2, 3, 4].some((i) => resolve(`S7-${i}`) === t)) return true;
    if (result(55) && result(56) && resolve("SF1") !== t && resolve("SF2") !== t) return true;
    return false;
  }

  /* ---------------------------------------------------------- simulation */
  function simulateFixture(no) {
    const f = fixtures().find((x) => x.no === no);
    if (!f || f.result || !f.homeTeam || !f.awayTeam) return null;
    const rng = mulberry32((state.seed + no * 7919) >>> 0);
    const teams = [makeTeam(toSquad(f.homeTeam)), makeTeam(toSquad(f.awayTeam))];
    const { match } = simulateMatch({ teams, overs: FULL_OVERS, wickets: WICKETS, format: "ODI", rng });
    knockoutTie(match, f);
    state.results[no] = compactResult(match, { overs: FULL_OVERS });
    save();
    return state.results[no];
  }
  /* a tied knockout goes to the side placed higher in the Super 7 (a super over stand-in) */
  function knockoutTie(match, f) {
    if (match.result.winner != null || (f.stage !== "Semi-Finals" && f.stage !== "Final")) return;
    const order = table("Super 7", SLOTS.map((s) => slotTeams()[s.code])).map((r) => r.code);
    const i = order.indexOf(f.homeTeam) <= order.indexOf(f.awayTeam) ? 0 : 1;
    match.result = { ...match.result, winner: i, by: "super over", text: `${match.teams[i].name} won the super over` };
  }
  /* simulate everything before the user's next match (or the rest, once they are out) */
  function simulateToUser() {
    let guard = 0;
    while (guard++ < 60) {
      const next = nextUnplayed();
      if (!next) break;
      if (state.team && involves(next, state.team)) break;
      if (!next.homeTeam || !next.awayTeam) break;
      simulateFixture(next.no);
    }
    return nextUserFixture();
  }
  function record(no, match, overs) {
    const f = fixtures().find((x) => x.no === no);
    if (f) knockoutTie(match, f);
    state.results[no] = compactResult(match, { played: true, overs });
    save();
  }

  /* --------------------------------------------------------------- stats */
  function stats() {
    const bat = new Map(), bowl = new Map(), best = [];
    for (const [no, r] of Object.entries(state.results)) {
      for (const inn of r.innings) {
        for (const [name, runs, balls, out] of inn.bat) {
          const s = bat.get(name) || { name, team: inn.team, runs: 0, balls: 0, outs: 0, inns: 0, high: 0 };
          s.runs += runs; s.balls += balls; s.outs += out; s.inns += 1; s.high = Math.max(s.high, runs);
          bat.set(name, s);
        }
        const bowlTeam = r.innings.find((i) => i !== inn)?.team || "";
        for (const [name, balls, runs, wkts] of inn.bowl) {
          const s = bowl.get(name) || { name, team: bowlTeam, balls: 0, runs: 0, wkts: 0 };
          s.balls += balls; s.runs += runs; s.wkts += wkts;
          bowl.set(name, s);
          best.push({ name, team: bowlTeam, wkts, runs, no: +no });
        }
      }
    }
    return {
      played: Object.keys(state.results).length,
      runs: [...bat.values()].sort((a, b) => b.runs - a.runs).slice(0, 10),
      wickets: [...bowl.values()].sort((a, b) => b.wkts - a.wkts || a.runs - b.runs).slice(0, 10),
      bestFigures: best.sort((a, b) => b.wkts - a.wkts || a.runs - b.runs).slice(0, 5)
    };
  }
  function champion() { const r = result(57); return r ? r.winner : null; }

  return {
    get state() { return state; },
    get team() { return state.team; },
    start(team) { if (state.team !== team) { state = fresh(team); save(); } },
    reset(team = state.team) { state = fresh(team); save(); },
    fixtures, resolve, label, standings, tableFor, wildcard, slotTeams, stageDone, result,
    nextUserFixture, simulateToUser, simulateFixture, record, eliminated, stats, champion,
    teamName: (code) => (SQUADS[toSquad(code)] ? SQUADS[toSquad(code)].name : label(code))
  };
}
export { SQUADS };
