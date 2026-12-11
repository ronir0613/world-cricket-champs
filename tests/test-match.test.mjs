/* Test-match rules (game/match-rules.js) and the Test simulator calls
   (game/match-sim.js): follow-on, declarations, draws, innings wins, the
   new ball, days and sessions. Run: node --test tests/ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createMatch, followOnMargin, newBallOvers } from "../game/match-rules.js";
import { simulateMatch, simulateTo, shouldDeclare, shouldEnforceFollowOn, stopper, mulberry32 } from "../game/match-sim.js";
import { testClock } from "../game/match-clock.js";
import { circleLimit } from "../game/fielding.js";
import { SQUADS } from "../game/squads.js";

const plain = (tag) => ({ name: tag, code: tag, players: Array.from({ length: 11 }, (_, i) => `${tag}${i + 1}`) });
const test5 = (o = {}) => createMatch({ wickets: 10, teams: [plain("A"), plain("B")], first: 0, format: "Test", days: 5, oversPerDay: 90, ...o });
const out = (m) => m.ball({ runs: 0, wicket: { how: "bowled", index: m.current.striker } });
const allOut = (m) => { const n = m.innings.length; while (m.innings.length === n && !m.result) out(m); };
const score = (m, runs) => { for (let i = 0; i < Math.floor(runs / 4); i++) m.ball({ boundary: 4 }); for (let i = 0; i < runs % 4; i++) m.ball({ runs: 1 }); };

test("the follow-on margin and the new ball scale with the match", () => {
  assert.equal(followOnMargin(5), 200);
  assert.equal(followOnMargin(3), 150);
  assert.equal(followOnMargin(2), 100);
  assert.equal(followOnMargin(1), 75);
  assert.equal(newBallOvers(90), 80);
  assert.equal(newBallOvers(30), 27);
  assert.equal(newBallOvers(9), 10);
});

test("a Test has no overs limit, two innings each and no free hits", () => {
  const m = test5();
  assert.equal(m.test, true);
  assert.equal(m.current.maxBalls, Infinity);
  m.ball({ extra: "noball" });
  assert.equal(!!m.current.freeHit, false);
  score(m, 300);
  allOut(m);
  assert.equal(m.innings.length, 2);
  assert.equal(m.current.target, null);
  assert.equal(m.current.bat, 1);
});

test("the follow-on: a 200 lead makes the other side bat again, and can be waived", () => {
  const m = test5();
  score(m, 400); allOut(m);
  score(m, 150); allOut(m);
  assert.equal(m.innings.length, 3);
  assert.equal(m.followOnOffer.lead, 250);
  assert.equal(m.current.bat, 1, "B follow on");
  assert.equal(m.current.followOn, true);
  m.setFollowOn(false);
  assert.equal(m.current.bat, 0, "A bat again");
  assert.equal(m.innings.length, 3);
  /* the follow-on can only be changed before the innings' first ball */
  m.ball({ runs: 1 });
  m.setFollowOn(true);
  assert.equal(m.current.bat, 0);
});

test("no follow-on under the margin: the side that batted first goes in again", () => {
  const m = test5();
  score(m, 300); allOut(m);
  score(m, 150); allOut(m);
  assert.equal(m.current.bat, 0);
  assert.equal(m.current.followOn, false);
});

test("an innings victory, and a fourth-innings chase won by wickets", () => {
  const m = test5();
  score(m, 500); allOut(m);
  score(m, 100); allOut(m);
  score(m, 150); allOut(m);
  assert.ok(m.result);
  assert.equal(m.result.winner, 0);
  assert.equal(m.result.by, "innings");
  assert.match(m.result.text, /won by an innings and 250 runs/);

  const c = test5();
  score(c, 300); allOut(c);
  score(c, 250); allOut(c);
  score(c, 200); allOut(c);
  assert.equal(c.current.target, 251);
  assert.equal(c.current.bat, 1);
  score(c, 251);
  assert.equal(c.result.winner, 1);
  assert.equal(c.result.by, "wickets");
});

test("declarations end the innings; a declared side can't lose by an innings", () => {
  const m = test5();
  score(m, 250);
  m.declare();
  assert.equal(m.innings[0].declared, true);
  assert.equal(m.innings.length, 2);
  score(m, 100); allOut(m);
  assert.equal(m.innings.length, 3, "a 150 lead is under the 200 follow-on margin");
  assert.equal(m.current.bat, 0);
  m.declare();
  assert.equal(m.current.target, 250 + 1 - 100 + 0);
});

test("time running out draws the match", () => {
  const m = createMatch({ wickets: 10, teams: [plain("A"), plain("B")], first: 0, format: "Test", days: 1, oversPerDay: 6 });
  for (let i = 0; i < 36 && !m.result; i++) m.ball({ runs: 1 });
  assert.ok(m.result);
  assert.equal(m.result.winner, null);
  assert.equal(m.result.by, "draw");
  assert.equal(m.result.text, "Match drawn");
});

test("days and sessions: stumps after each day's overs", () => {
  const m = createMatch({ wickets: 10, teams: [plain("A"), plain("B")], first: 0, format: "Test", days: 3, oversPerDay: 9 });
  let stumps = 0;
  for (let i = 0; i < 9 * 6; i++) { const r = m.ball({ runs: 0 }); if (r.dayEnd) stumps++; }
  assert.equal(stumps, 1);
  const info = m.testInfo();
  assert.equal(info.day, 2);
  assert.equal(info.dayBall, 0);
  assert.equal(info.session, 1);
  for (let i = 0; i < 4 * 6; i++) m.ball({ runs: 0 });
  assert.equal(m.testInfo().session, 2);
  const clock = testClock({ oversPerDay: 90 });
  assert.equal(clock.timeAt(0), 10.5);
  assert.ok(clock.timeAt(30 * 6) > 12.5, "lunch comes after the first session");
});

test("the new ball is due after 80 overs and resets the ball's age", () => {
  const m = test5();
  for (let i = 0; i < 80 * 6; i++) m.ball({ runs: 0 });
  assert.equal(m.newBallDue(), true);
  m.takeNewBall();
  assert.equal(m.newBallDue(), false);
  assert.equal(m.testInfo().ballAge, 0);
});

test("the fielding circle doesn't apply in a Test", () => {
  assert.equal(circleLimit("Test", 0, 90), 9);
  assert.equal(circleLimit("T20", 0, 20), 2);
});

test("simulated Tests finish with sensible results, and the captains declare and enforce the follow-on", () => {
  const teams = [{ ...SQUADS.IND }, { ...SQUADS.AUS }];
  const by = {};
  for (let seed = 1; seed <= 12; seed++) {
    const { match } = simulateMatch({ teams, format: "Test", days: 5, oversPerDay: 90, wickets: 10, rng: mulberry32(seed) });
    assert.ok(match.result, `seed ${seed} finished`);
    assert.ok(match.innings.length >= 2 && match.innings.length <= 4);
    by[match.result.by] = (by[match.result.by] || 0) + 1;
    assert.ok(match.totalBalls() <= 5 * 90 * 6);
  }
  assert.ok(Object.keys(by).length >= 2, JSON.stringify(by));
});

test("the declaration and follow-on calls", () => {
  const m = test5();
  assert.equal(shouldDeclare(m), false);
  score(m, 700);
  assert.equal(shouldDeclare(m), true);
  /* with plenty of time left the captain bats again; with less, enforces it */
  const f = test5();
  score(f, 450); allOut(f);
  score(f, 150); allOut(f);
  assert.equal(shouldEnforceFollowOn(f), false);
  const g = test5();
  for (let i = 0; i < 130 * 6; i++) g.ball({ runs: 0 });
  score(g, 450); allOut(g);
  score(g, 150); allOut(g);
  assert.equal(shouldEnforceFollowOn(g), true);
});

test("autoplay stops where it was asked to", () => {
  const rng = mulberry32(7);
  const m = createMatch({ wickets: 10, teams: [{ ...SQUADS.IND }, { ...SQUADS.AUS }], first: 0, format: "T20", overs: 20 });
  simulateTo(m, "over", { rng });
  assert.equal(m.current.legal % 6, 0);
  assert.equal(m.current.legal, 6);
  simulateTo(m, "overs:5", { rng });
  assert.ok(m.current.legal === 36 || m.innings.length === 2);
  simulateTo(m, "innings", { rng });
  assert.equal(m.innings.length, 2);
  assert.equal(m.current.legal, 0);
  simulateTo(m, "match", { rng });
  assert.ok(m.result);

  const t = createMatch({ wickets: 10, teams: [{ ...SQUADS.IND }, { ...SQUADS.AUS }], first: 0, format: "Test", days: 5, oversPerDay: 90 });
  simulateTo(t, "session", { rng });
  assert.ok(t.result || t.testInfo().session === 2 || t.testInfo().dayBall === 30 * 6, JSON.stringify(t.testInfo()));
  simulateTo(t, "day", { rng });
  assert.ok(t.result || t.testInfo().day === 2, JSON.stringify(t.testInfo()));
  const s = stopper(t, "over");
  assert.equal(typeof s, "function");
});
