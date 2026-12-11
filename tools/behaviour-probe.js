/* ==========================================================================
   Player behaviour probe for the 3D match (run in the page, not in Node).

   It drives a live session with session.debug.advance(), so it works with the
   tab hidden, records every person on the field every 0.1 s of game time
   (where they stand, which way the face and the chest point, the clip
   playing) and checks what a cricket fan would notice:

     facing     between balls everyone looks at the striker; the batter at
                the bowler; the umpires at the play
     watching   once the ball is hit, fielders turn their heads to the ball
     moving     nobody teleports, runs faster than a sprinter, or glides
                along the grass while standing still in an idle clip
     frozen     nobody holds the last frame of a one-shot clip for ages
     ground     feet on the grass (no sinking, no floating)
     overlap    two people never stand inside each other
     running    the batters face the way they run
     upright    no root carries pitch or roll in its Euler angles
     body       the bowler's body faces the striker on his mark and run-up, the
                non-striker's faces down the pitch, the striker's stance is
                side-on to the off side

   const probe = await import("/tools/behaviour-probe.js");
   const report = await probe.run(session, { balls: 6 });
   ========================================================================== */

const DEG = 180 / Math.PI;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (dx, dz) => Math.atan2(dx, dz);
const angleTo = (yaw, from, to) => Math.abs(wrap(yaw - yawOf(to.x - from.x, to.z - from.z))) * DEG;

/* the face: the head bone's +z axis (calibrated against the chest of
   players standing square), flat on the ground; null when looking straight
   up or down */
/* read straight from the world matrix: a left-armer is drawn mirrored
   (root scale x -1), and a quaternion cannot hold a mirror, so it pointed
   his face the wrong way */
function forward(bone) {
  if (!bone) return null;
  const e = bone.matrixWorld.elements;
  const x = e[8], z = e[10], len = Math.hypot(e[8], e[9], e[10]) || 1;
  return Math.hypot(x, z) / len < 0.3 ? null : yawOf(x, z);
}
function gaze(p) { return forward(p.bones.head); }
/* which way the body faces: square to the shoulder line, flat on the ground.
   Positions only (no bone axes, which the head tracking and the clips' own
   bone rolls make unreliable), corrected for a mirrored left-hander. */
function body(p) {
  const V = p.bones.hips.position.constructor;
  const L = p.bones.upper_arm_L.getWorldPosition(new V()), R = p.bones.upper_arm_R.getWorldPosition(new V());
  const s = Math.sign(p.root.scale.x) || 1;
  return Math.atan2(-(L.z - R.z) * s, (L.x - R.x) * s);
}
/* the chest bone's own forward, which follows the shoulders round */
function chest(p) { return forward(p.bones.chest || p.bones.spine); }
function headPos(p) { const V = p.bones.head.position.constructor; return p.bones.head.getWorldPosition(new V()); }
function footY(p) {
  const V = p.bones.hips.position.constructor;
  const a = (p.bones.toe_L || p.bones.foot_L).getWorldPosition(new V()), b = (p.bones.toe_R || p.bones.foot_R).getWorldPosition(new V());
  return Math.min(a.y, b.y);
}
function clipInfo(p) {
  const a = p.action;
  if (!a) return { clip: null };
  const c = a.getClip();
  return { clip: c.name, t: a.time, dur: c.duration, w: a.getEffectiveWeight(), once: a.loop === 2200, done: a.loop === 2200 && a.time >= c.duration - 1e-3 };
}

function people(dbg) {
  const list = [];
  dbg.fielders.forEach((e) => list.push({ who: e.role === "keeper" ? "keeper" : e.role === "bowler" ? "bowler" : e.spot, role: e.role, p: e.player }));
  const st = dbg.strikerModel, ns = dbg.nonStrikerModel;
  if (st) list.push({ who: "striker", role: "striker", p: st.player });
  if (ns) list.push({ who: "non-striker", role: "nonStriker", p: ns.player });
  if (dbg.umpire) list.push({ who: "umpire", role: "umpire", p: dbg.umpire.player || dbg.umpire });
  if (dbg.legUmpire) list.push({ who: "square-leg umpire", role: "legUmpire", p: dbg.legUmpire.player || dbg.legUmpire });
  return list.filter((x) => x.p && x.p.bones && x.p.root && x.p.root.visible !== false);
}

function sample(dbg) {
  const ball = dbg.ballPos;
  return {
    t: dbg.now, phase: dbg.phase, ball: ball ? { x: ball.x, y: ball.y, z: ball.z } : null,
    hand: dbg.strikerHand ? dbg.strikerHand() : 1,
    people: people(dbg).map(({ who, role, p }) => {
      const h = headPos(p);
      /* where he is: the hips, not the root (a clip with its own root motion,
         like the delivery stride, moves the root without the body jumping) */
      const V = p.bones.hips.position.constructor;
      const hip = p.bones.hips.getWorldPosition(new V());
      return { who, role, x: hip.x, z: hip.z, rx: p.root.position.x, rz: p.root.position.z, hx: h.x, hz: h.z, gaze: gaze(p), chest: chest(p), body: body(p),
        tilt: Math.max(Math.abs(p.root.rotation.x), Math.abs(p.root.rotation.z)), feet: footY(p), ...clipInfo(p) };
    })
  };
}

/* ---- the checks over the recording ---- */
function check(frames) {
  const issues = [];
  const add = (kind, who, t, phase, detail) => issues.push({ kind, who, t: +t.toFixed(1), phase, detail });
  const STRIKER = { x: 0.4, z: 0.6 }, BOWLER_END = { x: 0, z: 20 };
  let prev = null;
  for (const f of frames) {
    const by = Object.fromEntries(f.people.map((q) => [q.who, q]));
    const striker = by.striker ? { x: by.striker.x, z: by.striker.z } : STRIKER;
    for (const q of f.people) {
      /* facing between balls and on the run-up */
      if ((f.phase === "setup" || f.phase === "runup") && q.gaze != null) {
        let want = null, tol = 40;
        if (q.role === "fielder" || q.role === "keeper") want = striker;
        if (q.role === "striker") { want = BOWLER_END; tol = 70; }
        if (q.role === "umpire") want = striker;
        if (q.role === "legUmpire") { want = { x: 0, z: q.z }; tol = 50; }
        if (q.role === "bowler" && f.phase === "setup") want = striker;
        if (want) {
          const off = angleTo(q.gaze, { x: q.hx, z: q.hz }, want);
          if (off > tol) add("facing", q.who, f.t, f.phase, `face ${off.toFixed(0)}° off (${q.clip})`);
        }
      }
      /* a root with pitch or roll in its Euler angles: every "rotation.y = ..."
         after it turns him the wrong way (replays used to leave x = z = 180) */
      if (q.tilt > 1e-3) add("upright", q.who, f.t, f.phase, `root Euler tilted ${(q.tilt * DEG).toFixed(0)}° (${q.clip})`);
      /* the body, not the head: the bowler runs in and waits at his mark facing
         the striker (never the camera); the non-striker faces down the pitch */
      /* (not mid-blend into the clip, and not a new batter still walking in) */
      if (q.body != null && (f.phase === "setup" || f.phase === "runup") && !(q.w < 0.99) && q.clip !== "walk_in") {
        let want = null, tol = 60;
        if (q.role === "bowler" && (f.phase === "setup" || /^(field_idle|bowler_run)$/.test(q.clip || ""))) want = striker;
        if (q.role === "nonStriker") { want = { x: q.x, z: -100 }; tol = 50; }
        if (q.role === "striker" && /^stance$/.test(q.clip || "")) { want = { x: q.x - 100 * f.hand, z: q.z }; tol = 35; }
        if (want) {
          const off = angleTo(q.body, { x: q.x, z: q.z }, want);
          if (off > tol) add("body", q.who, f.t, f.phase, `body turned ${off.toFixed(0)}° from where he should face (${q.clip})`);
        }
      }
      /* the bowler between balls and on his run-up: only his own clips (the
         "standing at the crease facing the camera" glitch was a fielding or
         cutscene clip still on him during the next ball) */
      if (q.role === "bowler" && (f.phase === "setup" || f.phase === "runup") && !/^(field_idle|bowler_run|bowl_fast|bowl_spin)$/.test(q.clip || ""))
        add("bowler", q.who, f.t, f.phase, `"${q.clip}" on him during the next ball`);
      /* ball watching once it is hit */
      if (f.phase === "field" && f.ball && (q.role === "fielder" || q.role === "keeper") && q.gaze != null) {
        const off = angleTo(q.gaze, { x: q.hx, z: q.hz }, f.ball);
        const far = Math.hypot(f.ball.x - q.x, f.ball.z - q.z);
        if (off > 75 && far > 2) add("watching", q.who, f.t, f.phase, `not looking at the ball (${off.toFixed(0)}° off, ${q.clip})`);
      }
      /* feet on the ground */
      if (q.feet < -0.06) add("ground", q.who, f.t, f.phase, `feet ${q.feet.toFixed(2)} m under the grass (${q.clip})`);
      if (q.feet > 0.35 && !/dive|catch|jump|celebrate|appeal/i.test(q.clip || "")) add("ground", q.who, f.t, f.phase, `both feet ${q.feet.toFixed(2)} m up (${q.clip})`);
      /* frozen in a finished one-shot clip during the next ball */
      if (q.done && (f.phase === "setup" || f.phase === "runup" || f.phase === "live") && !/stance|ready|idle|crouch/i.test(q.clip || "")) add("frozen", q.who, f.t, f.phase, `held on the end of "${q.clip}"`);
    }
    /* movement between samples */
    if (prev && f.t > prev.t && f.t - prev.t < 0.3) {
      const dt = f.t - prev.t;
      const before = Object.fromEntries(prev.people.map((q) => [q.who, q]));
      for (const q of f.people) {
        const b = before[q.who];
        if (!b) continue;
        const v = Math.hypot(q.x - b.x, q.z - b.z) / dt;
        if (v > 11 && prev.phase === f.phase) add("teleport", q.who, f.t, f.phase, `moved at ${v.toFixed(1)} m/s (${b.clip} → ${q.clip})`);
        else if (v > 1.2 && /idle|ready|stance|crouch|celebrate|appeal|signal/i.test(q.clip || "") && !/walk|run|jog/i.test(q.clip || "")) add("sliding", q.who, f.t, f.phase, `gliding at ${v.toFixed(1)} m/s in "${q.clip}"`);
        /* batters running: face the way they go */
        if ((q.role === "striker" || q.role === "nonStriker") && f.phase === "field" && v > 3 && q.chest != null) {
          const off = Math.abs(wrap(q.chest - yawOf(q.x - b.x, q.z - b.z))) * DEG;
          if (off > 60) add("running", q.who, f.t, f.phase, `running ${off.toFixed(0)}° off the way he faces (${q.clip})`);
        }
      }
    }
    /* people inside each other */
    for (let i = 0; i < f.people.length; i++) for (let k = i + 1; k < f.people.length; k++) {
      const a = f.people[i], b = f.people[k];
      if (Math.hypot(a.x - b.x, a.z - b.z) < 0.45) add("overlap", `${a.who} + ${b.who}`, f.t, f.phase, `${Math.hypot(a.x - b.x, a.z - b.z).toFixed(2)} m apart`);
    }
    prev = f;
  }
  return issues;
}

/* group repeats: one line per kind + person, with how often and when */
export function summarise(issues) {
  const groups = new Map();
  for (const i of issues) {
    const key = `${i.kind}|${i.who}|${i.phase}`;
    const g = groups.get(key) || { kind: i.kind, who: i.who, phase: i.phase, n: 0, first: i.t, example: i.detail };
    g.n += 1;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.n - a.n);
}

/* play `balls` deliveries: batting, a shot each ball with a varied aim and
   timing; Skip pressed on every scene so the test keeps moving */
export async function run(session, { balls = 6, step = 0.1, shots = true, skip = true, maxSeconds = 600 } = {}) {
  const dbg = session.debug;
  const frames = [];
  /* a hidden tab clamps setTimeout to once a second; a message port is not */
  const port = new MessageChannel();
  const tick = () => new Promise((r) => { port.port1.onmessage = () => r(); port.port2.postMessage(0); });
  let n = 0, last = dbg.phase, t0 = dbg.now;
  let steps = 0;
  while (n < balls && dbg.now - t0 < maxSeconds) {
    dbg.advance(step);
    /* let the game's own promises settle every step; give the page a turn now and then */
    await Promise.resolve();
    if (++steps % 8 === 0) await tick();
    const ph = dbg.phase;
    if (ph === "live" && shots && dbg.ballCtx && !dbg.ballCtx.press && dbg.match.current.bat === 0) {
      const aims = [{ x: 0, y: -1 }, { x: -1, y: -0.3 }, { x: 1, y: -0.3 }, { x: -0.7, y: 0.6 }, { x: 0.8, y: -0.8 }];
      try { dbg.shotPerfect(n % 3 === 2 ? "loft" : "ground", ((n * 37) % 9 - 4) * 0.012, aims[n % aims.length]); } catch (e) { /* the ball moved on */ }
    }
    if (skip && (dbg.cutscenes.open || dbg.replayView)) { dbg.skipNow(); if (dbg.cutscenes.open) dbg.cutscenes.skip(); }
    /* the user's bowling: pick the next bowler when asked, bowl when it is time */
    const pick = document.querySelector('[data-g="pickBowler"]');
    if (pick && !pick.hidden) { const b = [...pick.querySelectorAll("button")].find((x) => !x.disabled && x.offsetParent !== null) || pick.querySelector("button:not([disabled])"); if (b) b.click(); }
    if (ph === "setup" && dbg.match.current.bowl === 0 && dbg.bowlPress) dbg.bowlPress();
    if (ph === "runup" && dbg.match.current.bowl === 0 && dbg.ballCtx && !dbg.ballCtx.delivery && dbg.lockRelease) dbg.lockRelease(0.1);
    frames.push(sample(dbg));
    if (ph === "runup" && last !== "runup") n += 1;
    last = ph;
  }
  /* let the last ball play out */
  for (let i = 0; i < 80 && dbg.phase !== "setup"; i++) { dbg.advance(step); await tick(); frames.push(sample(dbg)); if (skip && dbg.cutscenes.open) dbg.cutscenes.skip(); }
  const issues = check(frames);
  return { frames: frames.length, seconds: +(dbg.now - t0).toFixed(1), balls: n, issues: summarise(issues), raw: issues, recording: frames };
}

export { sample, check };
