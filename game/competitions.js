/* ==========================================================================
   Competitions: ICC events, other major tournaments and the T20 leagues,
   built from one generic structure (the CWC27 season, game/cwc-season.js,
   is the hand-made one; this is the general form of it).

   A competition is a list of stages:
     { id, name, type: "groups", groups: { A: [refs], B: [...] }, rounds, advance }
     { id, name, type: "knockout", ties: [[home, away, label], ...] }
   A side is a team code, or a reference resolved as results come in:
     "group:A:2"   second in group A of stage "group" (a league stage has one
                   group, ""), "semis:1:W" / "semis:1:L" the winner / loser
     of the stage's first tie.
   Points: win 2, tie 1, loss 0. Order: points, wins, net run rate, head to
   head, the seeding (the order teams are listed in).

   createCompetition(id, { store, seed }) -> the competition and its save
   (localStorage "wcc.comp.<id>.v1"; store: { get, set } for tests).
   Each one remembers your team and the length of the matches you play.
   ========================================================================== */
import { resolveTeam, teamInfo, leagueTeams, NATION_CODES } from "./teams.js";
import { simulateMatch, mulberry32 } from "./match-sim.js";
import { runRate } from "./match-rules.js";

/* the CWC27 grounds the 3D match can draw (game/grounds.js) */
export const GROUNDS = {
  johannesburg: "The Wanderers Stadium, Johannesburg", "cape-town": "Newlands, Cape Town", durban: "Kingsmead, Durban",
  centurion: "SuperSport Park, Centurion", harare: "Harare Sports Club, Harare", bulawayo: "Queens Sports Club, Bulawayo",
  windhoek: "Wanderers Cricket Ground, Windhoek"
};
const GROUND_KEYS = Object.keys(GROUNDS);

const semis = (stage, a, b, c, d) => ({ id: "semis", name: "Semi-finals", type: "knockout", ties: [[`${stage}:${a}`, `${stage}:${b}`, "Semi-final 1"], [`${stage}:${c}`, `${stage}:${d}`, "Semi-final 2"]] });
const final = (from = "semis") => ({ id: "final", name: "Final", type: "knockout", ties: [[`${from}:1:W`, `${from}:2:W`, "Final"]] });

export const COMPETITIONS = {
  "odi-wc": {
    name: "ODI World Cup", short: "ODI WC", kind: "icc", format: "ODI", overs: 50, start: "2027-10-08",
    blurb: "Ten teams play each other once. The top four go through to the semi-finals.",
    teams: ["IND", "AUS", "ENG", "SA", "NZ", "PAK", "SL", "AFG", "BAN", "ZIM"],
    stages: [{ id: "league", name: "League stage", type: "groups", groups: { "": ["IND", "AUS", "ENG", "SA", "NZ", "PAK", "SL", "AFG", "BAN", "ZIM"] }, rounds: 1, advance: 4 },
      semis("league:", 1, 4, 2, 3), final()]
  },
  "t20-wc": {
    name: "T20 World Cup", short: "T20 WC", kind: "icc", format: "T20", overs: 20, start: "2028-02-10",
    blurb: "Twelve teams in two groups of six. The top two in each group reach the semi-finals.",
    teams: ["IND", "AUS", "ENG", "SA", "NZ", "PAK", "SL", "AFG", "BAN", "ZIM", "QF1", "Q-A"],
    stages: [{ id: "group", name: "Group stage", type: "groups", groups: { A: ["IND", "ENG", "NZ", "AFG", "ZIM", "QF1"], B: ["AUS", "SA", "PAK", "SL", "BAN", "Q-A"] }, rounds: 1, advance: 2 },
      semis("group", "A:1", "B:2", "B:1", "A:2"), final()]
  },
  "champions-trophy": {
    name: "Champions Trophy", short: "CT", kind: "icc", format: "ODI", overs: 50, start: "2028-06-01",
    blurb: "The top eight one-day sides in two groups of four. Two from each group reach the semi-finals.",
    teams: ["IND", "AUS", "ENG", "SA", "NZ", "PAK", "AFG", "BAN"],
    stages: [{ id: "group", name: "Group stage", type: "groups", groups: { A: ["IND", "PAK", "NZ", "BAN"], B: ["AUS", "ENG", "SA", "AFG"] }, rounds: 1, advance: 2 },
      semis("group", "A:1", "B:2", "B:1", "A:2"), final()]
  },
  "wtc-final": {
    name: "World Test Championship Final", short: "WTC Final", kind: "icc", format: "Test", days: 5, oversPerDay: 90, start: "2029-06-11",
    blurb: "One five-day Test for the title. A draw means the two finalists share it.",
    teams: ["IND", "AUS", "ENG", "SA", "NZ", "PAK", "SL", "BAN", "ZIM", "AFG"], pickOpponent: true, sharedOnDraw: true,
    stages: [{ id: "final", name: "Final", type: "knockout", ties: [["T1", "T2", "Final"]] }]
  },
  "asia-cup": {
    name: "Asia Cup", short: "Asia Cup", kind: "major", format: "T20", overs: 20, start: "2027-09-04",
    blurb: "Two groups of three, then a Super Four where everyone plays everyone. The top two meet in the final.",
    teams: ["IND", "PAK", "SL", "BAN", "AFG", "Q-A"],
    stages: [{ id: "group", name: "Group stage", type: "groups", groups: { A: ["IND", "PAK", "Q-A"], B: ["SL", "BAN", "AFG"] }, rounds: 1, advance: 2 },
      { id: "super4", name: "Super Four", type: "groups", groups: { "": ["group:A:1", "group:A:2", "group:B:1", "group:B:2"] }, rounds: 1, advance: 2 },
      { id: "final", name: "Final", type: "knockout", ties: [["super4::1", "super4::2", "Final"]] }]
  },
  "tri-series": {
    name: "Tri-Nation Series", short: "Tri-Series", kind: "major", format: "ODI", overs: 50, start: "2028-01-12",
    blurb: "Three nations play each other twice. The top two meet in the final.",
    teams: ["SA", "AUS", "NZ"],
    stages: [{ id: "league", name: "League", type: "groups", groups: { "": ["SA", "AUS", "NZ"] }, rounds: 2, advance: 2 },
      { id: "final", name: "Final", type: "knockout", ties: [["league::1", "league::2", "Final"]] }]
  },
  ptl: {
    name: "Premier Twenty League", short: "PTL", kind: "league", format: "T20", overs: 20, start: "2028-03-22",
    blurb: "Eight franchises play each other home and away. The top four go to the play-offs, where first and second get two chances.",
    teams: leagueTeams("PTL"),
    stages: [{ id: "league", name: "League", type: "groups", groups: { "": leagueTeams("PTL") }, rounds: 2, advance: 4 },
      { id: "playoffs", name: "Play-offs", type: "knockout", ties: [["league::1", "league::2", "Qualifier 1"], ["league::3", "league::4", "Eliminator"], ["playoffs:1:L", "playoffs:2:W", "Qualifier 2"]] },
      { id: "final", name: "Final", type: "knockout", ties: [["playoffs:1:W", "playoffs:3:W", "Final"]] }]
  },
  ctc: {
    name: "Continental T20 Cup", short: "CTC", kind: "league", format: "T20", overs: 20, start: "2028-11-20",
    blurb: "Six franchises play each other home and away. The top four go to the semi-finals.",
    teams: leagueTeams("CTC"),
    stages: [{ id: "league", name: "League", type: "groups", groups: { "": leagueTeams("CTC") }, rounds: 2, advance: 4 },
      semis("league:", 1, 4, 2, 3), final()]
  }
};
export const COMPETITION_IDS = Object.keys(COMPETITIONS);
export const KINDS = { icc: "ICC events", major: "Major tournaments", league: "T20 leagues" };

/* ------------------------------------------------------------ schedule */
export function roundRobin(codes) {
  const rot = [...codes];
  if (rot.length % 2) rot.push(null);
  const rounds = [];
  for (let r = 0; r < rot.length - 1; r++) {
    const games = [];
    for (let i = 0; i < rot.length / 2; i++) {
      const a = rot[i], b = rot[rot.length - 1 - i];
      if (a && b) games.push(r % 2 ? [b, a] : [a, b]);
    }
    rounds.push(games);
    rot.splice(1, 0, rot.pop());
  }
  return rounds;
}
export function addDays(iso, n) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const START_HOUR = { T20: [14, 18], ODI: [10, 14], Test: [10.5, 10.5] };

/* every fixture: { no, stage, stageName, group, round, label, home, away, date, start, venue } */
export function buildFixtures(def, sides = {}) {
  const list = [];
  let day = 0;
  const len = def.format === "Test" ? 5 : 1;
  const sub = (ref) => sides[ref] || ref;
  for (const stage of def.stages) {
    if (stage.type === "groups") {
      const names = Object.keys(stage.groups);
      const byGroup = names.map((g) => {
        const rr = roundRobin(stage.groups[g].map(sub));
        const all = [];
        for (let leg = 0; leg < (stage.rounds || 1); leg++) rr.forEach((games, r) => all.push(games.map(([a, b]) => ({ g, round: leg * rr.length + r + 1, home: leg % 2 ? b : a, away: leg % 2 ? a : b }))));
        return all;
      });
      const rounds = Math.max(...byGroup.map((x) => x.length));
      let slot = 0;
      for (let r = 0; r < rounds; r++) {
        for (const groupRounds of byGroup) for (const f of groupRounds[r] || []) {
          list.push({ stage: stage.id, stageName: stage.name, group: f.g, round: f.round, label: `${stage.name}${f.g ? ` · Group ${f.g}` : ""} · Round ${f.round}`,
            home: f.home, away: f.away, date: def.start ? addDays(def.start, day) : null, start: START_HOUR[def.format][slot % 2] });
          slot++;
          if (slot % 2 === 0) day += len;
        }
      }
      if (slot % 2) day += len;
      day += 1;
    } else {
      stage.ties.forEach(([home, away, label], i) => {
        list.push({ stage: stage.id, stageName: stage.name, group: null, round: i + 1, label: label || `${stage.name} ${i + 1}`,
          home: sub(home), away: sub(away), date: def.start ? addDays(def.start, day) : null, start: START_HOUR[def.format][1] });
        day += len;
      });
      day += 1;
    }
  }
  return list.map((f, i) => ({ no: i + 1, ...f, venue: GROUND_KEYS[(i * 3) % GROUND_KEYS.length] }));
}

/* ------------------------------------------------------------- results */
/* the parts of a finished match a competition keeps */
export function compactResult(match, { played = false } = {}) {
  const codes = match.teams.map((t) => t.code);
  const res = match.result || {};
  return {
    winner: res.winner == null ? null : codes[res.winner], by: res.by || "tie", margin: res.margin || 0, text: res.text || "",
    format: match.format, overs: match.test ? null : match.overs, played,
    innings: match.innings.filter((inn) => !inn.super).map((inn) => ({
      team: codes[inn.bat], runs: inn.runs, wkts: inn.wkts, balls: inn.legal, declared: inn.declared ? 1 : 0,
      bat: inn.batters.filter((b) => b.balls || b.dismissal).map((b) => [b.name, b.runs, b.balls, b.dismissal ? 1 : 0]),
      bowl: inn.bowling.filter((b) => b.balls).map((b) => [b.name, b.balls, b.runs, b.wkts])
    }))
  };
}
const WICKETS = 10;
/* a points table from compact results: [{ code, p, w, l, t, pts, nrr }] */
export function pointsTable(codes, results, { h2h = () => 0 } = {}) {
  const rows = new Map(codes.map((c) => [c, { code: c, p: 0, w: 0, l: 0, t: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0, nrr: 0 }]));
  for (const r of results) {
    if (!r) continue;
    const teamsIn = [...new Set(r.innings.map((i) => i.team))];
    for (const code of teamsIn) {
      const me = rows.get(code);
      if (!me) continue;
      me.p += 1;
      if (r.winner === code) { me.w += 1; me.pts += 2; } else if (r.winner == null) { me.t += 1; me.pts += 1; } else me.l += 1;
      if (r.format === "Test") continue;
      const quota = (r.overs || 20) * 6;
      for (const inn of r.innings) {
        const faced = inn.wkts >= WICKETS ? quota : inn.balls;
        if (inn.team === code) { me.rf += inn.runs; me.bf += faced; } else { me.ra += inn.runs; me.bb += faced; }
      }
    }
  }
  for (const row of rows.values()) row.nrr = +(runRate(row.rf, row.bf) - runRate(row.ra, row.bb)).toFixed(3);
  return [...rows.values()].sort((a, b) => b.pts - a.pts || b.w - a.w || b.nrr - a.nrr || h2h(a.code, b.code) || codes.indexOf(a.code) - codes.indexOf(b.code));
}

/* run scorers and wicket takers from compact results */
export function statsFrom(results) {
  const bat = new Map(), bowl = new Map();
  for (const r of results) {
    if (!r) continue;
    for (const inn of r.innings) {
      for (const [name, runs, balls, out] of inn.bat) {
        const s = bat.get(name) || { name, team: inn.team, runs: 0, balls: 0, outs: 0, inns: 0, high: 0 };
        s.runs += runs; s.balls += balls; s.outs += out; s.inns += 1; s.high = Math.max(s.high, runs);
        bat.set(name, s);
      }
      const bowlTeam = (r.innings.find((i) => i.team !== inn.team) || {}).team || "";
      for (const [name, balls, runs, wkts] of inn.bowl) {
        const s = bowl.get(name) || { name, team: bowlTeam, balls: 0, runs: 0, wkts: 0 };
        s.balls += balls; s.runs += runs; s.wkts += wkts;
        bowl.set(name, s);
      }
    }
  }
  return {
    runs: [...bat.values()].sort((a, b) => b.runs - a.runs).slice(0, 10),
    wickets: [...bowl.values()].sort((a, b) => b.wkts - a.wkts || a.runs - b.runs).slice(0, 10)
  };
}

/* ------------------------------------------------- the trophy cabinet */
const CABINET_KEY = "wcc.cabinet.v1";
export function readCabinet(store = localStore(CABINET_KEY)) { return (store && store.get()) || []; }
export function addToCabinet(entry, store = localStore(CABINET_KEY)) {
  if (!store) return;
  const list = readCabinet(store);
  if (list.some((x) => x.key === entry.key)) return;
  list.unshift({ ...entry, at: Date.now() });
  store.set(list.slice(0, 60));
}
export function localStore(key) {
  if (typeof localStorage === "undefined") return null;
  return {
    get() { try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; } },
    set(v) { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch (_) { /* private mode */ } }
  };
}

/* ---------------------------------------------------------- the season */
export function createCompetition(id, { store = localStore(`wcc.comp.${id}.v1`), seed, cabinet } = {}) {
  const def = COMPETITIONS[id];
  if (!def) throw new Error(`Unknown competition ${id}`);
  let state = (store && store.get()) || null;
  if (!state || state.version !== 1) state = fresh(null);
  function fresh(team, opts = {}) {
    return { version: 1, id, team, opponent: opts.opponent || null, seed: seed ?? Math.floor(Math.random() * 2 ** 31), results: {},
      overs: opts.overs || null, days: opts.days || null, oversPerDay: opts.oversPerDay || null, difficulty: opts.difficulty || "Medium", awarded: false };
  }
  const save = () => store && store.set(state);
  let schedule = null;
  function fixturesRaw() {
    if (!schedule) {
      const sides = def.pickOpponent ? { T1: state.team || "T1", T2: state.opponent || "T2" } : {};
      schedule = buildFixtures(def, sides);
    }
    return schedule;
  }
  const result = (no) => state.results[no] || null;
  const stageOf = (sid) => def.stages.find((s) => s.id === sid);
  const stageFixtures = (sid, group) => fixturesRaw().filter((f) => f.stage === sid && (group == null || f.group === group));
  const stageDone = (sid) => stageFixtures(sid).every((f) => result(f.no));

  /* a group's table: its teams (resolved) and its played matches */
  function table(sid, group = "") {
    const stage = stageOf(sid);
    const codes = stage.groups[group].map((ref) => resolve(ref) || ref);
    const fx = stageFixtures(sid, group);
    const h2h = (a, b) => {
      const f = fx.find((x) => result(x.no) && [resolve(x.home), resolve(x.away)].includes(a) && [resolve(x.home), resolve(x.away)].includes(b));
      const r = f && result(f.no);
      return r && r.winner ? (r.winner === a ? -1 : r.winner === b ? 1 : 0) : 0;
    };
    return pointsTable(codes, fx.map((f) => result(f.no)), { h2h });
  }
  function resolve(ref) {
    if (!ref) return null;
    if (ref === "T1") return state.team || null;
    if (ref === "T2") return state.opponent || null;
    const parts = String(ref).split(":");
    if (parts.length === 1) return ref;
    const [sid, a, b] = parts;
    const stage = stageOf(sid);
    if (!stage) return ref;
    if (stage.type === "groups") {
      if (!stageFixtures(sid, a).every((f) => result(f.no))) return null;
      const row = table(sid, a)[+b - 1];
      return row ? row.code : null;
    }
    const f = stageFixtures(sid)[+a - 1];
    const r = f && result(f.no);
    if (!r) return null;
    const home = resolve(f.home), away = resolve(f.away);
    const winner = r.winner || tieBreakWinner(f, home, away);
    return b === "W" ? winner : winner === home ? away : home;
  }
  /* a knockout that ends level (a drawn Test final shares the title; a tie
     not settled by a super over goes to the higher seed) */
  function tieBreakWinner(f, home, away) {
    const order = def.teams;
    return order.indexOf(home) <= order.indexOf(away) ? home : away;
  }
  const label = (ref) => {
    const parts = String(ref).split(":");
    if (ref === "T1") return "Your team";
    if (ref === "T2") return "Opponent";
    if (parts.length === 1) return teamInfo(ref).name;
    const [sid, a, b] = parts;
    const stage = stageOf(sid);
    if (stage && stage.type === "groups") return `${["", "1st", "2nd", "3rd", "4th", "5th", "6th"][+b] || b + "th"}${a ? ` Group ${a}` : ` ${stage.name}`}`;
    const f = stageFixtures(sid)[+a - 1];
    return `${b === "W" ? "Winner" : "Loser"} ${f ? f.label : sid}`;
  };
  function fixtures() {
    return fixturesRaw().map((f) => ({ ...f, homeTeam: resolve(f.home), awayTeam: resolve(f.away), homeLabel: label(f.home), awayLabel: label(f.away), result: result(f.no), venueName: GROUNDS[f.venue] }));
  }
  const involves = (f, code) => f.homeTeam === code || f.awayTeam === code;

  /* can the team still end up in this side of a fixture? */
  function canReach(ref, team, seen = 0) {
    if (seen > 20) return false;
    const code = resolve(ref);
    if (code) return code === team;
    const parts = String(ref).split(":");
    if (parts.length === 1) return ref === team;
    const [sid, a] = parts;
    const stage = stageOf(sid);
    if (stage.type === "groups") return stageFixtures(sid, a).some((f) => canReach(f.home, team, seen + 1) || canReach(f.away, team, seen + 1));
    const f = stageFixtures(sid)[+a - 1];
    return !!f && (canReach(f.home, team, seen + 1) || canReach(f.away, team, seen + 1));
  }
  function champion() {
    const last = fixturesRaw()[fixturesRaw().length - 1];
    const r = result(last.no);
    if (!r) return null;
    const home = resolve(last.home), away = resolve(last.away);
    if (!r.winner && def.sharedOnDraw && r.by === "draw") return { codes: [home, away], shared: true, text: `${teamInfo(home).name} and ${teamInfo(away).name} share the title` };
    const w = r.winner || tieBreakWinner(last, home, away);
    return { codes: [w], shared: false, text: `${teamInfo(w).name} are the champions` };
  }
  function eliminated(team = state.team) {
    if (!team) return false;
    const c = champion();
    if (c) return !c.codes.includes(team);
    return !fixturesRaw().some((f) => !result(f.no) && (canReach(f.home, team) || canReach(f.away, team)));
  }
  function nextUnplayed() { return fixtures().find((f) => !f.result) || null; }
  function nextUserFixture() {
    if (!state.team || eliminated()) return null;
    return fixtures().find((f) => !f.result && involves(f, state.team) && f.homeTeam && f.awayTeam) || null;
  }

  /* ------------------------------------------------------ simulation */
  function matchOpts(f, forUser) {
    const knockout = stageOf(f.stage).type === "knockout";
    if (def.format === "Test") {
      return { format: "Test", days: forUser && state.days ? state.days : def.days, oversPerDay: forUser && state.oversPerDay ? state.oversPerDay : def.oversPerDay, knockout };
    }
    return { format: def.format, overs: forUser && state.overs ? state.overs : def.overs, knockout, superOver: def.format === "T20" || knockout };
  }
  function simulateFixture(no) {
    const f = fixtures().find((x) => x.no === no);
    if (!f || f.result || !f.homeTeam || !f.awayTeam) return null;
    const rng = mulberry32((state.seed + no * 7919) >>> 0);
    const o = matchOpts(f, false);
    const teams = [resolveTeam(f.homeTeam), resolveTeam(f.awayTeam)];
    const { match } = simulateMatch({ teams, overs: o.overs, days: o.days, oversPerDay: o.oversPerDay, format: o.format, superOver: o.superOver, wickets: 10, rng });
    state.results[no] = compactResult(match);
    finishUp();
    return state.results[no];
  }
  /* simulate everything before the user's next match (or the rest, once they are out) */
  function simulateToUser({ includeUser = false } = {}) {
    let guard = 0;
    while (guard++ < 200) {
      const next = nextUnplayed();
      if (!next) break;
      if (!includeUser && state.team && involves(next, state.team)) break;
      if (!next.homeTeam || !next.awayTeam) break;
      simulateFixture(next.no);
    }
    return nextUserFixture();
  }
  /* a match the user played in 3D */
  function record(no, match) {
    state.results[no] = compactResult(match, { played: true });
    finishUp();
  }
  function finishUp() {
    const c = champion();
    if (c && !state.awarded) {
      state.awarded = true;
      if (state.team && c.codes.includes(state.team)) {
        addToCabinet({ key: `${id}:${state.seed}`, title: def.name, team: state.team, teamName: teamInfo(state.team).name, shared: c.shared }, cabinet);
      }
    }
    save();
  }

  return {
    id, def,
    get state() { return state; },
    get team() { return state.team; },
    get started() { return !!state.team; },
    start(team, opts = {}) { state = fresh(team, opts); schedule = null; save(); },
    reset() { state = fresh(null); schedule = null; save(); },
    abandon() { state = fresh(null); schedule = null; if (store) store.set(null); },
    fixtures, resolve, label, table, stageDone, result, champion, eliminated, matchOpts,
    nextUserFixture, nextUnplayed, simulateFixture, simulateToUser, record,
    stats: () => statsFrom(Object.values(state.results)),
    played: () => Object.keys(state.results).length,
    total: () => fixturesRaw().length,
    teamName: (code) => teamInfo(code).name
  };
}

/* the national sides to pick from in a setup (all teams for a league) */
export function pickableTeams(id) {
  const def = COMPETITIONS[id];
  return def.teams.filter((c) => def.kind === "league" || NATION_CODES.includes(c) || c.startsWith("Q"));
}
