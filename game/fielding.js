/* ==========================================================================
   Fielding and running between the wickets for the practice match.
   Plain maths, no graphics (like ball.js), so the 3D match and the CPU's
   running decisions share one model.

   Coordinates as in ball.js: striker's stumps at z = 0, bowler's stumps at
   z = 20.12, off side -x for the right-handed batter. Times are seconds from
   the moment the bat meets the ball.
   ========================================================================== */
import { PITCH, sampleAt, velocityAt } from "./ball.js";

/* The two ends. "ground" is where a batter stands when he is home. */
export const ENDS = {
  /* home is just behind the popping crease (1.22 in from the stumps), bat
     grounded over it; it was the best part of a metre further back */
  A: { stumps: 0, crease: PITCH.poppingCrease, ground: { x: 0.5, z: 0.9 }, sign: -1 },
  B: { stumps: PITCH.length, crease: PITCH.length - PITCH.poppingCrease, ground: { x: 0.95, z: PITCH.length - 0.9 }, sign: 1 }
};

/* Running: one run (ground to ground, including the turn) takes RUN_TIME;
   the striker sets off RUN_DELAY after playing the shot. */
export const RUN_TIME = 3.0;
export const RUN_DELAY = 0.3;
const RUN_LEN = ENDS.B.ground.z - ENDS.A.ground.z;
/* fraction of a run at which the bat is grounded over the far crease */
export const CREASE_AT = (ENDS.B.crease - ENDS.A.ground.z) / RUN_LEN;

const FIELDER_SPEED = 6.4;      /* m/s flat out */
const REACT = 0.28;             /* s before a fielder moves */
const THROW_SPEED = 27;         /* m/s */
const PICKUP = 0.57;            /* pick up to release (the pickup_throw clip) */
const GATHER = 0.22;            /* take the throw and break the stumps */

/* A normal field for a right-handed batter. Keeper and bowler are fielders too. */
/* Angle of a spot from the striker: 0 straight down the ground, + to leg. */
export function angleFromBat(p) { return Math.atan2(p.x, p.z - 0.55); }

/* The middle of the widest gap in the field inside [lo, hi] (radians). */
export function bestGap(field, lo, hi) {
  const angles = field.filter((f) => f.role === "fielder" && Math.hypot(f.x, f.z) > 8 && f.z > -2).map(angleFromBat);
  let best = (lo + hi) / 2, score = -1;
  for (let a = lo; a <= hi; a += 0.02) {
    const gap = Math.min(...angles.map((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))));
    if (gap > score) { score = gap; best = a; }
  }
  return best;
}

/* ---------- field settings ----------
   Nine fielders besides the keeper and the bowler. Spots are named the way a
   captain would; x: off side negative (right-handed batter), z: towards the
   bowler's end. The 30-yard circle is a capsule round the pitch. */
const SPOT = (id, name, x, z) => ({ id, name, x, z });
export const FIELD_PRESETS = {
  balanced: { label: "Balanced", spots: [SPOT("slip", "Slip", -1.9, -6.6), SPOT("point", "Point", -21, 2), SPOT("cover", "Cover", -23, 13), SPOT("midoff", "Mid-off", -9, 31), SPOT("midon", "Mid-on", 9, 31), SPOT("midwicket", "Midwicket", 22, 13), SPOT("square", "Square leg", 24, -1), SPOT("fine", "Fine leg", 15, -42), SPOT("deepmw", "Deep midwicket", 42, 40)] },
  attacking: { label: "Attacking", spots: [SPOT("slip", "First slip", -1.9, -6.6), SPOT("slip2", "Second slip", -3.3, -6.2), SPOT("gully", "Gully", -7.5, -3.5), SPOT("point", "Point", -18, 2), SPOT("cover", "Cover", -19, 13), SPOT("midoff", "Mid-off", -8, 26), SPOT("midon", "Mid-on", 8, 26), SPOT("square", "Square leg", 18, 0), SPOT("fine", "Fine leg", 14, -40)] },
  defensive: { label: "Defensive", spots: [SPOT("point", "Point", -22, 2), SPOT("cover", "Cover", -24, 13), SPOT("deepcover", "Deep cover", -48, 32), SPOT("longoff", "Long-off", -20, 60), SPOT("longon", "Long-on", 20, 60), SPOT("deepmw", "Deep midwicket", 47, 36), SPOT("square", "Square leg", 25, 0), SPOT("deepsq", "Deep square leg", 55, -6), SPOT("fine", "Fine leg", 17, -52)] },
  offside: { label: "Off-side", spots: [SPOT("slip", "Slip", -1.9, -6.6), SPOT("point", "Point", -21, 2), SPOT("cover", "Cover", -23, 13), SPOT("extracover", "Extra cover", -15, 22), SPOT("midoff", "Mid-off", -9, 31), SPOT("deepcover", "Deep cover", -48, 32), SPOT("thirdman", "Third man", -30, -50), SPOT("midon", "Mid-on", 9, 31), SPOT("square", "Square leg", 22, 0)] },
  legside: { label: "Leg-side", spots: [SPOT("slip", "Slip", -1.9, -6.6), SPOT("point", "Point", -21, 2), SPOT("midoff", "Mid-off", -9, 31), SPOT("midon", "Mid-on", 9, 31), SPOT("midwicket", "Midwicket", 20, 15), SPOT("square", "Square leg", 23, 0), SPOT("shortfine", "Short fine leg", 8, -12), SPOT("deepmw", "Deep midwicket", 45, 40), SPOT("deepsq", "Deep square leg", 55, -5)] },
  spin: { label: "Spin", spots: [SPOT("slip", "Slip", -1.3, -1.6), SPOT("shortleg", "Short leg", 3, 2.2), SPOT("point", "Point", -18, 2), SPOT("cover", "Cover", -20, 14), SPOT("midoff", "Mid-off", -9, 28), SPOT("midon", "Mid-on", 9, 28), SPOT("midwicket", "Midwicket", 20, 13), SPOT("deepmw", "Deep midwicket", 44, 38), SPOT("fine", "Fine leg", 15, -40)] },
  death: { label: "Death", spots: [SPOT("thirdman", "Third man", -30, -52), SPOT("deeppoint", "Deep point", -55, 5), SPOT("deepcover", "Deep cover", -48, 35), SPOT("longoff", "Long-off", -20, 62), SPOT("longon", "Long-on", 20, 62), SPOT("deepmw", "Deep midwicket", 48, 38), SPOT("deepsq", "Deep square leg", 56, -8), SPOT("fine", "Fine leg", 18, -55), SPOT("point", "Point", -21, 2)] }
};
export const CIRCLE_R = 27.43;

/* inside the 30-yard circle (a capsule round the pitch) */
export function insideCircle(p) {
  const z = Math.max(0, Math.min(PITCH.length, p.z));
  return Math.hypot(p.x, p.z - z) <= CIRCLE_R;
}

/* how many fielders may stand outside the circle in this over
   (T20 powerplay: first 30% of overs 2, then 5; ODI: first 20% 2, to 80% 4, then 5) */
export function circleLimit(format, overIndex, fullOvers) {
  if (format === "Test") return 9;                 /* no fielding circle in a Test */
  const k = overIndex / Math.max(1, fullOvers);
  if (format === "ODI") return k < 0.2 ? 2 : k < 0.8 ? 4 : 5;
  return overIndex < Math.max(1, Math.round(fullOvers * 0.3)) ? 2 : 5;
}

/* pull the deepest fielders in until the field is legal */
export function enforceCircle(spots, limit) {
  const out = spots.map((s) => ({ ...s }));
  const mid = PITCH.length / 2;
  for (;;) {
    const outside = out.filter((s) => !insideCircle(s)).sort((a, b) => Math.hypot(b.x, b.z - mid) - Math.hypot(a.x, a.z - mid));
    if (outside.length <= limit) return out;
    const s = outside[0];
    const z = Math.max(0, Math.min(PITCH.length, s.z));
    const len = Math.hypot(s.x, s.z - z) || 1;
    s.x = s.x / len * (CIRCLE_R - 3);
    s.z = z + (s.z - z) / len * (CIRCLE_R - 3);
  }
}

/* a gap on the leg side: one fielder or none deep on the leg side */
export function legGap(spots) {
  return spots.filter((s) => s.x > 6 && Math.hypot(s.x, s.z - PITCH.length / 2) > 30).length <= 1;
}

/* keeper and bowler round any nine spots */
export function withKeeperAndBowler(spots, spin) {
  return [
    { id: "keeper", name: "Wicketkeeper", role: "keeper", x: 0.15, z: spin ? -1.1 : -6.2 },
    ...spots.map((s) => ({ ...s, role: "fielder" })),
    { id: "bowler", name: "Bowler", role: "bowler", x: -0.8, z: PITCH.length - 1.6 }
  ];
}

export function fieldPositions(spin, preset = spin ? "spin" : "balanced") {
  return withKeeperAndBowler((FIELD_PRESETS[preset] || FIELD_PRESETS.balanced).spots, spin);
}

/* When a fielder starting at f could stand at p. */
function reachTime(f, p) {
  return REACT + Math.hypot(p.x - f.x, p.z - f.z) / FIELDER_SPEED;
}
/* running to take a catch is slower: the fielder has to read the ball off the bat
   and keep his eyes on it; he has his hands to it about a metre from his body */
const CATCH_REACT = 0.5, CATCH_SPEED = 5.4, HANDS = 1.0;
function catchTime(f, p) {
  return CATCH_REACT + Math.max(0, Math.hypot(p.x - f.x, p.z - f.z) - HANDS) / CATCH_SPEED;
}

/* Play a hit ball out against the field.
   skill: 0 (club) .. 1 (international) fielding side.
   Returns one of
     { kind: "caught", t, fielder, at, dive }
     { kind: "boundary", t, six }
     { kind: "fielded", t (ball reaches the fielder), fielder, at, arrive (fielder there), collect, release, dropped, fumble } */
export function playOut(flight, field, rng, skill = 0.5, { noCatch = false } = {}) {
  const samples = flight.samples;
  const landT = flight.firstLanding ? flight.firstLanding.t : 0;
  const ropeT = flight.overRope ? flight.overRope.t : Infinity;
  let lastT = -1, dropped = null;
  const shortOf = new Set();      /* fielders who ran and didn't get there */
  for (const s of samples) {
    if (s.t - lastT < 1 / 60 && s !== samples[samples.length - 1]) continue;
    lastT = s.t;
    if (s.t >= ropeT) return { kind: "boundary", t: ropeT, six: flight.overRope.inAir };
    const inAir = s.t < landT;
    const dist = Math.hypot(s.x, s.z);
    for (let i = 0; i < field.length; i++) {
      const f = field[i];
      if (dropped && dropped.fielder === i && s.t < dropped.t + 0.9) continue;
      if (inAir && shortOf.has(i)) continue;
      const need = reachTime(f, s);
      const slack = s.t - need;
      if (inAir && noCatch) continue;
      if (inAir) {
        /* catchable between the knees and an outstretched hand, only by a fielder
           who can get there; the further he runs (or dives) the harder it is */
        const slackC = s.t - catchTime(f, s);
        if (s.y > 0.2 && s.y < 2.4 && slackC > -0.12 && !dropped) {
          const dive = slackC < 0.08;
          const run = Math.max(0, Math.hypot(s.x - f.x, s.z - f.z) - HANDS);
          /* a hard-hit ball at a fielder is a sharp chance, not a sitter */
          const pace = speedAt(samples, s.t);
          let p = 0.8 + skill * 0.1 - run * 0.035 - (dive ? 0.38 : 0) - (s.y < 0.45 || s.y > 2.2 ? 0.12 : 0) - Math.max(0, pace - 18) * 0.018;
          if (f.role === "keeper") p += 0.04;
          if (rng() < Math.max(0.04, p)) return { kind: "caught", t: s.t, fielder: i, at: { x: s.x, y: s.y, z: s.z }, dive };
          /* a long chase or a dive that comes up short is not a drop: it lands safe */
          if (dive || run > 6) { shortOf.add(i); continue; }
          dropped = { fielder: i, t: s.t };
          continue;
        }
      } else if (slack >= 0 && s.y < 0.9) {
        /* ground fielding: a fast ball can only be stopped by a fielder close to
           its line (a dive at most); slower balls can be cut off from further away */
        const speed = speedAt(samples, s.t);
        if (speed > 15 && Math.hypot(s.x - f.x, s.z - f.z) > 2.4 + slack * 3) continue;
        const fumble = rng() < Math.max(0.02, 0.1 - skill * 0.06) + (speed > 24 ? 0.12 : 0);
        if (fumble && dist < PITCH.boundary - 6 && speed > 24) continue;    /* misfield: through him */
        return fielded(i, s, need, fumble ? 0.8 : 0, dropped);
      }
    }
  }
  /* the ball stopped short of everyone: the nearest fielder runs to it */
  const end = samples[samples.length - 1];
  let best = 0, bestT = Infinity;
  field.forEach((f, i) => { const t = reachTime(f, end); if (t < bestT) { bestT = t; best = i; } });
  return fielded(best, end, bestT, 0, dropped, Math.max(end.t, bestT));

  function fielded(i, s, need, fumble, wasDropped, at = s.t) {
    const arrive = need;
    const collect = Math.max(at, arrive) + fumble;
    /* the way the ball is travelling as he gets to it: he faces it and takes it in his hands */
    const v = velocityAt(samples, Math.max(0, s.t - 0.03), 0.03);
    return { kind: "fielded", t: s.t, fielder: i, at: { x: s.x, y: Math.min(s.y, 0.6), z: s.z }, vel: { x: v.x, z: v.z }, arrive, collect, release: collect + PICKUP, fumble: fumble > 0,
      dropped: !!wasDropped, dropT: wasDropped ? wasDropped.t : null, dropper: wasDropped ? wasDropped.fielder : null };
  }
}

function speedAt(samples, t) {
  const a = sampleAt(samples, t), b = sampleAt(samples, t + 0.05);
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.05;
}

/* When a throw from p, released at `release`, has the bails off at an end.
   Fielders within a few metres of the stumps run in and break them. */
export function ballAtEnd(fielding, field, endKey) {
  const end = ENDS[endKey];
  const p = fielding.at;
  const d = Math.hypot(p.x, p.z - end.stumps);
  if (d < 4) return { t: fielding.collect + 0.25 + d / 5, throwTime: 0, run: true };
  const throwTime = d / THROW_SPEED + 0.08;
  return { t: fielding.release + throwTime + GATHER, throwTime, run: false };
}

/* ---------- the batters' runs ----------
   p counts runs in progress: 0 = both home, 1.5 = half way through the second.
   The striker starts at end A; on even whole runs he is home at A again. */
export function runnerZ(p, startEnd) {
  const k = Math.floor(p), f = p - k;
  const fromA = (startEnd === "A") === (k % 2 === 0);
  const a = fromA ? ENDS.A.ground : ENDS.B.ground, b = fromA ? ENDS.B.ground : ENDS.A.ground;
  const bulge = (fromA ? 0.55 : -1.5) * Math.sin(Math.PI * f);
  return { x: a.x + (b.x - a.x) * f + bulge, z: a.z + (b.z - a.z) * f, heading: fromA ? "B" : "A", f };
}

/* Is the batter nearer to endKey out of his ground at progress p? */
export function outOfGround(p, endKey) {
  const k = Math.floor(p), f = p - k;
  if (f === 0) return null;
  /* both batters are on the pitch; find who is nearer this end */
  const striker = runnerZ(p, "A"), other = runnerZ(p, "B");
  const endZ = ENDS[endKey].stumps;
  const near = Math.abs(striker.z - endZ) <= Math.abs(other.z - endZ) ? { who: "A", r: striker } : { who: "B", r: other };
  const inGround = endKey === "A" ? near.r.z <= ENDS.A.crease : near.r.z >= ENDS.B.crease;
  return inGround ? null : near.who;          /* "A" = the batter who started at A */
}

/* Time (from the shot) at which run n is complete, running flat out. */
export function runDoneAt(n) {
  return RUN_DELAY + (n - 1 + CREASE_AT) * RUN_TIME;
}

/* How many runs a sensible batting pair takes against this fielding.
   risk: > 0 cuts it finer (and is sometimes run out). */
export function chooseRuns(fielding, field, risk = 0) {
  if (fielding.kind !== "fielded") return 0;
  const back = Math.min(ballAtEnd(fielding, field, "A").t, ballAtEnd(fielding, field, "B").t);
  let n = 0;
  while (n < 3 && runDoneAt(n + 1) + 0.35 - risk < back) n++;
  return n;
}

/* Where the fielder throws: the end where a batter is furthest from home
   when the ball gets there; to the keeper if nobody is in danger. */
export function throwEnd(fielding, field, runnerP, runnerTarget, now) {
  let best = null;
  for (const key of ["A", "B"]) {
    const arrive = ballAtEnd(fielding, field, key).t;
    const pThen = Math.min(runnerTarget, runnerP + Math.max(0, arrive - now) / RUN_TIME);
    const out = outOfGround(pThen, key);
    if (out) {
      const short = Math.min(runnerTarget, Math.ceil(pThen - 1e-6)) - pThen;
      if (!best || short > best.short) best = { key, short };
    }
  }
  if (best) return best.key;
  return fielding.at.z > PITCH.length + 8 ? "B" : "A";
}
