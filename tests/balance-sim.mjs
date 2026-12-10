/* ==========================================================================
   Batting balance simulator: plays deliveries through the game's own batting
   (ball.js resolveShot, shots.js pickShot) and fielding (fielding.js playOut,
   chooseRuns) code, for a few batting styles, and reports per-over numbers.

   Used by tests/balance.test.mjs (target ranges) and runnable by hand:
     node tests/balance-sim.mjs [level] [balls]
   ========================================================================== */
import { makeRng, planDelivery, planCustomDelivery, resolveShot, contactPlan, SWING_LEAD } from "../game/ball.js";
import { cpuTimingSpread } from "../game/cpu-bat.js";
import { pickShot, shotSuit } from "../game/shots.js";
import { fieldPositions, playOut, chooseRuns, bestGap } from "../game/fielding.js";

const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const dir = (deg) => ({ x: Math.sin(deg * Math.PI / 180), y: Math.cos(deg * Math.PI / 180) });

/* a batter who reads the line (and misreads one in five) */
function readAim(plan, rng) {
  const x = plan.at.x;
  let deg = x < -0.26 ? -90 : x < -0.1 ? -45 : x > 0.2 ? 90 : x > 0.06 ? 45 : 0;
  if (plan.at.y > 1.05) deg = 90;
  if (rng() < 0.2) deg += rng() < 0.5 ? 45 : -45;
  return dir(deg);
}

/* Batting styles. sd: timing error (s) of the press; loft: share of lofted shots.
   aimed: a decent player on a touch screen who lofts balls in the hitting zone;
   slog: lofts every ball; newbie: wide timing; cpu: practice-match.js cpuBat
   (timing from game/cpu-bat.js against the ball bowled, lofts 12%, blocks
   some good balls). LBW is not modelled here: the match adds those. */
export const STYLES = {
  aimed: { sd: 0.045, loft: 0.6, aim: "read", pick: true },
  auto: { sd: 0.045, loft: 0.25, aim: "auto" },
  slog: { sd: 0.045, loft: 1, aim: "read" },
  newbie: { sd: 0.07, loft: 0.25, aim: "read" },
  cpu: { cpu: true, loft: 0.12, aim: "read" }
};

/* A human bowler aiming on a good length around off stump, releasing on the
   meter: perfect (|m| < 0.2) a share `perfect` of the time; the release error
   spreads the ball as practice-match.js lockRelease does. */
function goodBall(bowling, level, rng, perfect) {
  const m = rng() < perfect ? rng.range(-0.19, 0.19) : rng.range(0.2, 0.7) * (rng() < 0.5 ? -1 : 1);
  const err = Math.abs(m), spread = err < 0.2 ? 0.05 : err < 0.55 ? 0.35 : 0.9, ang = rng() * Math.PI * 2;
  const spin = bowling === "spin";
  const targetZ = (spin ? rng.range(2.8, 4.2) : rng.range(4.0, 6.0)) + Math.sin(ang) * spread * (spin ? 0.9 : 1.6);
  const targetX = rng.range(-0.25, 0.0) + Math.cos(ang) * spread * 0.32;
  const pickOne = (list) => list[Math.floor(rng() * list.length)];
  const variation = spin ? pickOne(["off", "leg", "arm"]) : pickOne(["seam", "in", "out", "slower"]);
  const d = planCustomDelivery({ spin, variation, speedKmh: spin ? 84 : 132, targetX, targetZ, levelName: level, rng });
  return { d, meter: m };
}

/* bowler: "average" (the CPU's own spread of lines and lengths) or "good" */
export function simulate({ level = "Domestic", style = "aimed", balls = 1500, seed = 21, bowling = "pace", preset, bowler = "average", perfect = 0.6 } = {}) {
  const s = typeof style === "string" ? STYLES[style] : style;
  const rng = makeRng(seed);
  const field = fieldPositions(bowling === "spin", preset);
  const place = (lo, hi) => bestGap(field, lo, hi);
  const skill = level === "International" ? 0.9 : level === "Domestic" ? 0.6 : 0.3;
  let runs = 0, outs = 0, dots = 0, fours = 0, sixes = 0;
  for (let i = 0; i < balls; i++) {
    let d, meter = null;
    if (bowler === "good") ({ d, meter } = goodBall(bowling, level, rng, perfect));
    else d = planDelivery(bowling, level, rng);
    const p0 = contactPlan(d, null);
    /* "pick" lofts the balls in the hitting zone (full but not a yorker, or short to pull) and
       rarely anything else; otherwise loft is a share of every ball */
    const hitZone = d.bounce && d.bounce.z > 1.2 && (d.bounce.z < (bowling === "spin" ? 2.6 : 3.0) || d.bounce.z > (bowling === "spin" ? 4.6 : 6.6));
    const loftP = s.pick ? (hitZone ? s.loft : s.loft * 0.15) : s.loft;
    let shot = rng() < loftP ? "loft" : "ground";
    const good = Math.abs(p0.at.x) < 0.16 && d.bounce && d.bounce.z > 3.5 && d.bounce.z < 6.6 && !d.spin;
    if (s.cpu && good && rng() < 0.35) shot = "defend";
    const sd = s.cpu ? cpuTimingSpread({ delivery: d, atx: p0.at.x, meter, level }) : s.sd;
    const aim = s.aim === "auto" ? { x: 0, y: 0 } : readAim(p0, rng);
    const info = pickShot({ aim, shot, plan: p0 });
    const r = resolveShot(d, { pressTime: p0.t - SWING_LEAD[shot] + gauss(rng) * sd, shot, aim, angle: info.angle, front: info.front,
      family: info.family, auto: info.auto, suit: shotSuit(info, contactPlan(d, info.front), d), place }, level, rng, { field: true });
    if (r.out) { outs++; continue; }
    if (!r.flight) { dots++; continue; }
    const o = playOut(r.flight, field, rng, skill);
    if (o.kind === "caught") { outs++; continue; }
    if (o.kind === "boundary") { if (o.six) { sixes++; runs += 6; } else { fours++; runs += 4; } continue; }
    const n = chooseRuns(o, field);
    runs += n;
    if (!n) dots++;
  }
  const overs = balls / 6;
  const ballsPerWicket = balls / Math.max(1, outs);
  /* a 20-over innings at this rate: it ends at 120 balls or 10 wickets */
  const inningsBalls = Math.min(120, 10 * ballsPerWicket);
  return { level, balls, runsPerOver: runs / overs, ballsPerWicket, runsPerWicket: runs / Math.max(1, outs), dotShare: dots / balls,
    foursPerOver: fours / overs, sixesPerOver: sixes / overs, t20Total: (runs / balls) * inningsBalls };
}

if (process.argv[1] && process.argv[1].endsWith("balance-sim.mjs")) {
  const level = process.argv[2] || "Domestic", balls = +process.argv[3] || 1500;
  for (const bowler of ["average", "good"]) {
    const r = simulate({ level, style: "cpu", balls, bowler });
    console.log(`${level.padEnd(13)} CPU v ${bowler.padEnd(7)} bowler ${r.runsPerOver.toFixed(1).padStart(5)} rpo  ${r.ballsPerWicket.toFixed(0).padStart(3)} balls/wkt  dots ${(100 * r.dotShare).toFixed(0)}%`);
  }
  for (const style of Object.keys(STYLES).filter((k) => k !== "cpu")) {
    const r = simulate({ level, style, balls });
    console.log(`${level.padEnd(13)} ${style.padEnd(7)} ${r.runsPerOver.toFixed(1).padStart(5)} rpo  ${r.ballsPerWicket.toFixed(0).padStart(3)} balls/wkt  ${r.runsPerWicket.toFixed(0).padStart(3)} runs/wkt  dots ${(100 * r.dotShare).toFixed(0)}%  4s ${r.foursPerOver.toFixed(2)}  6s ${r.sixesPerOver.toFixed(2)}  T20 ~${r.t20Total.toFixed(0)}`);
  }
}
