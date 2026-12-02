/* Node tests for game/umpiring.js: ball tracking, the on-field umpire, reviews
   and run-out margins. Run:  node --test tests/ */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lbwTracking, onField, reviewResult, runOutMargin, createReviews, cpuWantsReview, edgeCheck, REFER_MARGIN } from "../game/umpiring.js";
import { ENDS, outOfGround } from "../game/fielding.js";

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const delivery = (bounceX, crossX, crossY) => ({ bounce: { x: bounceX, z: 3 }, crossed: { x: crossX, y: crossY } });

test("ball tracking: hitting in line is out", () => {
  const t = lbwTracking(delivery(0, 0.02, 0.4), { x: 0.01, y: 0.35, z: 0.8 });
  assert.deepEqual([t.pitching, t.impact, t.wickets, t.verdict], ["inLine", "inLine", "hitting", "out"]);
});

test("ball tracking: pitched outside leg is never out", () => {
  const t = lbwTracking(delivery(0.3, 0.0, 0.3), { x: 0.0, y: 0.3, z: 0.8 });
  assert.equal(t.pitching, "outsideLeg");
  assert.equal(t.verdict, "notOut");
});

test("ball tracking: missing, clipping and impact on the edge", () => {
  assert.equal(lbwTracking(delivery(0, 0.3, 0.3), { x: 0, y: 0.3, z: 0.8 }).verdict, "notOut");
  assert.equal(lbwTracking(delivery(0, 0.0, 0.9), { x: 0, y: 0.6, z: 0.8 }).wickets, "missing");   /* over the top */
  const clip = lbwTracking(delivery(0, 0.13, 0.3), { x: 0.0, y: 0.3, z: 0.8 });
  assert.equal(clip.wickets, "umpiresCall");
  assert.equal(clip.verdict, "umpiresCall");
  const edge = lbwTracking(delivery(0, 0.0, 0.3), { x: -0.12, y: 0.3, z: 0.8 });
  assert.equal(edge.impact, "umpiresCall");
  assert.equal(lbwTracking(delivery(-0.4, 0.0, 0.3), { x: -0.3, y: 0.3, z: 0.8 }).impact, "outside");
});

test("reviews: overturned, upheld and umpire's call", () => {
  assert.deepEqual(reviewResult(false, { verdict: "out" }), { out: true, overturned: true, umpiresCall: false, kept: true });
  assert.deepEqual(reviewResult(true, { verdict: "out" }), { out: true, overturned: false, umpiresCall: false, kept: false });
  assert.deepEqual(reviewResult(true, { verdict: "umpiresCall" }), { out: true, overturned: false, umpiresCall: true, kept: true });
  assert.deepEqual(reviewResult(false, { verdict: "umpiresCall" }), { out: false, overturned: false, umpiresCall: true, kept: true });
});

test("reviews: one per side per innings, kept when successful", () => {
  const r = createReviews(1);
  assert.equal(r.left(0, 0), 1);
  r.use(0, 0, true);
  assert.equal(r.left(0, 0), 1);
  r.use(0, 0, false);
  assert.equal(r.left(0, 0), 0);
  assert.equal(r.left(0, 1), 1);
  assert.equal(r.left(1, 0), 1);       /* a new innings, a new review */
});

test("the on-field umpire: right most of the time, a coin toss on the marginal ones", () => {
  assert.equal(onField({ verdict: "out" }, seq(0.1)), true);
  assert.equal(onField({ verdict: "out" }, seq(0.95)), false);
  assert.equal(onField({ verdict: "notOut" }, seq(0.1)), false);
  let outs = 0;
  let x = 0.001;
  const rng = () => (x = (x * 9301 + 0.49297) % 1);
  for (let i = 0; i < 2000; i++) if (onField({ verdict: "umpiresCall" }, rng)) outs++;
  assert.ok(outs > 800 && outs < 1200, `${outs}`);
});

test("the CPU reviews only what went against it, more often when it is right", () => {
  assert.equal(cpuWantsReview({ truth: { verdict: "out" }, onFieldOut: true, reviewing: "fielding", rng: seq(0) }), false);
  assert.equal(cpuWantsReview({ truth: { verdict: "out" }, onFieldOut: false, reviewing: "fielding", rng: seq(0.5), left: 0 }), false);
  assert.equal(cpuWantsReview({ truth: { verdict: "out" }, onFieldOut: false, reviewing: "fielding", rng: seq(0.5) }), true);
  assert.equal(cpuWantsReview({ truth: { verdict: "out" }, onFieldOut: true, reviewing: "batting", rng: seq(0.5) }), false);
  assert.equal(cpuWantsReview({ truth: { verdict: "notOut" }, onFieldOut: true, reviewing: "batting", rng: seq(0.5) }), true);
});

test("run-out margins agree with the scorer's out-of-ground rule", () => {
  for (let p = 0.05; p < 3; p += 0.013) {
    for (const end of ["A", "B"]) {
      const { margin } = runOutMargin(p, end);
      const out = outOfGround(p, end);
      if (Math.abs(margin) < 0.02) continue;
      /* the bat reaches 0.55 m ahead: out of ground by the body rule can still be in by the bat */
      if (margin < 0) assert.ok(out, `p=${p.toFixed(3)} end=${end} margin=${margin.toFixed(2)}`);
    }
  }
  assert.ok(REFER_MARGIN > 0.2 && REFER_MARGIN < 0.6);
  assert.ok(ENDS.A.crease > 1);
});

test("edge detection: near the bat usually an edge, well clear never a spike", () => {
  const near = edgeCheck(0, seq(0.3, 0.5));
  assert.equal(near.edge, true);
  assert.ok(near.spike > 0.5);
  const far = edgeCheck(1, seq(0.5, 0.5));
  assert.equal(far.edge, false);
  assert.ok(far.spike < 0.15);
});

test("ball tracking: a left-hander's sides are mirrored", () => {
  /* his leg side is -x: pitching there is never out, pitching at +x is outside off */
  assert.equal(lbwTracking(delivery(-0.3, 0, 0.3), { x: 0, y: 0.3, z: 0.8 }, { hand: -1 }).pitching, "outsideLeg");
  assert.equal(lbwTracking(delivery(-0.3, 0, 0.3), { x: 0, y: 0.3, z: 0.8 }, { hand: -1 }).verdict, "notOut");
  assert.equal(lbwTracking(delivery(0.3, 0, 0.3), { x: 0, y: 0.3, z: 0.8 }, { hand: -1 }).pitching, "outsideOff");
  assert.equal(lbwTracking(delivery(0.3, 0, 0.3), { x: 0, y: 0.3, z: 0.8 }, { hand: -1 }).verdict, "out");
});

test("ball tracking: no shot offered, struck outside off, hitting is out", () => {
  const hit = { x: -0.3, y: 0.3, z: 0.8 };
  assert.equal(lbwTracking(delivery(-0.2, 0, 0.3), hit, { shot: true }).verdict, "notOut");
  const t = lbwTracking(delivery(-0.2, 0, 0.3), hit, { shot: false });
  assert.equal(t.impact, "noShot");
  assert.equal(t.verdict, "out");
  /* outside leg is never out, shot or not */
  assert.equal(lbwTracking(delivery(0, 0, 0.3), { x: 0.3, y: 0.3, z: 0.8 }, { shot: false }).verdict, "notOut");
  /* and a left-hander's off side is +x */
  assert.equal(lbwTracking(delivery(0.2, 0, 0.3), { x: 0.3, y: 0.3, z: 0.8 }, { hand: -1, shot: false }).verdict, "out");
});

test("run outs: a dive grounds the bat further ahead", () => {
  /* half a metre short running in: out; the same spot diving: in */
  const p = 0.93;
  const run = runOutMargin(p, "B");
  const dive = runOutMargin(p, "B", { A: 1.45, B: 1.45 });
  assert.ok(dive.margin > run.margin + 0.8, `dive ${dive.margin} vs run ${run.margin}`);
  /* only the diver gets the reach */
  const other = runOutMargin(p, "B", { A: 0.55, B: 1.45 });
  assert.equal(other.margin, run.margin, "the batter near B started at A, so B's dive does not help him");
});
