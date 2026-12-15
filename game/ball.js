/* ==========================================================================
   Ball physics and shot rules for Practice Nets. Plain maths, no graphics,
   so it can be tested on its own.

   World units are metres and seconds. The striker's stumps are at z = 0,
   the bowler's stumps at z = 20.12. y is up. The batter is right-handed:
   the off side is -x (left of the broadcast camera), the leg side is +x.
   ========================================================================== */

export const PITCH = {
  length: 20.12,
  poppingCrease: 1.22,
  stumpHalfWidth: 0.114,
  stumpHeight: 0.711,
  ballRadius: 0.036,
  boundary: 66
};

const G = 9.81;
const DRAG = 0.006;            /* 0.5 * rho * Cd * A / m for a cricket ball */
const STEP = 1 / 240;

/* Difficulty: how fast, how much movement, how wide the timing windows are. */
export const LEVELS = {
  Club:          { pace: [112, 124], spin: [70, 78], move: 0.45, windows: [0.032, 0.07, 0.125], marker: true },
  Domestic:      { pace: [124, 136], spin: [76, 85], move: 0.75, windows: [0.026, 0.058, 0.105], marker: false },
  International: { pace: [135, 149], spin: [82, 92], move: 1.0,  windows: [0.02, 0.048, 0.09],  marker: false }
};

/* Small seeded random generator so a session can be replayed. */
export function makeRng(seed = Date.now()) {
  let s = seed >>> 0 || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  next.range = (a, b) => a + (b - a) * next();
  next.pick = (list) => {
    const total = list.reduce((sum, item) => sum + item.w, 0);
    let roll = next() * total;
    for (const item of list) { roll -= item.w; if (roll <= 0) return item; }
    return list[list.length - 1];
  };
  return next;
}

const PACE_LENGTHS = [
  { label: "Yorker", w: 1, z: [0.2, 1.1] },
  { label: "Full", w: 2, z: [1.6, 3.4] },
  { label: "Good length", w: 4, z: [3.8, 6.4] },
  { label: "Back of a length", w: 2, z: [6.6, 8.2] },
  { label: "Bouncer", w: 1, z: [8.6, 10.4] }
];
const SPIN_LENGTHS = [
  { label: "Full", w: 2, z: [1.2, 2.6] },
  { label: "Good length", w: 4, z: [2.6, 4.4] },
  { label: "Short", w: 1, z: [4.6, 6.2] }
];
const LINES = [
  { label: "Wide outside off", w: 1, x: [-0.62, -0.36] },
  { label: "Outside off", w: 3, x: [-0.34, -0.12] },
  { label: "On the stumps", w: 3, x: [-0.1, 0.1] },
  { label: "Down leg", w: 1, x: [0.14, 0.34] }
];

/* Step the ball through the air with gravity, drag and a sideways force. */
function stepAir(p, v, side, dt) {
  const speed = Math.hypot(v.x, v.y, v.z);
  v.x += (-DRAG * speed * v.x + side) * dt;
  v.y += (-DRAG * speed * v.y - G) * dt;
  v.z += (-DRAG * speed * v.z) * dt;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
}

/* Fly a delivery from release; returns the samples and key moments. */
function flyDelivery(release, velocity, opts) {
  const p = { ...release };
  const v = { ...velocity };
  const samples = [{ t: 0, x: p.x, y: p.y, z: p.z }];
  let t = 0;
  let bounce = null;
  let stumps = null;
  let crossed = null;
  while (t < 2.4 && p.z > -3) {
    const side = bounce ? 0 : opts.swing;
    stepAir(p, v, side, STEP);
    t += STEP;
    if (!bounce && p.y <= PITCH.ballRadius && v.y < 0) {
      p.y = PITCH.ballRadius;
      v.y = -v.y * opts.restitution;
      v.z *= opts.grip;
      v.x = v.x * 0.92 + opts.deviation;
      bounce = { t, x: p.x, z: p.z };
    } else if (bounce && p.y <= PITCH.ballRadius && v.y < 0) {
      p.y = PITCH.ballRadius;
      v.y = -v.y * 0.35;
      v.z *= 0.8;
    }
    if (!crossed && p.z <= 0) {
      crossed = { t, x: p.x, y: p.y };
      if (Math.abs(p.x) < PITCH.stumpHalfWidth + PITCH.ballRadius && p.y < PITCH.stumpHeight + PITCH.ballRadius) stumps = crossed;
    }
    samples.push({ t, x: p.x, y: p.y, z: p.z });
  }
  return { samples, bounce, stumps, crossed };
}

/* The pitch for the match. Each multiplies how the ball comes off the surface:
   restitution (bounce height), grip (pace kept off the pitch), turn (spin),
   seam (movement for pace); a dusty pitch also bounces unevenly. */
export const PITCHES = {
  hard: { label: "Hard", note: "True bounce, quick onto the bat", restitution: 1.1, grip: 1.04, turn: 0.8, seam: 1.05, uneven: 0 },
  dry: { label: "Dry", note: "Some turn, cracks opening up", restitution: 0.96, grip: 0.97, turn: 1.25, seam: 0.9, uneven: 0.03 },
  dusty: { label: "Dusty", note: "Big turn, the odd one keeps low", restitution: 0.9, grip: 0.94, turn: 1.6, seam: 0.8, uneven: 0.07 },
  dead: { label: "Dead", note: "Low and slow, a batting paradise", restitution: 0.82, grip: 0.9, turn: 0.7, seam: 0.6, uneven: 0 },
  green: { label: "Green", note: "Grass on top, the seamers will enjoy it", restitution: 1.04, grip: 1.0, turn: 0.75, seam: 1.5, uneven: 0.02 }
};
let pitchNow = PITCHES.hard;
export function setPitch(name) { pitchNow = PITCHES[name] || PITCHES.hard; return pitchNow; }
/* The air: cloud and humidity help the ball swing. */
export const WEATHER = {
  sunny: { label: "Sunny", swing: 1 },
  overcast: { label: "Overcast", swing: 1.4 },
  humid: { label: "Humid", swing: 1.2 }
};
let airNow = WEATHER.sunny;
export function setWeather(name) { airNow = WEATHER[name] || WEATHER.sunny; return airNow; }
function surface(spin, deviation, rng) {
  const P = pitchNow;
  const uneven = P.uneven ? 1 + (rng() * 2 - 1) * P.uneven : 1;
  return {
    deviation: deviation * (spin ? P.turn : P.seam),
    restitution: (spin ? 0.42 : 0.52) * P.restitution * uneven,
    grip: Math.min(0.99, (spin ? 0.84 : 0.9) * P.grip)
  };
}

/* Extra bounce: now and then a pace ball short of a length hits a hard
   spot (or the seam) and kicks off the surface, steeper than the length
   says, past the batter's shoulder or clean over his head for the keeper to
   jump at. More on a hard or green pitch, never for spin. Raises the
   restitution in opts and says how much (or 0). */
function extraBounce(spin, targetZ, opts, rng) {
  if (spin || targetZ < 6.2) return 0;
  const P = pitchNow;
  const chance = (targetZ > 8.4 ? 0.22 : 0.12) * (P.restitution >= 1.04 ? 1.4 : P.restitution < 0.9 ? 0.4 : 1);
  if (rng() >= chance) return 0;
  const k = rng.range(1.28, 1.62);
  opts.restitution *= k;
  return +(k - 1).toFixed(2);
}

/* Bowler actions the player can pick. Pace actions shift the speed band;
   spin actions fix the way the ball turns. */
export const ACTIONS = {
  pace: [{ id: "auto", label: "Auto" }, { id: "fast", label: "Fast" }, { id: "medium", label: "Medium-fast" }],
  spin: [{ id: "auto", label: "Auto" }, { id: "off", label: "Off-spin" }, { id: "leg", label: "Leg-spin" }]
};
const SPEED_SHIFT = { fast: 6, medium: -10 };

/* Plan one delivery for a drill ("pace" or "spin") at a level, with an
   optional bowler action ("fast", "medium", "off", "leg"; anything else is auto). */
export function planDelivery(drill, levelName, rng, action = "auto") {
  const level = LEVELS[levelName] || LEVELS.Club;
  const spin = drill === "spin";
  const length = rng.pick(spin ? SPIN_LENGTHS : PACE_LENGTHS);
  const line = rng.pick(LINES);
  const paceAction = !spin && SPEED_SHIFT[action] != null ? action : levelName === "International" ? "fast" : "medium";
  const shift = !spin && SPEED_SHIFT[action] != null ? SPEED_SHIFT[action] : 0;
  const speedKmh = Math.round(rng.range(...(spin ? level.spin : level.pace)) + shift);
  const speed = speedKmh / 3.6;
  const targetZ = rng.range(...length.z);
  const targetX = rng.range(...line.x);
  const release = { x: rng.range(0.05, 0.22), y: spin ? rng.range(1.95, 2.1) : rng.range(2.1, 2.3), z: 18.6 };

  /* Movement: pace swings in the air and seams off the pitch; spin turns. */
  const move = level.move;
  let swing = 0, deviation = 0, style = "";
  if (spin) {
    const offSpin = action === "off" ? true : action === "leg" ? false : rng() < 0.5;
    deviation = (offSpin ? 1 : -1) * rng.range(0.4, 1.4) * move;
    style = offSpin ? "Off-spin" : "Leg-spin";
  } else {
    const roll = rng();
    if (roll >= 0.66 && roll < 0.8) {
      /* a cutter: rolled fingers down the side of the ball, slower, no swing,
         it grips and moves off the seam (an off-cutter in to the right-hander) */
      const off = roll < 0.73;
      deviation = (off ? 1 : -1) * rng.range(0.45, 0.85) * move;
      style = off ? "Off-cutter" : "Leg-cutter";
    } else {
      swing = (roll < 0.36 ? -rng.range(0.6, 2.2) * move : roll < 0.66 ? rng.range(0.4, 1.8) * move : 0) * airNow.swing;
      deviation = rng.range(-0.25, 0.25) * move;
      style = swing < -0.3 ? "Outswinger" : swing > 0.3 ? "Inswinger" : "Seam up";
    }
  }
  const opts = { swing, ...surface(spin, deviation, rng) };
  const kick = extraBounce(spin, targetZ, opts, rng);
  const cutSpeed = /cutter/.test(style) ? CUTTER_SLOW : 0;

  return {
    drill, spin, style, speedKmh: speedKmh - cutSpeed, kick,
    action: spin ? (style === "Off-spin" ? "off" : "leg") : paceAction,
    length: length.label, line: line.label,
    marker: level.marker,
    aim: { speed: speed - cutSpeed / 3.6, targetZ, targetX, swing, opts },
    ...solveFlight(release, speed - cutSpeed / 3.6, targetZ, targetX, swing, opts)
  };
}
/* a cutter comes out this much slower (km/h) than the stock ball */
const CUTTER_SLOW = 12;

/* How a delivery should look in the air, for the ball's seam and the trail:
   "out" | "in" (swing), "offcut" | "legcut", "slower", "seam", or a spinner's
   "off" | "leg" | "arm". From the style it was planned with. */
export function readOf(d) {
  if (!d) return "seam";
  const s = d.style || "";
  if (d.spin) return /Leg/.test(s) ? "leg" : /Arm/.test(s) ? "arm" : "off";
  if (/Off-cutter/.test(s)) return "offcut";
  if (/Leg-cutter/.test(s)) return "legcut";
  if (/Slower/.test(s)) return "slower";
  if (/Out/.test(s)) return "out";
  if (/In/.test(s)) return "in";
  return "seam";
}

/* Aim: pick horizontal velocity so the ball heads for the target line
   at the stumps, then solve the vertical speed for the chosen length. */
function solveFlight(release, speed, targetZ, targetX, swing, opts) {
  const dz = release.z - targetZ;
  const vz = -speed * 0.985;
  const tToBounce = dz / speed;
  const lateral = (targetX - release.x) / (release.z / speed) - swing * tToBounce * 0.5;
  let lo = -12, hi = 6, result = null;
  for (let i = 0; i < 28; i++) {
    const vy = (lo + hi) / 2;
    result = flyDelivery(release, { x: lateral, y: vy, z: vz }, opts);
    const landed = result.bounce ? result.bounce.z : -99;
    if (landed > targetZ) lo = vy; else hi = vy;
    if (Math.abs(landed - targetZ) < 0.02) break;
  }
  return { release: { ...release }, ...result };
}

/* A delivery the player bowls: chosen type, speed and target spot on the
   pitch (x = line, z = where it pitches). Same shape as planDelivery. */
export const VARIATIONS = {
  pace: [
    { id: "seam", label: "Seam" },
    { id: "in", label: "Inswinger" },
    { id: "out", label: "Outswinger" },
    { id: "offcut", label: "Off-cutter" },
    { id: "legcut", label: "Leg-cutter" },
    { id: "slower", label: "Slower ball" }
  ],
  spin: [
    { id: "off", label: "Off-break" },
    { id: "leg", label: "Leg-break" },
    { id: "arm", label: "Arm ball" }
  ]
};
export function planCustomDelivery({ spin, variation, speedKmh, targetX, targetZ, levelName, rng }) {
  const level = LEVELS[levelName] || LEVELS.Club;
  const release = { x: 0.15, y: spin ? 2.0 : 2.2, z: 18.6 };
  let swing = 0, deviation = 0, style;
  if (spin) {
    const turn = rng.range(0.7, 1.3);
    if (variation === "leg") { deviation = -turn; style = "Leg-break"; }
    else if (variation === "arm") { swing = rng.range(0.2, 0.5); deviation = rng.range(-0.08, 0.08); style = "Arm ball"; }
    else { deviation = turn; style = "Off-break"; }
  } else {
    deviation = rng.range(-0.2, 0.2);
    if (variation === "in") { swing = rng.range(0.9, 1.8) * airNow.swing; style = "Inswinger"; }
    else if (variation === "out") { swing = -rng.range(0.9, 1.8) * airNow.swing; style = "Outswinger"; }
    else if (variation === "offcut") { deviation = rng.range(0.55, 0.9); style = "Off-cutter"; }
    else if (variation === "legcut") { deviation = -rng.range(0.55, 0.9); style = "Leg-cutter"; }
    else if (variation === "slower") { style = "Slower ball"; }
    else { style = "Seam up"; }
  }
  const opts = { swing, ...surface(spin, deviation, rng) };
  const kick = extraBounce(spin, targetZ, opts, rng);
  const lengthLabel = spin
    ? (targetZ < 2.6 ? "Full" : targetZ < 4.5 ? "Good length" : "Short")
    : (targetZ < 1.2 ? "Yorker" : targetZ < 3.6 ? "Full" : targetZ < 6.5 ? "Good length" : targetZ < 8.4 ? "Back of a length" : "Bouncer");
  const speed = speedKmh / 3.6;
  return {
    drill: spin ? "spin" : "pace", spin, style, speedKmh, action: spin ? (variation === "leg" ? "leg" : "off") : "fast",
    length: lengthLabel, line: targetX < -0.36 ? "Wide outside off" : targetX < -0.12 ? "Outside off" : targetX < 0.12 ? "On the stumps" : "Down leg",
    marker: false, custom: true, kick,
    aim: { speed, targetZ, targetX, swing, opts },
    ...solveFlight(release, speed, targetZ, targetX, swing, opts)
  };
}

/* Same delivery (speed, line, length, movement) released from another
   point: used to match the bowler's hand. */
export function releaseFrom(delivery, release) {
  const a = delivery.aim;
  return { ...delivery, ...solveFlight(release, a.speed, a.targetZ, a.targetX, a.swing, a.opts) };
}

/* Position on a sample path at time t (linear between samples). */
export function sampleAt(samples, t) {
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;
  let lo = 0, hi = samples.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (samples[mid].t <= t) lo = mid; else hi = mid; }
  const a = samples[lo], b = samples[hi];
  const k = (t - a.t) / (b.t - a.t || 1);
  return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
}

/* Velocity (m/s) on a sample path at time t. */
export function velocityAt(samples, t, h = 0.02) {
  const a = sampleAt(samples, Math.max(samples[0].t, t - h)), b = sampleAt(samples, t + h);
  const dt = b.t - a.t || h;
  return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt, z: (b.z - a.z) / dt };
}

/* A delivery's own path stops 3 m behind the striker. This carries it on
   the same way (air, drag, bounces off the turf, then rolling), until it is
   untilZ behind the stumps, stops or leaves the field: for the keeper to
   take, or for it to run away for byes. */
export function carryOn(samples, untilZ = -70) {
  const n = samples.length;
  if (n < 2) return samples;
  const a = samples[n - 2], b = samples[n - 1];
  const dt0 = b.t - a.t || STEP;
  const p = { x: b.x, y: b.y, z: b.z };
  const v = { x: (b.x - a.x) / dt0, y: (b.y - a.y) / dt0, z: (b.z - a.z) / dt0 };
  const out = samples.slice();
  let t = b.t, rolling = false;
  while (p.z > untilZ && t < b.t + 6 && Math.hypot(p.x, p.z) < PITCH.boundary + 2) {
    if (rolling) {
      const s = Math.hypot(v.x, v.z);
      if (s < 0.3) break;
      const k = Math.max(0, s - 3.6 * STEP * 4) / s;
      v.x *= k; v.z *= k;
      p.x += v.x * STEP * 4; p.z += v.z * STEP * 4; t += STEP * 4;
    } else {
      stepAir(p, v, 0, STEP);
      t += STEP;
      if (p.y <= PITCH.ballRadius && v.y < 0) {
        p.y = PITCH.ballRadius;
        v.y = -v.y * 0.38; v.x *= 0.86; v.z *= 0.86;
        if (Math.abs(v.y) < 0.9) { rolling = true; v.y = 0; }
      }
    }
    out.push({ t, x: p.x, y: p.y, z: p.z });
  }
  return out;
}

/* First time the ball reaches a given z (heading towards the batter). */
export function timeAtZ(samples, z) {
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].z <= z) {
      const a = samples[i - 1], b = samples[i];
      const k = (a.z - z) / (a.z - b.z || 1);
      return a.t + (b.t - a.t) * k;
    }
  }
  return samples[samples.length - 1].t;
}

/* Where the bat meets the ball for this delivery: front foot for fuller
   balls, back foot for short ones. */
export function contactPlan(delivery, frontOverride = null) {
  const front = frontOverride != null ? !!frontOverride : !delivery.bounce || delivery.bounce.z < (delivery.spin ? 4.6 : 6.6);
  /* where bat meets ball, measured with the batter's stance (figure.js
     BATTER_SPOT, 0.35 m nearer the crease than it was) */
  const z = (front ? 1.45 : 0.62) + 0.35;
  const t = timeAtZ(delivery.samples, z);
  const at = sampleAt(delivery.samples, t);
  return { front, z, t, at };
}

/* A CPU delivery planned for a right-hander, turned round for a left-hander:
   the line and the swing (both judged from the batter) mirror. Turn stays
   with the bowler's action, so it is left alone. Re-solve with releaseFrom. */
export function mirrorPlan(delivery, hand = 1) {
  if (hand !== -1 || !delivery.aim) return delivery;
  const a = delivery.aim;
  /* a seamer's swing is in or out to the batter; a spinner's drift goes with his arm */
  return { ...delivery, aim: { ...a, targetX: -a.targetX, swing: delivery.spin ? a.swing : -a.swing } };
}

/* How long the swing takes from button press to the bat meeting the ball. */
export const SWING_LEAD = { ground: 0.17, loft: 0.2, defend: 0.12 };

/* Shot rewards. With no direction held the game plays with the line, but only
   a controlled push (AUTO_POWER): choosing the direction yourself is what earns
   a full-blooded stroke. Timing quality falls off smoothly from dead centre
   (1) to the edge of the "ok" window (TIMING_FLOOR), so nearer is always better. */
export const AUTO_POWER = 0.86;
const TIMING_FLOOR = 0.55;
/* placement window (radians either side of the aim) for a perfect stroke,
   and the contact quality below which there is no placing it */
const PLACE_WINDOW = 0.3, PLACE_FROM = 0.6;
function timingQuality(size, ok) {
  const f = Math.min(1, size / ok);
  return 1 - (1 - TIMING_FLOOR) * Math.pow(f, 1.4);
}
/* a lofted hit's speed off the bat: steep in quality, so only a near-perfect
   stroke clears the rope in the air; a good one is a contest in the deep */
const loftSpeed = (q) => 12 + 27 * Math.pow(q, 4);

/* Direction of a shot in the field: angle from straight down the ground
   (+z) towards the leg side (+x), in radians. */
function aimAngle(aim, contactX) {
  const len = Math.hypot(aim.x, aim.y);
  if (len < 0.3) {
    if (contactX < -0.24) return -0.55;
    if (contactX > 0.18) return 0.7;
    return contactX * 0.8;
  }
  /* aim.y > 0 is "up" on the stick, which is straight back past the bowler. */
  return Math.atan2(aim.x, aim.y);
}

/* How well the shot suits the ball, 0..1. */
function suitability(shot, angle, at, front) {
  let s = 1;
  const offside = angle < -0.35, legside = angle > 0.35;
  const behind = Math.abs(angle) > 1.9;
  if (at.x < -0.3 && legside) s -= 0.45;             /* dragging a wide ball across the line */
  if (at.x > 0.12 && angle < -0.9) s -= 0.4;         /* cutting a ball on the pads */
  if (at.y > 1.15 && shot !== "defend" && !legside && !behind) s -= 0.45; /* driving a bouncer */
  if (at.y > 1.5) s -= 0.2;
  if (!front && shot === "loft" && Math.abs(angle) < 0.5) s -= 0.25; /* lofting straight off the back foot */
  if (front && legside && at.x < -0.15) s -= 0.2;
  return Math.max(0.15, s);
}

/* Fly a hit ball across the outfield until it stops or reaches the rope. */
export function flyHit(start, speed, launch, angle) {
  const p = { ...start };
  const horiz = speed * Math.cos(launch);
  const v = { x: horiz * Math.sin(angle), y: speed * Math.sin(launch), z: horiz * Math.cos(angle) };
  const samples = [{ t: 0, x: p.x, y: p.y, z: p.z }];
  let t = 0, firstLanding = null, overRope = null, rolling = false;
  while (t < 9) {
    if (rolling) {
      const s = Math.hypot(v.x, v.z);
      const slow = Math.max(0, s - 4.6 * STEP * 4) / (s || 1);
      v.x *= slow; v.z *= slow;
      p.x += v.x * STEP * 4; p.z += v.z * STEP * 4; t += STEP * 4;
      p.y = PITCH.ballRadius;
      if (s < 0.3) { samples.push({ t, x: p.x, y: p.y, z: p.z }); break; }
    } else {
      stepAir(p, v, 0, STEP);
      t += STEP;
      if (p.y <= PITCH.ballRadius && v.y < 0) {
        p.y = PITCH.ballRadius;
        if (!firstLanding) firstLanding = { t, x: p.x, z: p.z, dist: Math.hypot(p.x, p.z) };
        v.y = -v.y * 0.32; v.x *= 0.72; v.z *= 0.72;
        if (Math.abs(v.y) < 1.2) rolling = true;
      }
    }
    const dist = Math.hypot(p.x, p.z);
    if (!overRope && dist >= PITCH.boundary) { overRope = { t, inAir: !firstLanding, x: p.x, z: p.z }; }
    samples.push({ t, x: p.x, y: p.y, z: p.z });
    if (overRope && t - overRope.t > 0.5) break;
  }
  const end = samples[samples.length - 1];
  return { samples, firstLanding, overRope, end, distance: Math.hypot(end.x, end.z), hang: firstLanding ? firstLanding.t : t };
}

/* Resolve the batter's input against a delivery.
   input: { pressTime (s from release, or null), shot, aim: {x, y}, advanced, guard,
            auto (no direction held), place(lo, hi) -> angle (the field's best gap),
            windowScale (wider timing windows, e.g. on touch) }
   advanced: the batter came down the track - easier to get to a spinner (wider
   timing windows, more carry on a loft), harder against pace; a miss leaves
   him out of his ground (result.stranded) for the keeper to stump.
   Edges carry result.edge = "outside" | "inside"; an inside edge onto stumps
   the ball was hitting anyway is "played on" (kind bowled). */
export function resolveShot(delivery, input, levelName, rng, { field = false } = {}) {
  const level = LEVELS[levelName] || LEVELS.Club;
  const plan = contactPlan(delivery, input.front ?? null);
  const base = { plan, delivery };
  /* everything below is worked out for the batter's own hand (off side -x),
     then the direction is turned back to the world for a left-hander */
  const H = input.hand === -1 ? -1 : 1;
  /* input.guard: how far (m) the batter has moved across his crease, in his own
     frame (+ towards leg): the ball's line relative to him moves the other way */
  const g = input.guard || 0;
  const bp = H === 1 && !g ? plan : { ...plan, at: { ...plan.at, x: plan.at.x * H - g } };

  if (input.pressTime == null) {
    const strandedLeave = !!input.advanced;
    if (delivery.stumps) return { ...base, kind: "bowled", grade: "leave", runs: 0, out: true, label: "Bowled", detail: "Left it and lost the stumps", stranded: strandedLeave };
    return { ...base, kind: "leave", grade: "leave", runs: 0, out: false, label: "Left", detail: "Good leave", stranded: strandedLeave, gap: 1 };
  }

  const error = input.pressTime + SWING_LEAD[input.shot] - plan.t; /* negative = early */
  const reach = input.advanced ? (delivery.spin ? 1.25 : 0.85) : 1;
  const [perfect, good, ok] = level.windows.map((w) => w * reach * (input.windowScale || 1));
  base.windows = [perfect, good, ok];           /* for the timing bar */
  const stranded = !!input.advanced;
  const size = Math.abs(error);
  const grade = size <= perfect ? "perfect" : size <= good ? "good" : size <= ok ? (error < 0 ? "early" : "late") : "miss";

  if (grade === "miss") {
    if (delivery.stumps) return { ...base, kind: "bowled", grade, error, runs: 0, out: true, label: "Bowled", detail: error < 0 ? "Too early" : "Too late", stranded };
    return { ...base, kind: "beaten", grade, error, runs: 0, out: false, label: "Beaten", detail: error < 0 ? "Too early" : "Too late", stranded,
      /* how near the bat came to the ball: 0 on the edge, 1 well clear (a caught-behind appeal) */
      gap: Math.min(1, Math.max(0, (size - ok) / ok)) };
  }

  let angle = input.angle != null ? input.angle : aimAngle(input.aim, bp.at.x);
  const timingQ = timingQuality(size, ok);
  const suit = suitability(input.shot, angle, bp.at, plan.front) * (input.suit ?? 1);
  const quality = Math.max(0.1, Math.min(1, timingQ * suit + rng.range(-0.04, 0.04) + (input.advanced && delivery.spin && input.shot === "loft" ? 0.08 : 0)));
  /* drive: how hard the ball comes off the bat. Auto-aim costs power, not
     safety: the contact (edges, skied lofts) still goes by quality. */
  const drive = quality * (input.auto && input.shot !== "defend" ? AUTO_POWER : 1);

  /* Timing pulls the ball round: early goes to leg, late goes to off. */
  angle += -error / ok * 0.45;
  angle += rng.range(-0.25, 0.25) * (1 - quality);

  /* Edges: poor quality off the face, worse for balls outside off. */
  const edgeChance = input.shot === "defend" ? 0.06 : Math.max(0, 0.55 - quality) * (bp.at.x < -0.2 ? 1.4 : 0.9);
  if (rng() < edgeChance) {
    const edgeAngle = H * (-Math.PI + rng.range(0.25, 0.9));
    const flight = flyHit(plan.at, rng.range(14, 24), rng.range(0.03, 0.22), edgeAngle);
    /* in a match the real fielders decide catches (field: true) */
    const caught = !field && flight.firstLanding && flight.firstLanding.dist < 26 && rng() < 0.55;
    const runs = caught ? 0 : runsFor(flight);
    return { ...base, kind: caught ? "caught" : "edge", edge: "outside", grade, error, quality, angle: edgeAngle, flight, runs, out: caught, label: caught ? "Caught at slip" : runs >= 4 ? "Four" : "Edged", detail: caught ? "Thick edge, straight to slip" : "Outside edge" };
  }
  /* Inside edges: a mistimed shot at a straight ball squirts past the stumps to fine leg */
  const insideChance = input.shot === "defend" ? 0.03 : Math.max(0, 0.5 - quality) * (Math.abs(bp.at.x) < 0.2 ? 0.7 : 0.2);
  if (rng() < insideChance) {
    if (delivery.stumps && rng() < 0.22) {
      return { ...base, kind: "bowled", edge: "inside", grade, error, quality, runs: 0, out: true, label: "Bowled", detail: "Dragged on" };
    }
    const insideAngle = H * (Math.PI - rng.range(0.15, 0.75));
    const flight = flyHit(plan.at, rng.range(6, 15), rng.range(-0.05, 0.08), insideAngle);
    const runs = runsFor(flight);
    return { ...base, kind: "edge", edge: "inside", grade, error, quality, angle: insideAngle, flight, runs, out: false, label: runs >= 4 ? "Four" : "Inside edge", detail: "Just past the stumps" };
  }

  let speed, launch;
  const family = input.family || null;
  const pace = (delivery.speedKmh || 120) / 3.6;
  if (family === "scoop") {
    /* the ball's own pace does the work: up and over the keeper */
    speed = pace * (0.45 + 0.35 * quality) + rng.range(-1, 1);
    launch = input.shot === "loft" ? 0.62 + (1 - quality) * 0.25 : 0.42 + (1 - quality) * 0.3;
  } else if (family === "upper") {
    speed = 14 + 20 * quality + pace * 0.15;
    launch = quality < 0.5 ? rng.range(0.8, 1.0) : 0.38 + (1 - quality) * 0.3;
  } else if ((family === "glance" || family === "sweep" || family === "reverse") && input.shot !== "loft") {
    /* deflections and sweeps: kept down, quick off the bat on a good contact */
    speed = 8 + 18 * quality + pace * 0.12 + rng.range(-1.5, 1.5);
    launch = quality > 0.55 ? rng.range(-0.1, 0.02) : rng.range(0.06, 0.24);
  } else if (input.shot === "defend") {
    speed = rng.range(2.5, 5.5);
    launch = -0.15;
  } else if (input.shot === "loft") {
    /* timing decides the distance, smoothly: a perfect or good loft clears the
       rope, a bit off is a contest in the deep, a mistimed one goes straight up */
    speed = loftSpeed(drive) + rng.range(-1, 1);
    launch = quality < 0.58 ? rng.range(0.95, 1.1) : 0.44 + (1 - quality) * 0.35 + rng.range(-0.03, 0.03);
  } else {
    speed = 10 + 25 * drive + rng.range(-3, 2.5);
    /* a ground shot is hit down: it bounces within a few metres. Only a
       mistimed one (or the odd one off the splice) pops up for a catch */
    launch = quality > 0.6 ? rng.range(-0.12, 0.0) : quality > 0.4 ? rng.range(-0.04, 0.1) : rng.range(0.1, 0.26);
    /* placement: a well-timed, aimed stroke finds the gap near where it was
       aimed (input.place(lo, hi) -> angle, batter frame); the better the
       timing the wider the batter can look */
    if (input.place && quality > PLACE_FROM) {
      /* auto-aim finds half the gap: enough for a single, not to pierce the field */
      const w = PLACE_WINDOW * (input.auto ? 0.5 : 1) * Math.min(1, (quality - PLACE_FROM) / (1 - PLACE_FROM));
      angle = input.place(angle - w, angle + w);
    }
  }
  const flight = flyHit(plan.at, speed, launch, H * angle);

  /* In the nets there are no fielders, so judge the chance the shot would
     have been caught in a match. */
  let out = false, label, detail;
  const land = flight.firstLanding;
  if (field) {
    /* the match decides catches and runs with its fielders */
  } else if (input.shot === "loft" && !(flight.overRope && flight.overRope.inAir) && land && land.dist > 18 && quality < 0.62) {
    out = rng() < 0.75;
  } else if (input.shot === "loft" && !(flight.overRope && flight.overRope.inAir) && land && land.dist > 40 && quality < 0.9) {
    out = rng() < 0.35;                           /* held in the deep */
  } else if (input.shot === "ground" && launch > 0.12 && land && land.dist > 7 && land.dist < 32) {
    out = rng() < 0.4;
  }
  const runs = out ? 0 : runsFor(flight);
  if (out) { label = "Caught"; detail = suit < 0.65 ? "Wrong shot for that ball" : input.shot === "loft" ? "Didn't get hold of it" : "Hit it in the air"; }
  else if (runs === 6) { label = "Six"; detail = gradeText(grade); }
  else if (runs === 4) { label = "Four"; detail = gradeText(grade); }
  else if (input.shot === "defend") { label = "Defended"; detail = gradeText(grade); }
  else { label = runs === 0 ? "Dot ball" : runs === 1 ? "1 run" : `${runs} runs`; detail = gradeText(grade); }
  if (!out && suit < 0.65 && runs < 4 && input.shot !== "defend") detail = "Wrong shot for that ball";
  return { ...base, kind: "hit", shot: input.shot, grade, error, quality, suit, angle: H * angle, flight, runs, out, label, detail };
}

function gradeText(grade) {
  return { perfect: "Perfect timing", good: "Good timing", early: "Slightly early", late: "Slightly late" }[grade] || "";
}

/* Runs a shot would have earned with a normal field. */
export function runsFor(flight) {
  if (flight.overRope) return flight.overRope.inAir ? 6 : 4;
  const d = flight.distance;
  if (d < 12) return 0;
  if (d < 32) return 1;
  if (d < 48) return 2;
  return 3;
}
