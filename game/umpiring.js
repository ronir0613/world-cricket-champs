/* ==========================================================================
   Umpiring: appeals, the on-field umpire, ball tracking, run-out margins and
   the decision review system. Plain maths, no graphics (like ball.js), so it
   can be tested in Node and the simulator could use it too.

   Coordinates as in ball.js: striker's stumps at z = 0, off side -x for the
   right-handed batter, y up, metres.

   lbwTracking(delivery, impact)   ball tracking for a pad hit:
     { pitching: "inLine"|"outsideOff"|"outsideLeg",
       impact:   "inLine"|"outside"|"umpiresCall",
       wickets:  "hitting"|"missing"|"umpiresCall",
       projected: { x, y }  where the ball would have passed the stumps,
       verdict: "out"|"notOut"|"umpiresCall" }
   edgeCheck(gap, rng)            a faint edge or not, for a caught-behind
                                  appeal: { edge, spike } (spike 0..1 for the
                                  edge-detection trace)
   onField(truth, rng, opts)      what the umpire in the middle gives:
                                  truth.verdict out / notOut / umpiresCall
   reviewResult(onFieldOut, truth) after the third umpire:
                                  { out, overturned, umpiresCall, kept }
                                  (kept: the side that reviewed keeps it)
   runOutMargin(p, endKey)        metres the batter nearer endKey is in (+)
                                  or short (-) of his ground at progress p
   createReviews(perInnings)      reviews left per side for the innings
   cpuWantsReview(...)            whether the CPU side asks for a review
   ========================================================================== */
import { PITCH } from "./ball.js?v=11";
import { ENDS, runnerZ } from "./fielding.js?v=7";

export const REVIEWS_PER_INNINGS = 1;
/* a run out or stumping closer than this goes to the third umpire */
export const REFER_MARGIN = 0.35;
/* the stumps as ball tracking sees them: the ball hits if its edge touches */
const HALF = PITCH.stumpHalfWidth;
const TOP = PITCH.stumpHeight;
const R = PITCH.ballRadius;

/* ---------- LBW ---------- */
/* opts.hand: 1 right-hander, -1 left-hander (his leg side is -x, so the
   sides are judged in his own frame). opts.shot: false when he offered no
   shot, so a hit outside the line of off stump can still be out (Law 36). */
export function lbwTracking(delivery, impact, { hand = 1, shot = true } = {}) {
  const H = hand === -1 ? -1 : 1;
  const bounce = delivery.bounce;
  /* pitching: outside the batter's leg stump is never out */
  let pitching = "inLine";
  if (bounce && bounce.x * H > HALF + R) pitching = "outsideLeg";
  else if (bounce && bounce.x * H < -(HALF + R)) pitching = "outsideOff";
  /* impact: in line with the stumps; within half a ball of the edge is the umpire's call */
  const ix = Math.abs(impact.x);
  let impactZone = ix <= HALF - R ? "inLine" : ix <= HALF + R ? "umpiresCall" : "outside";
  /* struck outside off with no shot played: the line does not save him */
  if (!shot && impactZone !== "inLine" && impact.x * H < 0) impactZone = "noShot";
  /* where it would have gone: the delivery's own path past the batter */
  const projected = delivery.crossed ? { x: delivery.crossed.x, y: delivery.crossed.y } : { x: impact.x, y: impact.y };
  const px = Math.abs(projected.x), py = projected.y;
  let wickets;
  if (px > HALF + R || py > TOP + R) wickets = "missing";
  else if (px > HALF - R * 0.2 || py > TOP - R * 0.2) wickets = "umpiresCall";  /* clipping: less than half the ball */
  else wickets = "hitting";
  let verdict;
  if (pitching === "outsideLeg" || impactZone === "outside" || wickets === "missing") verdict = "notOut";
  else if (impactZone === "umpiresCall" || wickets === "umpiresCall") verdict = "umpiresCall";
  else verdict = "out";
  return { pitching, impact: impactZone, wickets, projected, impactAt: { x: impact.x, y: impact.y, z: impact.z }, verdict };
}

/* ---------- caught behind ---------- */
/* gap: how near the ball passed the bat (0 = right on the edge, 1 = well clear) */
export function edgeCheck(gap, rng) {
  const edge = rng() < Math.max(0.08, 0.7 - gap * 0.9);
  return { edge, spike: edge ? 0.55 + rng() * 0.45 : rng() * 0.12, verdict: edge ? "out" : "notOut" };
}

/* ---------- the umpire in the middle ---------- */
/* right most of the time; a 50-50 on the marginal ones */
export function onField(truth, rng, { skill = 0.86 } = {}) {
  if (truth.verdict === "umpiresCall") return rng() < 0.5;
  const right = rng() < skill;
  return truth.verdict === "out" ? right : !right;
}

/* ---------- the review ---------- */
export function reviewResult(onFieldOut, truth) {
  if (truth.verdict === "umpiresCall") return { out: onFieldOut, overturned: false, umpiresCall: true, kept: true };
  const out = truth.verdict === "out";
  const overturned = out !== onFieldOut;
  return { out, overturned, umpiresCall: false, kept: overturned };
}
/* how long the third umpire takes: a clear one is quick */
export function reviewPace(truth, rng) {
  if (truth.kind === "runout" || truth.kind === "stumped") return Math.abs(truth.margin) > 0.15 ? "quick" : "long";
  if (truth.verdict === "umpiresCall") return "long";
  return rng() < 0.55 ? "quick" : "long";
}

/* ---------- run outs and stumpings ---------- */
/* metres the batter nearer endKey has grounded past (+) or is short of (-) the crease */
/* reach: how far ahead of his body the bat grounds (0.55 m running in; more
   when he dives) - a number, or { A, B } per batter */
export function runOutMargin(p, endKey, reachBy = 0.55) {
  const a = runnerZ(p, "A"), b = runnerZ(p, "B");
  const endZ = ENDS[endKey].stumps;
  const near = Math.abs(a.z - endZ) <= Math.abs(b.z - endZ) ? { who: "A", r: a } : { who: "B", r: b };
  /* the bat reaches about 0.55 m ahead of the body when running in */
  const reach = typeof reachBy === "number" ? reachBy : (reachBy[near.who] ?? 0.55);
  const margin = endKey === "A" ? ENDS.A.crease - (near.r.z - reach) : (near.r.z + reach) - ENDS.B.crease;
  return { who: near.who, margin };
}
export function runOutTruth(margin, kind = "runout") {
  return { kind, margin, verdict: margin < 0 ? "out" : "notOut" };
}

/* ---------- reviews per side ---------- */
export function createReviews(perInnings = REVIEWS_PER_INNINGS) {
  const left = new Map();
  const key = (inningsIndex, team) => `${inningsIndex}:${team}`;
  return {
    left(inningsIndex, team) { return left.has(key(inningsIndex, team)) ? left.get(key(inningsIndex, team)) : perInnings; },
    use(inningsIndex, team, kept) {
      if (kept) return;
      left.set(key(inningsIndex, team), Math.max(0, this.left(inningsIndex, team) - 1));
    }
  };
}

/* the CPU side asks for a review when it believes the umpire got it wrong:
   it reads the truth through a haze (skill 0..1) */
export function cpuWantsReview({ truth, onFieldOut, reviewing, rng, skill = 0.6, left = 1 }) {
  if (left <= 0) return false;
  const wrongForUs = reviewing === "batting" ? onFieldOut : !onFieldOut;
  if (!wrongForUs) return false;
  const actually = truth.verdict === "out" ? 1 : truth.verdict === "umpiresCall" ? 0.5 : 0;
  /* how strongly the side feels it should be overturned */
  const belief = reviewing === "batting" ? 1 - actually : actually;
  const p = 0.12 + 0.7 * belief * (0.5 + skill * 0.5);
  return rng() < p;
}
