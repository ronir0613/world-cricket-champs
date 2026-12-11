/* ==========================================================================
   Bilateral series: your country against another, in one format, over a
   chosen number of matches. Every match is played in 3D or simulated; the
   series score counts wins (a Test series also counts draws). A series is
   decided once one side can no longer be caught, and all its matches are
   still played (the dead rubbers count for the final score).

   createSeries({ store, seed }) -> the series in progress (one at a time,
   localStorage "wcc.series.v1"); seriesScore(results, a, b) and
   seriesOutcome(...) are pure and tested on their own.
   ========================================================================== */
import { resolveTeam, teamInfo } from "./teams.js";
import { simulateMatch, mulberry32 } from "./match-sim.js";
import { compactResult, addDays, GROUNDS, addToCabinet, localStore } from "./competitions.js";

export const SERIES_FORMATS = {
  Test: { label: "Test", lengths: [1, 2, 3, 4, 5], fallback: 3, days: 5, oversPerDay: 90 },
  ODI: { label: "ODI", lengths: [1, 3, 5], fallback: 3, overs: 50 },
  T20: { label: "T20I", lengths: [1, 3, 5], fallback: 3, overs: 20 }
};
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

const KEY = "wcc.series.v1";
export function createSeries({ store = localStore(KEY), seed, cabinet } = {}) {
  let state = (store && store.get()) || null;
  if (!state || state.version !== 1) state = null;
  const save = () => store && store.set(state);

  function start({ team, opponent, format = "ODI", length, overs, days, oversPerDay, difficulty = "Medium", home = true, startDate = "2028-01-04" }) {
    const F = SERIES_FORMATS[format];
    if (!F) throw new Error(`Unknown format ${format}`);
    if (!team || !opponent || team === opponent) throw new Error("Pick two different teams");
    const n = F.lengths.includes(length) ? length : F.fallback;
    state = {
      version: 1, team, opponent, format, length: n, difficulty, home,
      overs: format === "Test" ? null : overs || F.overs, days: format === "Test" ? days || F.days : null, oversPerDay: format === "Test" ? oversPerDay || F.oversPerDay : null,
      seed: seed ?? Math.floor(Math.random() * 2 ** 31), startDate, results: {}, awarded: false
    };
    save();
    return state;
  }
  function fixtures() {
    if (!state) return [];
    const keys = Object.keys(GROUNDS);
    return Array.from({ length: state.length }, (_, i) => {
      const no = i + 1;
      return {
        no, label: `${ordinal(no)} ${SERIES_FORMATS[state.format].label}`,
        homeTeam: state.home ? state.team : state.opponent, awayTeam: state.home ? state.opponent : state.team,
        date: addDays(state.startDate, i * GAP[state.format]), start: START[state.format], venue: keys[(i * 2 + state.seed) % keys.length],
        venueName: GROUNDS[keys[(i * 2 + state.seed) % keys.length]], result: state.results[no] || null
      };
    });
  }
  const results = () => (state ? fixtures().map((f) => f.result) : []);
  function outcome() {
    if (!state) return null;
    const names = { [state.team]: teamInfo(state.team).name, [state.opponent]: teamInfo(state.opponent).name };
    return seriesOutcome(results(), state.team, state.opponent, state.length, names);
  }
  function next() { return fixtures().find((f) => !f.result) || null; }
  function matchOpts(forUser = true) {
    if (state.format === "Test") return { format: "Test", days: forUser ? state.days : SERIES_FORMATS.Test.days, oversPerDay: forUser ? state.oversPerDay : SERIES_FORMATS.Test.oversPerDay };
    return { format: state.format, overs: forUser ? state.overs : SERIES_FORMATS[state.format].overs, superOver: state.format === "T20" };
  }
  function simulateNext() {
    const f = next();
    if (!f) return null;
    const rng = mulberry32((state.seed + f.no * 104729) >>> 0);
    const o = matchOpts(false);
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
    const o = outcome();
    if (o.over && !state.awarded) {
      state.awarded = true;
      if (o.winner === state.team) {
        addToCabinet({ key: `series:${state.seed}`, title: `${SERIES_FORMATS[state.format].label} series v ${teamInfo(state.opponent).name}`, team: state.team,
          teamName: teamInfo(state.team).name, detail: o.text }, cabinet);
      }
    }
    save();
  }
  return {
    get state() { return state; },
    get active() { return !!state; },
    start, fixtures, outcome, next, simulateNext, record, matchOpts,
    abandon() { state = null; if (store) store.set(null); }
  };
}
const ordinal = (n) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
