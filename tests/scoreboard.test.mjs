import test from "node:test";
import assert from "node:assert/strict";
import { matchTheme, matchBrand, bugHtml, presentHtml, playerOfMatch, inningsTabsHtml } from "../game/scoreboard.js";
import { simulateMatch } from "../game/match-sim.js";
import { resolveTeam } from "../game/teams.js";

test("the format picks the look", () => {
  const nat = [resolveTeam("IND"), resolveTeam("AUS")];
  assert.equal(matchTheme({ format: "Test", cwc: { no: 1 } }, nat), "test");
  assert.equal(matchTheme({ cwc: { no: 3 } }, nat), "wc");
  assert.equal(matchTheme({ comp: { kind: "comp", id: "t20-wc" } }, nat), "wc");
  assert.equal(matchTheme({ comp: { kind: "comp", id: "ptl" } }, nat), "league");
  assert.equal(matchTheme({ mode: "quick" }, [resolveTeam("PTL-HAW"), resolveTeam("PTL-CAP")]), "league");
  assert.equal(matchTheme({ comp: { kind: "comp", id: "asia-cup" } }, nat), "regular");
  assert.equal(matchTheme({ mode: "quick" }, nat), "regular");
});

test("the brand reads the competition and the stage", () => {
  const b = matchBrand({ cwc: { no: 12 }, label: "CWC27 · Match 12 · Group A" });
  assert.equal(b.name, "Cricket World Cup 2027");
  assert.equal(b.stage, "Match 12 · Group A");
  assert.equal(b.final, false);
  const f = matchBrand({ comp: { kind: "comp", id: "odi-wc" }, label: "ODI WC · Final" });
  assert.equal(f.final, true);
  assert.equal(f.knockout, true);
  assert.equal(matchBrand({ comp: { kind: "comp", id: "odi-wc" }, label: "ODI WC · Semi-final 1" }).final, false);
});

test("the bar, the presentation and the player of the match build from a finished match", () => {
  const { match } = simulateMatch({ teams: [resolveTeam("IND"), resolveTeam("AUS")], overs: 5, seed: 7 });
  const teams = [resolveTeam("IND"), resolveTeam("AUS")];
  const inn = match.innings[match.innings.length - 1];
  const bar = bugHtml(match, inn, teams, { theme: "league", overs: 5, need: "" });
  assert.match(bar, /sb-score/);
  assert.match(bar, /Last six balls/);
  const potm = playerOfMatch(match, match.result.winner);
  assert.ok(potm && potm.name && potm.line);
  const html = presentHtml(match, teams, { stage: "Result", potm });
  assert.match(html, /Player of the match/);
  assert.equal((html.match(/class="pr-inn"/g) || []).length, 2);
  assert.match(inningsTabsHtml(match, teams, match.innings, 0), /1st innings/);
});
