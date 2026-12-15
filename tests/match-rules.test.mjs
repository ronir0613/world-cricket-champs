/* Rules, squads and simulator checks. Run: node --test tests/ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMatch, maxOutside, phaseOf, bowlerLimit, runRate, requiredRate, netRunRate, dismissalText } from "../game/match-rules.js";
import { SQUADS, TEAM_CODES, QUALIFIER_SLOTS, SKIN_TONES, makeTeam, nameQualifier, shortName } from "../game/squads.js";
import { simulateMatch, simulateTo, scorecard, mulberry32 } from "../game/match-sim.js";

const plain = (n, tag) => ({ name: tag, code: tag, players: Array.from({ length: n }, (_, i) => `${tag}${i + 1}`) });
const dot = { runs: 0 };
const bowlOver = (m) => { for (let i = 0; i < 6; i++) m.ball(dot); };

test("the practice match API still works: 2 overs, 3 wickets, no bowling list", () => {
  const m = createMatch({ overs: 2, wickets: 3, teams: [plain(5, "A"), plain(5, "B")], first: 0 });
  assert.equal(m.format, "T20");
  assert.equal(m.current.bowler.name, "B5");
  m.ball({ runs: 1 });
  m.ball({ boundary: 4 });
  m.ball({ extra: "wide" });
  m.ball({ extra: "noball", runs: 2 });
  assert.equal(m.current.freeHit, true);
  assert.equal(m.current.runs, 1 + 4 + 1 + 3);
  assert.equal(m.current.legal, 2);
  for (let i = 0; i < 4; i++) m.ball(dot);
  /* a 2-over match: 1 over each, never two in a row */
  assert.notEqual(m.current.bowler.name, "B5");
  for (let i = 0; i < 3; i++) m.ball({ runs: 0, wicket: { how: "bowled", index: m.current.striker } });
  assert.equal(m.innings.length, 2);
  assert.equal(m.innings[0].wkts, 3);
  assert.equal(m.current.target, 10);
  m.ball({ boundary: 6 }); m.ball({ boundary: 4 });
  assert.ok(m.result);
  assert.equal(m.result.winner, 1);
  assert.match(m.result.text, /won by 3 wickets/);
});

test("format and powerplay limits", () => {
  assert.equal(createMatch({ overs: 50, wickets: 10, teams: [plain(11, "A"), plain(11, "B")] }).format, "ODI");
  assert.equal(maxOutside("T20", 0), 2);
  assert.equal(maxOutside("T20", 5), 2);
  assert.equal(maxOutside("T20", 6), 5);
  assert.equal(maxOutside("ODI", 9), 2);
  assert.equal(maxOutside("ODI", 10), 4);
  assert.equal(maxOutside("ODI", 39), 4);
  assert.equal(maxOutside("ODI", 40), 5);
  /* shortened: a 10-over T20 has a 3-over powerplay; a 20-over ODI 4 + 12 */
  assert.equal(maxOutside("T20", 2, 10), 2);
  assert.equal(maxOutside("T20", 3, 10), 5);
  assert.equal(maxOutside("ODI", 3, 20), 2);
  assert.equal(maxOutside("ODI", 4, 20), 4);
  assert.equal(maxOutside("ODI", 15, 20), 4);
  assert.equal(maxOutside("ODI", 16, 20), 5);
  assert.equal(maxOutside("T20", 0, 5), 2);
  assert.equal(phaseOf("T20", 0), "powerplay");
  assert.equal(phaseOf("T20", 10), "middle");
  assert.equal(phaseOf("T20", 16), "death");
  assert.equal(phaseOf("ODI", 40), "death");
  const m = createMatch({ overs: 20, wickets: 10, teams: [makeTeam("IND"), makeTeam("AUS")], first: 0 });
  assert.equal(m.maxOutside(), 2);
});

test("bowler limits: overs/5 each, no consecutive overs, setBowler", () => {
  assert.equal(bowlerLimit(20), 4);
  assert.equal(bowlerLimit(50), 10);
  assert.equal(bowlerLimit(10), 2);
  assert.equal(bowlerLimit(5), 1);
  const m = createMatch({ overs: 20, wickets: 10, teams: [makeTeam("IND"), makeTeam("AUS")], first: 0 });
  const opener = m.current.bowler.name;
  bowlOver(m);
  assert.notEqual(m.current.bowler.name, opener);
  let r = m.setBowler(opener);
  assert.equal(r.ok, false);
  assert.match(r.reason, /last over/);
  r = m.setBowler("Adam Zampa");
  assert.equal(r.ok, true);
  assert.equal(m.current.bowler.name, "Adam Zampa");
  assert.equal(m.current.bowler.kind, "spin");
  m.ball(dot);
  assert.equal(m.setBowler("Josh Hazlewood").ok, false, "not once the over has started");
  for (let i = 0; i < 5; i++) m.ball(dot);
  assert.equal(m.setBowler("Rohit Sharma").ok, false, "not in the fielding XI");
  /* give one bowler alternate overs until he reaches 4 */
  m.setBowler(opener); bowlOver(m);
  m.setBowler("Adam Zampa"); bowlOver(m);
  m.setBowler(opener); bowlOver(m);
  m.setBowler("Adam Zampa"); bowlOver(m);
  m.setBowler(opener); bowlOver(m);
  assert.equal(m.innings[0].bowling.find((b) => b.name === opener).overs, 4);
  assert.equal(m.innings[0].bowling.find((b) => b.name === opener).maidens, 4);
  r = m.setBowler("Adam Zampa"); bowlOver(m);
  r = m.setBowler(opener);
  assert.equal(r.ok, false);
  assert.match(r.reason, /has bowled 4 overs/);
  const list = m.eligibleBowlers();
  assert.equal(list.find((b) => b.name === opener).ok, false);
  assert.ok(list.some((b) => b.ok));
  /* automatic rotation through a full innings never breaks the rules */
  const auto = createMatch({ overs: 50, wickets: 10, teams: [makeTeam("ENG"), makeTeam("SA")], first: 0 });
  let last = null;
  for (let o = 0; o < 50; o++) { assert.notEqual(auto.current.bowler.name, last); last = auto.current.bowler.name; bowlOver(auto); }
  for (const b of auto.innings[0].bowling) assert.ok(b.overs <= 10, `${b.name} ${b.overs}`);
});

test("byes and leg byes: extras, a legal ball faced, nothing to the batter or bowler", () => {
  const m = createMatch({ overs: 20, wickets: 10, teams: [makeTeam("NZ"), makeTeam("PAK")], first: 0 });
  const inn = m.current;
  const s = inn.striker;
  m.ball({ extra: "bye", runs: 1 });
  assert.equal(inn.runs, 1);
  assert.equal(inn.extrasBy.byes, 1);
  assert.equal(inn.legal, 1);
  assert.equal(inn.batters[s].balls, 1);
  assert.equal(inn.batters[s].runs, 0);
  assert.equal(inn.bowler.runs, 0);
  assert.equal(inn.striker, 1, "odd byes change ends");
  m.ball({ extra: "legbye", boundary: 4 });
  assert.equal(inn.extrasBy.legbyes, 4);
  assert.equal(inn.fours, 0);
  assert.equal(inn.batters[1].fours, 0);
  assert.equal(inn.runs, 5);
  assert.deepEqual(inn.overs[0], ["1b", "4lb"]);
  for (let i = 0; i < 4; i++) m.ball(dot);
  assert.equal(inn.bowling[0].maidens, 1, "byes don't spoil a maiden");
});

test("lbw, dismissal text and the free hit", () => {
  const m = createMatch({ overs: 20, wickets: 10, teams: [makeTeam("SL"), makeTeam("BAN")], first: 0 });
  const inn = m.current;
  const bowler = inn.bowler.name;
  m.ball({ wicket: { how: "lbw", index: inn.striker } });
  assert.equal(inn.wkts, 1);
  assert.equal(inn.bowler.wkts, 1);
  assert.equal(dismissalText(inn.batters[0].dismissal), `lbw b ${bowler}`);
  assert.equal(inn.fow[0].wkts, 1);
  assert.equal(dismissalText({ how: "caught", fielder: "X", bowler: "Y" }), "c X b Y");
  assert.equal(dismissalText({ how: "caught", fielder: "Y", bowler: "Y" }), "c & b Y");
  assert.equal(dismissalText({ how: "run out", fielder: "Z" }), "run out (Z)");
  m.ball({ extra: "noball" });
  assert.equal(inn.freeHit, true);
  m.ball({ extra: "wide" });
  assert.equal(inn.freeHit, true, "a wide keeps the free hit");
  m.ball({ wicket: { how: "bowled", index: inn.striker } });
  assert.equal(inn.wkts, 1, "bowled on a free hit is not out");
  assert.equal(inn.freeHit, false);
  m.ball({ extra: "noball" });
  m.ball({ runs: 0, wicket: { how: "run out", index: inn.nonStriker, fielder: "Litton Das" } });
  assert.equal(inn.wkts, 2, "a run out stands on a free hit");
  assert.equal(inn.bowler.wkts, 1, "run outs aren't the bowler's");
});

test("run rate, required rate and net run rate", () => {
  assert.equal(runRate(160, 120), 8);
  assert.equal(requiredRate(60, 30), 12);
  assert.equal(requiredRate(5, 0), Infinity);
  const m = createMatch({ overs: 2, wickets: 2, teams: [plain(3, "A"), plain(3, "B")], first: 0 });
  for (let i = 0; i < 12; i++) m.ball({ runs: 1 });
  assert.deepEqual(m.rates(m.innings[0]).crr, 6);
  m.ball({ runs: 0, wicket: { how: "bowled", index: m.current.striker } });
  assert.equal(m.rates().need, 13);
  assert.ok(Math.abs(m.rates().rrr - 78 / 11) < 1e-9);
  m.ball({ runs: 0, wicket: { how: "bowled", index: m.current.striker } });
  assert.equal(m.result.winner, 0);
  /* B were all out after 2 balls: counted as the full 2 overs */
  const b = m.nrrTotals(1);
  assert.deepEqual(b, { runsFor: 0, ballsFor: 12, runsAgainst: 12, ballsAgainst: 12 });
  assert.equal(netRunRate(m.nrrTotals(0)), 6);
  assert.equal(netRunRate({ runsFor: 300, ballsFor: 300, runsAgainst: 250, ballsAgainst: 300 }), 1);
});

test("squads: XI plus 4 bench for every team, valid data", () => {
  const real = ["IND", "AUS", "PAK", "AFG", "ZIM", "NZ", "SA", "ENG", "SL", "BAN"];
  assert.deepEqual(TEAM_CODES, [...real, ...QUALIFIER_SLOTS]);
  const names = new Set();
  for (const code of TEAM_CODES) {
    const t = SQUADS[code];
    assert.equal(t.players.length, 11, code);
    assert.equal(t.bench.length, 4, code);
    assert.equal(t.squad.length, 15, code);
    assert.ok(t.players.includes(t.keeper), `${code} keeper in XI`);
    assert.ok(t.players.includes(t.captain), `${code} captain in XI`);
    assert.equal(t.squad.filter((p) => p.keeper).length, 1, code);
    assert.ok(t.bowl.length >= 5, `${code} has 5 bowlers`);
    for (const [n, k] of t.bowl) { assert.ok(t.players.includes(n)); assert.ok(k === "pace" || k === "spin"); }
    for (const p of t.squad) {
      assert.ok(!names.has(p.name), `duplicate ${p.name}`); names.add(p.name);
      assert.ok(["batter", "keeper", "allrounder", "bowler"].includes(p.role));
      assert.ok(["pace", "spin", "none"].includes(p.bowling));
      assert.ok(SKIN_TONES.includes(p.skin));
      assert.ok(p.bat >= 0 && p.bat <= 100 && p.bowl >= 0 && p.bowl <= 100);
    }
    assert.equal(!!t.placeholder, QUALIFIER_SLOTS.includes(code));
  }
  assert.equal(shortName("Virat Kohli"), "V. Kohli");
  /* a chosen XI from the squad */
  const xi = [...SQUADS.IND.players.slice(0, 10), "Arshdeep Singh"];
  const t = makeTeam("IND", { xi });
  assert.deepEqual(t.players, xi);
  assert.ok(t.bowl.some(([n]) => n === "Arshdeep Singh"));
  /* naming a Qualifier */
  const q = nameQualifier("QF2", { name: "Testland" });
  assert.equal(q.name, "Testland");
  assert.equal(SQUADS.QF2.name, "Testland");
});

test("simulator: real cards that add up; simulateTo stops where asked", () => {
  const { match, card } = simulateMatch({ teams: [makeTeam("IND"), makeTeam("AUS")], format: "ODI", seed: 11 });
  assert.ok(match.result);
  for (const [i, inn] of match.innings.entries()) {
    const batRuns = inn.batters.reduce((s, b) => s + b.runs, 0);
    assert.equal(batRuns + inn.extras, inn.runs, "batters + extras = total");
    const bowlRuns = inn.bowling.reduce((s, b) => s + b.runs, 0);
    assert.equal(bowlRuns + inn.extrasBy.byes + inn.extrasBy.legbyes, inn.runs, "bowlers + byes = total");
    assert.equal(inn.bowling.reduce((s, b) => s + b.wkts, 0), inn.batters.filter((b) => b.dismissal && b.dismissal.bowler).length);
    assert.equal(inn.bowling.reduce((s, b) => s + b.balls, 0), inn.legal);
    assert.equal(card.innings[i].runs, inn.runs);
  }
  /* skip ahead in a live game */
  const live = createMatch({ overs: 20, wickets: 10, teams: [makeTeam("ENG"), makeTeam("NZ")], first: 1, format: "T20" });
  live.ball({ boundary: 4 });
  const rng = mulberry32(5);
  simulateTo(live, "over", { rng });
  assert.equal(live.current.legal % 6 === 0 || live.innings[0].done, true);
  assert.ok(live.current.legal === 6 || live.innings[0].done);
  simulateTo(live, "innings", { rng });
  assert.equal(live.innings[0].done, true);
  assert.equal(live.innings.length, 2);
  assert.equal(live.innings[1].legal, 0);
  simulateTo(live, "match", { rng });
  assert.ok(live.result);
  assert.equal(scorecard(live).innings.length, 2);
  /* seeded runs repeat */
  const a = simulateMatch({ teams: [makeTeam("PAK"), makeTeam("AFG")], format: "T20", seed: 99 });
  const b = simulateMatch({ teams: [makeTeam("PAK"), makeTeam("AFG")], format: "T20", seed: 99 });
  assert.deepEqual(a.card, b.card);
  /* shortened formats */
  for (const [format, overs] of [["T20", 5], ["T20", 10], ["ODI", 10], ["ODI", 20]]) {
    const { match: s } = simulateMatch({ teams: [makeTeam("SA"), makeTeam("ZIM")], format, overs, seed: overs });
    assert.ok(s.result, `${format} ${overs}`);
    for (const inn of s.innings) for (const x of inn.bowling) assert.ok(x.balls <= s.perBowler * 6);
  }
});

test("distributions: 1,000 T20s and 1,000 ODIs look like real cricket", async () => {
  const { run } = await import("./sim-distribution.mjs");
  const t20 = run("T20", 1000), odi = run("ODI", 1000);
  assert.ok(t20.first.mean > 145 && t20.first.mean < 175, `T20 mean ${t20.first.mean}`);
  assert.ok(t20.first.sd > 20 && t20.first.sd < 40, `T20 sd ${t20.first.sd}`);
  assert.ok(odi.first.mean > 260 && odi.first.mean < 300, `ODI mean ${odi.first.mean}`);
  assert.ok(odi.first.sd > 35 && odi.first.sd < 60, `ODI sd ${odi.first.sd}`);
  assert.ok(t20.wk1 > 5 && t20.wk1 < 8, `T20 wkts ${t20.wk1}`);
  assert.ok(odi.wk1 > 6 && odi.wk1 < 9, `ODI wkts ${odi.wk1}`);
  assert.ok(t20.strongerWinRate > 0.6 && odi.strongerWinRate > 0.6);
});

test("a tied T20 goes to a super over: one over, two wickets, the side that batted second first", () => {
  const m = createMatch({ overs: 1, wickets: 3, teams: [plain(11, "A"), plain(11, "B")], first: 0 });
  for (let i = 0; i < 6; i++) m.ball({ runs: 1 });
  for (let i = 0; i < 6; i++) m.ball({ runs: 1 });
  assert.equal(m.result, null, "no result on a tie: the super over is next");
  const so = m.current;
  assert.equal(so.super, 1);
  assert.equal(so.bat, 1, "B batted second, so B bat first in the super over");
  assert.equal(m.ballsIn(so), 6);
  m.ball({ wicket: { how: "bowled", index: so.striker } });
  m.ball({ wicket: { how: "bowled", index: so.striker } });
  assert.ok(so.done, "two wickets end a super over innings");
  assert.equal(m.current.target, 1);
  m.ball({ runs: 1 });
  assert.equal(m.result.winner, 0);
  assert.equal(m.result.by, "super over");
  assert.equal(m.nrrTotals(0).ballsFor, 6, "super overs don't count towards NRR");
});

test("a tied super over is followed by another", () => {
  const m = createMatch({ overs: 1, wickets: 3, teams: [plain(11, "A"), plain(11, "B")], first: 0 });
  for (let i = 0; i < 12; i++) m.ball(dot);
  for (let i = 0; i < 12; i++) m.ball(dot);
  assert.equal(m.current.super, 2);
  assert.equal(m.current.bat, 0, "the side that batted second in the last super over bats first now");
});

test("an ODI tie stays a tie unless super overs are switched on (knockouts)", () => {
  const m = createMatch({ overs: 21, wickets: 3, teams: [plain(11, "A"), plain(11, "B")], first: 0 });
  for (let i = 0; i < 21 * 12; i++) m.ball(dot);
  assert.equal(m.result.by, "tie");
});

test("swapBatters: pick the openers, then the next man in after a wicket", () => {
  const m = createMatch({ overs: 5, wickets: 10, teams: [plain(11, "A"), plain(11, "B")], first: 0 });
  const inn = m.current;
  /* openers: A5 takes strike, A1 at the other end */
  assert.equal(m.swapBatters(0, 4), true);
  assert.equal(inn.batters[inn.striker].name, "A5");
  assert.equal(inn.batters[inn.nonStriker].name, "A2");
  m.ball({ runs: 1 });
  /* a batter who has faced can't be swapped out */
  assert.equal(m.swapBatters(1, 5), true, "the non-striker faced nothing yet");
  m.ball({ wicket: { how: "bowled", index: inn.striker } });
  const inIdx = inn.next - 1;
  assert.equal(m.swapBatters(inIdx, 8), true, "the new batter swaps with one still to come");
  assert.equal(inn.batters[inIdx].name, "A9");
  assert.equal(m.swapBatters(0, 9), false, "the opener who faced stays put");
  assert.equal(inn.batters.filter((b) => b.out).length, 1);
});
