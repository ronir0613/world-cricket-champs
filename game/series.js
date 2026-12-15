/* ==========================================================================
   Bilateral series: your country against another. One format (a Test, ODI
   or T20I series), two formats you pick, or a full tour of all three (Tests,
   then ODIs, then T20Is), each format with its own number of matches. Every
   match is played in 3D or simulated; each format's series score counts wins
   (a Test series also counts draws). A series is decided once one side can no
   longer be caught, and all its matches are still played (the dead rubbers
   count for the final score). A multi-format series also has an overall
   result: formats won by each side.

   createSeries({ store, seed }) -> the series in progress (one at a time,
   localStorage "wcc.series.v1", shared by the Play tile and Tournaments;
   version 1 saves, one format, are upgraded in place to version 2);
   seriesScore(results, a, b), seriesOutcome(...) and tourOutcome(...) are
   pure and tested on their own.
   ========================================================================== */
import { resolveTeam, teamInfo } from "./teams.js";
import { simulateMatch, mulberry32 } from "./match-sim.js";
import { compactResult, addDays, GROUNDS, addToCabinet, localStore } from "./competitions.js";

export const SERIES_FORMATS = {
  Test: { label: "Test", lengths: [1, 2, 3, 4, 5], fallback: 3, days: 5, oversPerDay: 90 },
  ODI: { label: "ODI", lengths: [1, 3, 5], fallback: 3, overs: 50 },
  T20: { label: "T20I", lengths: [1, 3, 5], fallback: 3, overs: 20 }
};
export const SERIES_SHAPES = {
  single: { label: "One format", count: 1 },
  two: { label: "Two formats", count: 2 },
  tour: { label: "Full tour", count: 3 }
};
export const FORMAT_ORDER = ["Test", "ODI", "T20"];
const GAP = { Test: 9, ODI: 3, T20: 2 };
const START = { Test: 10.5, ODI: 14, T20: 18 };

/* wins for each side, draws and ties so far */
export function seriesScore(results, a, b) {
  const s = { [a]: 0, [b]: 0, draws: 0, ties: 0, played: 0 };
  for (const r of results) {
    if (!r) continue;
    s.played += 1;
    if (r.winner === a) s[a] += 1;
    else if (r.winner === b) s[b] += 1;
    else if (r.by === "draw") s.draws += 1;
    else s.ties += 1;
  }
  return s;
}
/* where the series stands: { decided, over, winner (code | null), text } */
export function seriesOutcome(results, a, b, length, names = { [a]: a, [b]: b }) {
  const s = seriesScore(results, a, b);
  const left = length - s.played;
  const lead = s[a] - s[b];
  const over = left <= 0;
  const decided = over || Math.abs(lead) > left;
  const winner = lead > 0 ? a : lead < 0 ? b : null;
  const score = `${Math.max(s[a], s[b])}-${Math.min(s[a], s[b])}`;
  let text;
  if (over) text = winner ? `${names[winner]} win the series ${score}` : `Series drawn ${s[a]}-${s[b]}`;
  else if (decided) text = `${names[winner]} have won the series (${score}, ${left} to play)`;
  else text = s.played ? (winner ? `${names[winner]} lead ${score}` : `Series level ${s[a]}-${s[b]}`) : "The series is about to begin";
  return { decided, over, winner: decided ? winner : null, lead, left, text, score: s };
}

/* the overall result of a multi-format series from each format's outcome:
   { decided, over, winner, text, score: { a: formats won, b: ..., draws } } */
export function tourOutcome(legs, a, b, names = { [a]: a, [b]: b }, word = "tour") {
  const s = { [a]: 0, [b]: 0, draws: 0, ties: 0, played: 0 };
  let open = 0;
  for (const o of legs) {
    if (!o.decided) { open += 1; continue; }
    if (!o.over) open += 1;           /* decided but still playing: counted below, and it may not change */
    if (o.winner === a) s[a] += 1; else if (o.winner === b) s[b] += 1; else if (o.over) s.draws += 1;
    if (o.over) s.played += 1;
  }
  /* formats not yet decided could still go either way */
  const undecided = legs.filter((o) => !o.decided).length;
  const over = legs.every((o) => o.over);
  const lead = s[a] - s[b];
  const decided = over || Math.abs(lead) > undecided;
  const winner = lead > 0 ? a : lead < 0 ? b : null;
  const score = `${Math.max(s[a], s[b])}-${Math.min(s[a], s[b])}`;
  const started = legs.some((o) => o.score.played);
  let text;
  if (over) text = winner ? `${names[winner]} win the ${word} ${score}` : `The ${word} is shared ${s[a]}-${s[b]}`;
  else if (decided) text = `${names[winner]} have won the ${word} (${score})`;
  else if (!started) text = `The ${word} is about to begin`;
  else text = s[a] || s[b] ? (winner ? `${names[winner]} lead the ${word} ${score}` : `The ${word} is level ${s[a]}-${s[b]}`) : `The ${word} is under way`;
  return { decided, over, winner: decided ? winner : null, lead, left: open, text, score: s };
}

const KEY = "wcc.series.v1";
/* a version 1 save (one format) as a version 2 series with one leg */
export function migrateSeries(state) {
  if (!state || typeof state !== "object") return null;
  if (state.version === 2 && Array.isArray(state.legs) && state.legs.length) return state;
  if (state.version !== 1 || !SERIES_FORMATS[state.format]) return null;
  const { format, length, overs, days, oversPerDay, awarded, ...rest } = state;
  return { ...rest, version: 2, legs: [{ format, length, overs, days, oversPerDay }],
    awarded: awarded ? { [format]: true, overall: true } : {} };
}
function legFor(format, { length, overs, days, oversPerDay } = {}) {
  const F = SERIES_FORMATS[format];
  if (!F) throw new Error(`Unknown format ${format}`);
  const n = F.lengths.includes(Number(length)) ? Number(length) : F.fallback;
  return format === "Test"
    ? { format, length: n, overs: null, days: days || F.days, oversPerDay: oversPerDay || F.oversPerDay }
    : { format, length: n, overs: overs || F.overs, days: null, oversPerDay: null };
}
export function createSeries({ store = localStore(KEY), seed, cabinet } = {}) {
  let state = migrateSeries((store && store.get()) || null);
  const save = () => store && store.set(state);
  if (state && store && store.get() && store.get().version !== 2) save();

  /* start({ team, opponent, legs: [{ format, length, overs | days, oversPerDay }] }),
     or one format as before: start({ team, opponent, format, length, overs, ... }) */
  function start({ team, opponent, legs, format = "ODI", length, overs, days, oversPerDay, difficulty = "Medium", home = true, startDate = "2028-01-04" }) {
    if (!team || !opponent || team === opponent) throw new Error("Pick two different teams");
    const list = (legs && legs.length ? legs : [{ format, length, overs, days, oversPerDay }]).map((l) => legFor(l.format, l));
    if (new Set(list.map((l) => l.format)).size !== list.length) throw new Error("Each format once");
    list.sort((x, y) => FORMAT_ORDER.indexOf(x.format) - FORMAT_ORDER.indexOf(y.format));
    state = {
      version: 2, team, opponent, legs: list, difficulty, home,
      seed: seed ?? Math.floor(Math.random() * 2 ** 31), startDate, results: {}, awarded: {}
    };
    save();
    return state;
  }
  const multi = () => !!state && state.legs.length > 1;
  const word = () => (state && state.legs.length > 2 ? "tour" : "series");
  const names = () => ({ [state.team]: teamInfo(state.team).name, [state.opponent]: teamInfo(state.opponent).name });
  function fixtures() {
    if (!state) return [];
    const keys = Object.keys(GROUNDS);
    const out = [];
    let no = 0, date = state.startDate;
    state.legs.forEach((leg, li) => {
      if (li) date = addDays(date, 5);                     /* a few days between the formats */
      for (let i = 0; i < leg.length; i++) {
        no += 1;
        const v = keys[(no * 2 + state.seed) % keys.length];
        out.push({
          no, leg: li, format: leg.format, game: i + 1, label: `${ordinal(i + 1)} ${SERIES_FORMATS[leg.format].label}`,
          homeTeam: state.home ? state.team : state.opponent, awayTeam: state.home ? state.opponent : state.team,
          date, start: START[leg.format], venue: v, venueName: GROUNDS[v], result: state.results[no] || null
        });
        date = addDays(date, GAP[leg.format]);
      }
    });
    return out;
  }
  const results = () => (state ? fixtures().map((f) => f.result) : []);
  /* each format's own series: [{ format, label, length, outcome }] */
  function legs() {
    if (!state) return [];
    const all = fixtures(), n = names();
    return state.legs.map((leg, li) => ({
      ...leg, label: SERIES_FORMATS[leg.format].label,
      outcome: seriesOutcome(all.filter((f) => f.leg === li).map((f) => f.result), state.team, state.opponent, leg.length, n)
    }));
  }
  /* the overall result: one format's own outcome, or the tour's over its formats */
  function outcome() {
    if (!state) return null;
    const ls = legs();
    if (!multi()) return { ...ls[0].outcome, legs: ls, multi: false };
    const o = tourOutcome(ls.map((l) => l.outcome), state.team, state.opponent, names(), word());
    return { ...o, matches: seriesScore(results(), state.team, state.opponent), legs: ls, multi: true };
  }
  function next() { return fixtures().find((f) => !f.result) || null; }
  function matchOpts(forUser = true, f = next()) {
    const leg = state.legs[f ? f.leg : 0], F = SERIES_FORMATS[leg.format];
    if (leg.format === "Test") return { format: "Test", days: forUser ? leg.days : F.days, oversPerDay: forUser ? leg.oversPerDay : F.oversPerDay };
    return { format: leg.format, overs: forUser ? leg.overs : F.overs, superOver: leg.format === "T20" };
  }
  function simulateNext() {
    const f = next();
    if (!f) return null;
    const rng = mulberry32((state.seed + f.no * 104729) >>> 0);
    const o = matchOpts(false, f);
    const { match } = simulateMatch({ teams: [resolveTeam(f.homeTeam), resolveTeam(f.awayTeam)], wickets: 10, rng, ...o });
    state.results[f.no] = compactResult(match);
    finishUp();
    return state.results[f.no];
  }
  function record(no, match) {
    if (!state || state.results[no]) return;
    state.results[no] = compactResult(match, { played: true });
    finishUp();
  }
  function finishUp() {
    const opp = teamInfo(state.opponent).name, teamName = teamInfo(state.team).name;
    const awarded = (state.awarded ||= {});
    for (const l of legs()) {
      if (!l.outcome.over || awarded[l.format]) continue;
      awarded[l.format] = true;
      if (l.outcome.winner === state.team) {
        addToCabinet({ key: multi() ? `series:${state.seed}:${l.format}` : `series:${state.seed}`, title: `${l.label} series v ${opp}`, team: state.team,
          teamName, detail: l.outcome.text }, cabinet);
      }
    }
    const o = outcome();
    if (multi() && o.over && !awarded.overall) {
      awarded.overall = true;
      if (o.winner === state.team) {
        addToCabinet({ key: `tour:${state.seed}`, title: `${state.legs.length > 2 ? "Full tour" : state.legs.map((l) => SERIES_FORMATS[l.format].label).join(" and ") + " series"} v ${opp}`,
          team: state.team, teamName, detail: o.text }, cabinet);
      }
    }
    save();
  }
  /* a line for menus: { title, detail, status, next } (the Play tile and Tournaments) */
  function summary() {
    if (!state) return null;
    const o = outcome(), f = next();
    const detail = state.legs.map((l) => `${l.length} ${SERIES_FORMATS[l.format].label}${l.length > 1 ? "s" : ""}`).join(" · ");
    return { title: `${teamInfo(state.team).name} v ${teamInfo(state.opponent).name}`, detail, status: o.text, over: o.over,
      next: f ? `${f.label} · ${f.venueName}` : null, kind: multi() ? (state.legs.length > 2 ? "Full tour" : "Two-format series") : `${SERIES_FORMATS[state.legs[0].format].label} series` };
  }
  return {
    get state() { return state; },
    get active() { return !!state; },
    get multi() { return multi(); },
    start, fixtures, legs, outcome, next, simulateNext, record, matchOpts, summary,
    abandon() { state = null; if (store) store.set(null); }
  };
}
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
