/* Gameplay balance: batting and CPU batting through the game's own shot and
   fielding code (tests/balance-sim.mjs), at Domestic. Ranges are wide on
   purpose: they catch a change that breaks the game's shape (slogging paying,
   every ball a dot, CPU batters that can't be got out), not small tuning. */
import test from "node:test";
import assert from "node:assert/strict";
import { simulate } from "./balance-sim.mjs";

const run = (style, extra = {}) => simulate({ level: "Domestic", style, balls: 1500, seed: 21, ...extra });
const aimed = run("aimed");

test("aimed batting scores like T20 cricket", () => {
  assert.ok(aimed.runsPerOver > 6.5 && aimed.runsPerOver < 10.5, `runs per over ${aimed.runsPerOver.toFixed(1)}`);
  assert.ok(aimed.ballsPerWicket > 11 && aimed.ballsPerWicket < 30, `balls per wicket ${aimed.ballsPerWicket.toFixed(1)}`);
  assert.ok(aimed.dotShare > 0.28 && aimed.dotShare < 0.5, `dot balls ${(aimed.dotShare * 100).toFixed(0)}%`);
});

test("lofting every ball makes fewer runs in an innings than picking the ball to hit", () => {
  const slog = run("slog");
  assert.ok(slog.t20Total < aimed.t20Total * 0.8, `slog ${slog.t20Total.toFixed(0)} v aimed ${aimed.t20Total.toFixed(0)}`);
  assert.ok(slog.runsPerWicket < aimed.runsPerWicket * 0.75, `runs per wicket: slog ${slog.runsPerWicket.toFixed(0)} v aimed ${aimed.runsPerWicket.toFixed(0)}`);
});

test("auto-aim is a safe push: far fewer runs than choosing the direction", () => {
  const auto = run({ sd: 0.045, loft: 0, aim: "auto" });
  assert.ok(auto.runsPerOver < aimed.runsPerOver * 0.5, `auto ${auto.runsPerOver.toFixed(1)} v aimed ${aimed.runsPerOver.toFixed(1)}`);
  assert.ok(auto.ballsPerWicket > 60, `auto-aim ground shots are out every ${auto.ballsPerWicket.toFixed(0)} balls`);
});

test("CPU batters can be got out, and good bowling gets them out sooner", () => {
  const average = run("cpu", { bowler: "average" });
  const good = run("cpu", { bowler: "good" });
  assert.ok(average.ballsPerWicket > 14 && average.ballsPerWicket < 36, `v average bowling: ${average.ballsPerWicket.toFixed(0)} balls per wicket`);
  assert.ok(good.ballsPerWicket < average.ballsPerWicket * 0.7, `v good bowling: ${good.ballsPerWicket.toFixed(0)} balls per wicket`);
  assert.ok(good.runsPerOver < average.runsPerOver, "good bowling is harder to score off");
});
