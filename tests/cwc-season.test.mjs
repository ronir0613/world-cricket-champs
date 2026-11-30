import test from "node:test";
import assert from "node:assert/strict";
import { createSeason, SCHEDULE } from "../game/cwc-season.js";

const mem = () => { let v = null; return { get: () => v, set: (x) => { v = JSON.parse(JSON.stringify(x)); } }; };

test("57 fixtures in stage order with dates 2 Oct - 21 Nov", () => {
  assert.equal(SCHEDULE.length, 57);
  const count = (s) => SCHEDULE.filter((f) => f.stage === s).length;
  assert.deepEqual([count("Super Series"), count("Group Stage"), count("Super 7"), count("Semi-Finals"), count("Final")], [3, 30, 21, 2, 1]);
  assert.equal(SCHEDULE[0].date, "2027-10-02");
  assert.equal(SCHEDULE[56].date, "2027-11-21");
  for (let i = 1; i < 57; i++) assert.ok(SCHEDULE[i].date >= SCHEDULE[i - 1].date, `date order at ${i + 1}`);
  /* each group team plays five, each Super 7 slot six */
  for (const c of ["IND", "Q-A", "Q-B", "NZL"]) assert.equal(SCHEDULE.filter((f) => f.stage === "Group Stage" && (f.home === c || f.away === c)).length, 5);
  for (const c of ["A1", "AB4"]) assert.equal(SCHEDULE.filter((f) => f.stage === "Super 7" && (f.home === c || f.away === c)).length, 6);
});

test("a whole simulated tournament follows the spec", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const s = createSeason({ store: mem(), seed });
    s.start("IND");
    s.state.team = null;               /* spectate: simulate everything */
    s.simulateToUser();
    assert.equal(Object.keys(s.state.results).length, 57, `seed ${seed}`);
    const qb = s.resolve("Q-B");
    assert.equal(s.standings("Super Series")[0].code, qb);
    const slots = s.slotTeams();
    const A = s.tableFor("A"), B = s.tableFor("B");
    const adv = [...A.slice(0, 3), ...B.slice(0, 3)].map((r) => r.code).concat(s.wildcard().code);
    assert.deepEqual(Object.values(slots).sort(), adv.sort());
    for (const sl of [["A1", "IND"], ["A2", "AUS"], ["A3", "PAK"], ["B1", "NZL"], ["B2", "SA"], ["B3", "SL"], ["AB4", "ENG"]])
      if (adv.includes(sl[1])) assert.equal(slots[sl[0]], sl[1], `seed keeps slot ${sl[0]}`);
    const t = s.standings("Super 7");
    for (let i = 1; i < t.length; i++) assert.ok(t[i - 1].pts >= t[i].pts);
    const sf1 = s.fixtures()[54];
    assert.deepEqual([sf1.homeTeam, sf1.awayTeam], [t[0].code, t[3].code]);
    assert.ok([s.resolve("SF1"), s.resolve("SF2")].includes(s.champion()));
    assert.ok(s.stats().runs[0].runs > 0);
  }
});

test("simulate up to the user's match, then record it", () => {
  const s = createSeason({ store: mem(), seed: 9 });
  s.start("AUS");
  const f = s.simulateToUser();
  assert.ok(f.homeTeam === "AUS" || f.awayTeam === "AUS");
  assert.equal(Object.keys(s.state.results).length, f.no - 1);
});
