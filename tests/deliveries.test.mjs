/* Node tests for game/ball.js deliveries: the cutters and the read the ball
   shows (game/world.js buildBall setRead). Run:  node --test tests/ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { planCustomDelivery, planDelivery, makeRng, readOf, timeAtZ, sampleAt, VARIATIONS } from "../game/ball.js";

const bowl = (variation, seed = 7) => planCustomDelivery({ spin: false, variation, speedKmh: 121, targetX: 0, targetZ: 5,
  levelName: "International", rng: makeRng(seed) });
/* sideways movement after pitching: x at the stumps minus x at the bounce */
const offPitch = (d) => sampleAt(d.samples, timeAtZ(d.samples, 0)).x - d.bounce.x;

test("cutters are in the pace variations", () => {
  const ids = VARIATIONS.pace.map((v) => v.id);
  assert.ok(ids.includes("offcut") && ids.includes("legcut"));
});

test("an off-cutter comes in to the right-hander off the pitch, a leg-cutter goes away", () => {
  const off = bowl("offcut"), leg = bowl("legcut"), seam = bowl("seam");
  assert.equal(off.style, "Off-cutter");
  assert.equal(leg.style, "Leg-cutter");
  assert.ok(offPitch(off) > offPitch(seam) + 0.05, `off-cutter ${offPitch(off)} vs seam ${offPitch(seam)}`);
  assert.ok(offPitch(leg) < offPitch(seam) - 0.05, `leg-cutter ${offPitch(leg)} vs seam ${offPitch(seam)}`);
});

test("the CPU bowls cutters now and then, slower than its stock ball", () => {
  const rng = makeRng(42);
  const balls = Array.from({ length: 400 }, () => planDelivery("pace", "International", rng, "auto"));
  const cutters = balls.filter((d) => /cutter/.test(d.style));
  assert.ok(cutters.length > 20 && cutters.length < 110, `${cutters.length} cutters in 400`);
  const avg = (list) => list.reduce((a, d) => a + d.speedKmh, 0) / list.length;
  assert.ok(avg(cutters) < avg(balls.filter((d) => !/cutter/.test(d.style))) - 6);
});

test("the read follows the delivery", () => {
  assert.equal(readOf(bowl("offcut")), "offcut");
  assert.equal(readOf(bowl("legcut")), "legcut");
  assert.equal(readOf(bowl("in")), "in");
  assert.equal(readOf(bowl("out")), "out");
  assert.equal(readOf(bowl("slower")), "slower");
  assert.equal(readOf(bowl("seam")), "seam");
  const legBreak = planCustomDelivery({ spin: true, variation: "leg", speedKmh: 84, targetX: 0, targetZ: 3, levelName: "Club", rng: makeRng(3) });
  assert.equal(readOf(legBreak), "leg");
});
