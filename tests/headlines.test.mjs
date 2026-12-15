/* Home news headlines about your own matches (game/headlines.js). Run: node --test tests/ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchHeadline, contextOf, shortFigures, standoutFromCompact } from "../game/headlines.js";

test("a headline names the winner, the margin, the stage and the standout", () => {
  assert.equal(matchHeadline({ teams: ["India", "Australia"], winner: 0, by: "runs", margin: 2, label: "CWC27 · Match 57 · Final", kind: "cwc",
    star: { name: "Mohammed Siraj", line: "3/7 (4.0)" } }), "India beat Australia by 2 runs in the CWC27 Final: Siraj 3/7");
  assert.equal(matchHeadline({ teams: ["India", "England"], winner: 1, by: "wickets", margin: 1, label: "2nd ODI v England", kind: "series",
    star: { name: "Joe Root", line: "84* (70)" } }), "England beat India by 1 wicket in the 2nd ODI: Root 84*");
  assert.equal(matchHeadline({ teams: ["India", "Pakistan"], winner: null, by: "draw", label: "Quick Match", kind: "quick" }), "India and Pakistan draw in a Quick Match");
});

test("contexts read naturally", () => {
  assert.equal(contextOf("CWC27 · Match 12 · Group A", "cwc"), "in CWC27 Group A");
  assert.equal(contextOf("Asia Cup · Semi-Finals", "comp"), "in the Asia Cup Semi-Final");
  assert.equal(contextOf("CWC27", "cwc"), "at CWC27");
  assert.equal(contextOf("Story Mode · Debut", "story"), "in Story Mode");
});

test("the standout's figures: wickets beat a few runs", () => {
  assert.equal(shortFigures("12 (10) & 3/20 (4.0)"), "3/20");
  assert.equal(shortFigures("74 (50) & 1/30 (4.0)"), "74");
  const r = { innings: [{ team: "A", bat: [["Ann Lee", 61, 40, 0]], bowl: [["Bo Kay", 24, 18, 4]] }] };
  assert.equal(standoutFromCompact(r).name, "Bo Kay");
});
