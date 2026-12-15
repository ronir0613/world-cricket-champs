/* Tournaments, leagues and bilateral series (game/competitions.js,
   game/series.js, game/teams.js): points tables, NRR, progression to a
   champion, the trophy cabinet and series scores. Run: node --test tests/ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { COMPETITIONS, COMPETITION_IDS, createCompetition, pointsTable, buildFixtures, roundRobin, compactResult, pickableTeams } from "../game/competitions.js";
import { createSeries, seriesScore, seriesOutcome, tourOutcome, migrateSeries } from "../game/series.js";
import { resolveTeam, leagueTeams, teamInfo, whitesKit, LEAGUES } from "../game/teams.js";
import { simulateMatch, mulberry32 } from "../game/match-sim.js";

const mem = () => { let v = null; return { get: () => v, set: (x) => { v = x; } }; };
const inn = (team, runs, wkts, balls) => ({ team, runs, wkts, balls, bat: [], bowl: [] });
const res = (winner, a, b, by = "runs") => ({ winner, by, format: "T20", overs: 20, innings: [a, b], text: "" });

test("a points table: 2 for a win, 1 for a tie, then wins and net run rate", () => {
  const results = [
    res("A", inn("A", 180, 5, 120), inn("B", 150, 8, 120)),
    res("C", inn("B", 140, 10, 100), inn("C", 141, 2, 90), "wickets"),
    res(null, inn("A", 160, 6, 120), inn("C", 160, 7, 120), "tie")
  ];
  const t = pointsTable(["A", "B", "C"], results);
  assert.deepEqual(t.map((r) => r.code), ["C", "A", "B"], "C and A level on points and wins: C ahead on NRR (+1.10 v +0.75)");
  assert.deepEqual([t[1].p, t[1].w, t[1].t, t[1].pts], [2, 1, 1, 3]);
  assert.equal(t[0].pts, 3);
  assert.equal(t[2].pts, 0);
  /* B were all out in 16.4 overs: NRR counts the full 20 */
  const b = t.find((r) => r.code === "B");
  const expected = (150 + 140) / ((120 + 120) / 6) - (180 + 141) / ((120 + 90) / 6);
  assert.equal(b.nrr, +expected.toFixed(3));
  assert.ok(t[0].nrr > t[1].nrr, "sorted by NRR");
});

test("a round robin meets everyone once", () => {
  const rr = roundRobin(["A", "B", "C", "D", "E"]);
  const pairs = rr.flat().map(([a, b]) => [a, b].sort().join());
  assert.equal(pairs.length, 10);
  assert.equal(new Set(pairs).size, 10);
  const def = COMPETITIONS.ptl;
  assert.equal(buildFixtures(def).length, 8 * 7 + 4, "home and away, then the play-offs and final");
});

test("league franchises are drafted XIs with made-up names", () => {
  const codes = leagueTeams("PTL");
  assert.equal(codes.length, 8);
  const seen = new Set();
  for (const code of codes) {
    const t = resolveTeam(code);
    assert.equal(t.players.length, 11);
    assert.ok(t.name && !/IPL|Indian Premier|Big Bash|Mumbai|Chennai/i.test(t.name));
    for (const p of t.players) { assert.ok(!seen.has(p), `${p} plays for one franchise`); seen.add(p); }
    assert.ok(teamInfo(code).colour);
  }
  assert.ok(LEAGUES.CTC);
  const w = whitesKit({ shirt: "#123456", helmet: "#654321" });
  assert.equal(w.shirt.toLowerCase(), "#f4f2ea");
  assert.equal(w.helmet, "#654321");
});

test("every competition runs to a champion", () => {
  for (const id of COMPETITION_IDS) {
    const c = createCompetition(id, { store: mem(), seed: 11, cabinet: mem() });
    const teams = pickableTeams(id);
    c.start(teams[0], { opponent: c.def.pickOpponent ? teams[1] : null });
    c.simulateToUser({ includeUser: true });
    const ch = c.champion();
    assert.ok(ch, `${id} has a champion`);
    assert.equal(c.played(), c.total(), `${id} played every match`);
    assert.ok(ch.codes.every((code) => c.def.teams.includes(code) || code === teams[1]));
  }
});

test("knockouts are filled from the table: semi-final 1 is first v fourth", () => {
  const c = createCompetition("odi-wc", { store: mem(), seed: 4, cabinet: mem() });
  c.start("IND");
  const league = c.fixtures().filter((f) => f.stage === "league");
  for (const f of league) c.simulateFixture(f.no);
  const table = c.table("league", "");
  const semi = c.fixtures().find((f) => f.stage !== "league");
  assert.equal(semi.homeTeam, table[0].code);
  assert.equal(semi.awayTeam, table[3].code);
});

test("your matches wait for you, and a 3D result is recorded", () => {
  const cabinet = mem();
  const c = createCompetition("tri-series", { store: mem(), seed: 9, cabinet });
  c.start("SA", { overs: 10 });
  const f = c.simulateToUser();
  assert.ok(f);
  assert.ok([f.homeTeam, f.awayTeam].includes("SA"));
  const opts = c.matchOpts(f, true);
  assert.equal(opts.overs, 10, "your own matches at the length you picked");
  const { match } = simulateMatch({ teams: [resolveTeam(f.homeTeam), resolveTeam(f.awayTeam)], overs: 10, wickets: 10, rng: mulberry32(1) });
  c.record(f.no, match);
  assert.equal(c.result(f.no).played, true);
  assert.equal(c.played(), f.no);
});

test("a drawn WTC final shares the title", () => {
  const c = createCompetition("wtc-final", { store: mem(), seed: 2, cabinet: mem() });
  c.start("IND", { opponent: "AUS" });
  const f = c.fixtures()[0];
  assert.deepEqual([f.homeTeam, f.awayTeam], ["IND", "AUS"]);
  const m = { teams: [{ code: "IND" }, { code: "AUS" }], result: { winner: null, by: "draw", text: "Match drawn" }, format: "Test", test: true, innings: [] };
  c.record(f.no, m);
  const ch = c.champion();
  assert.equal(ch.shared, true);
  assert.deepEqual(ch.codes.sort(), ["AUS", "IND"]);
});

test("winning a title puts it in the cabinet once", () => {
  const cabinet = mem();
  for (let seed = 1; seed < 40; seed++) {
    const c = createCompetition("tri-series", { store: mem(), seed, cabinet });
    c.start("AUS");
    c.simulateToUser({ includeUser: true });
    if (c.champion().codes.includes("AUS")) {
      assert.equal(cabinet.get().length, 1);
      assert.equal(cabinet.get()[0].title, "Tri-Nation Series");
      return;
    }
  }
  assert.fail("AUS never won in 40 seasons");
});

test("series scores and outcomes", () => {
  const W = (w) => ({ winner: w, by: "runs" }), D = { winner: null, by: "draw" };
  const names = { A: "Alpha", B: "Bravo" };
  assert.deepEqual(seriesScore([W("A"), D, W("B"), W("A")], "A", "B"), { A: 2, B: 1, draws: 1, ties: 0, played: 4 });
  assert.equal(seriesOutcome([], "A", "B", 3, names).text, "The series is about to begin");
  assert.equal(seriesOutcome([W("A")], "A", "B", 3, names).text, "Alpha lead 1-0");
  assert.equal(seriesOutcome([W("A"), W("B")], "A", "B", 3, names).text, "Series level 1-1");
  const early = seriesOutcome([W("B"), W("B")], "A", "B", 3, names);
  assert.equal(early.decided, true);
  assert.equal(early.over, false);
  assert.equal(early.winner, "B");
  assert.match(early.text, /Bravo have won the series \(2-0, 1 to play\)/);
  assert.equal(seriesOutcome([W("A"), D, W("B")], "A", "B", 3, names).text, "Series drawn 1-1");
  assert.equal(seriesOutcome([W("A"), W("A"), W("B")], "A", "B", 3, names).text, "Alpha win the series 2-1");
});

test("a series plays to the end and awards the trophy to the winner", () => {
  const cabinet = mem();
  const s = createSeries({ store: mem(), seed: 21, cabinet });
  s.start({ team: "ENG", opponent: "NZ", format: "T20", length: 3, overs: 5 });
  assert.equal(s.fixtures().length, 3);
  assert.equal(s.matchOpts(true).overs, 5);
  assert.equal(s.matchOpts(false).overs, 20);
  while (s.next()) s.simulateNext();
  const o = s.outcome();
  assert.equal(o.over, true);
  const won = o.winner === "ENG";
  assert.equal((cabinet.get() || []).length, won ? 1 : 0);
  assert.throws(() => s.start({ team: "ENG", opponent: "ENG", format: "ODI" }));
});

test("a full tour plays every format with its own length and an overall result", () => {
  const cabinet = mem();
  const s = createSeries({ store: mem(), seed: 33, cabinet });
  s.start({ team: "IND", opponent: "AUS", legs: [{ format: "T20", length: 3, overs: 5 }, { format: "Test", length: 2, days: 3, oversPerDay: 15 }, { format: "ODI", length: 1, overs: 10 }] });
  const f = s.fixtures();
  assert.deepEqual(f.map((x) => x.format), ["Test", "Test", "ODI", "T20", "T20", "T20"]);
  assert.equal(f[2].label, "1st ODI");
  assert.equal(s.matchOpts(true).days, 3);
  assert.equal(s.matchOpts(true, f[3]).overs, 5);
  assert.equal(s.matchOpts(false, f[3]).overs, 20);
  assert.equal(s.outcome().multi, true);
  while (s.next()) s.simulateNext();
  const o = s.outcome();
  assert.equal(o.over, true);
  assert.equal(o.legs.length, 3);
  assert.ok(o.legs.every((l) => l.outcome.over));
  const legsWon = o.legs.filter((l) => l.outcome.winner === "IND").length;
  const tourWon = o.winner === "IND" ? 1 : 0;
  assert.equal((cabinet.get() || []).length, legsWon + tourWon);
  assert.match(s.summary().detail, /2 Tests · 1 ODI · 3 T20Is/);
});

test("tour outcome counts formats won", () => {
  const L = (winner, over = true) => ({ decided: true, over, winner, score: { played: 1 } });
  const open = { decided: false, over: false, winner: null, score: { played: 0 } };
  const names = { A: "Alpha", B: "Bravo" };
  assert.equal(tourOutcome([L("A"), L("B"), L("A")], "A", "B", names).text, "Alpha win the tour 2-1");
  assert.equal(tourOutcome([L("A"), L(null)], "A", "B", names, "series").text, "Alpha win the series 1-0");
  assert.equal(tourOutcome([L("A"), L("B")], "A", "B", names).text, "The tour is shared 1-1");
  assert.equal(tourOutcome([L("A"), L("A"), open], "A", "B", names).decided, true);
  assert.equal(tourOutcome([L("A"), open, open], "A", "B", names).decided, false);
});

test("a version 1 series save is upgraded, results and all", () => {
  const store = mem();
  store.set({ version: 1, team: "ENG", opponent: "NZ", format: "ODI", length: 3, overs: 10, days: null, oversPerDay: null, difficulty: "Hard", home: true, seed: 5, startDate: "2028-01-04",
    results: { 1: { winner: "ENG", by: "runs", margin: 4, text: "ENG won by 4 runs", innings: [] } }, awarded: false });
  const s = createSeries({ store });
  assert.equal(s.state.version, 2);
  assert.equal(store.get().version, 2);
  assert.equal(s.next().no, 2);
  assert.equal(s.matchOpts(true).overs, 10);
  assert.equal(s.outcome().text, "England lead 1-0");
  assert.equal(migrateSeries({ version: 9 }), null);
});

test("a compact result keeps the scorecard a table and stats need", () => {
  const { match } = simulateMatch({ teams: [resolveTeam("PTL-HAW"), resolveTeam("PTL-CAP")], overs: 20, wickets: 10, rng: mulberry32(5) });
  const r = compactResult(match);
  assert.equal(r.innings.length >= 2, true);
  assert.ok(["PTL-HAW", "PTL-CAP"].includes(r.innings[0].team));
  assert.ok(r.innings[0].bat.length > 0);
});
