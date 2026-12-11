/* ==========================================================================
   The squad rig (game/rig.js) in the Practice Nets.

   createSquadBatter: plays the batting clips from the nets' shot state.
     Each stroke maps to a clip; the clip starts part-way in and runs just
     fast enough that the bat reaches the ball at the moment the game decided,
     and the batter shifts and turns a little so the bat's sweet spot meets
     the ball where it is.
   createSquadBowler: same API as bowler.js (root, ballHold, prepare, update).
     He runs in on the run-up loop, hands straight into the delivery clip and
     releases the ball from his real hand with his front foot behind the crease.

   Clip spaces (see tools/blender/clips.py): batting clips put the batter at the
   origin with the bowler towards +z; bowling clips run towards -z.
   ========================================================================== */
import * as THREE from "three";
import { loadRig } from "./rig.js";

const GROUPS = ["batting", "bowling", "fielding"];    /* fielding: idle and walk for the bowler between balls */
const SWEET = new THREE.Vector3(0, -0.77, 0);   /* bat sweet spot, 0.77 m from the top-hand grip */
const UP = new THREE.Vector3(0, 1, 0);

/* A player's look from his name (or a slot key): hairstyle, beard, hair colour
   and, for a fielder, whether he wears his cap. The same name always gets the
   same look, match to match. Lighter hair turns up in a few squads only. */
const LIGHT_HAIR = new Set(["AUS", "ENG", "NZ", "SA", "IRE", "NED", "SCO"]);
/* fixed looks for named characters (Story Mode's cast): lookFor returns these
   instead of the hashed look */
const FIXED_LOOKS = new Map();
export function registerLook(name, look) { FIXED_LOOKS.set(name, look); }
export function lookFor(key, team = "") {
  if (FIXED_LOOKS.has(key)) return { cap: false, ...FIXED_LOOKS.get(key) };
  let h = 2166136261;
  for (const ch of String(key)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  /* each trait from its own well-mixed hash (a plain xor with a salt left the
     traits tied together, so many players came out with the same look) */
  const mix = (salt) => {
    let x = (h ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  };
  const pick = (list, salt) => list[Math.floor(mix(salt) * list.length)];
  const range = (lo, hi, salt) => +(lo + (hi - lo) * mix(salt)).toFixed(3);
  const dark = ["#17110c", "#17110c", "#1f1611", "#2a1c12", "#0f0b08"];
  const light = ["#17110c", "#3b2616", "#5a3c22", "#7a5530", "#a5824f"];
  return {
    /* every style has its own silhouette (tools/blender/cricket_lib.py HAIR_STYLES); bald is no hair piece */
    hair: pick(["crop", "buzz", "quiff", "swept", "parted", "curly", "afro", "hightop", "long", "bun", "bald", "crop", "quiff", "parted"], 1),
    beard: pick([null, null, null, "goatee", "full", "moustache", null, "full", "goatee"], 2),
    hairColor: pick(LIGHT_HAIR.has(team) ? light : dark, 3),
    cap: pick([true, true, false, false, false], 4),
    /* the shape of his head (game/rig.js scales the head bone): broader or
       narrower, a little longer or rounder. Height stays close to 1 so the
       neck never looks longer */
    face: { w: range(0.92, 1.08, 5), h: range(0.97, 1.03, 6), d: range(0.94, 1.06, 7) }
  };
}

/* figure.js team kit -> rig palette colours */
export function rigKit(kit, skin) {
  return { shirt: kit.shirt, trousers: kit.trousers, helmet: kit.helmet, cap: kit.helmet,
    trim: kit.trim, badge: kit.trim, grip: kit.trim, skin, sleeve: skin,
    ...(kit.panel ? { panel: kit.panel } : {}), ...(kit.sponsor ? { sponsor: kit.sponsor } : {}) };
}

/* Which clip plays each of the nets' strokes, and the direction (radians from
   straight, + towards leg) that clip naturally hits the ball. */
const STROKES = {
  defendFront: { clip: "forward_defence", dir: 0 },
  defendBack: { clip: "back_defence", dir: 0 },
  cover: { clip: "cover_drive", dir: -0.95 },
  straight: { clip: "straight_drive", dir: 0 },
  flick: { clip: "flick", dir: 1.1 },
  pull: { clip: "pull", dir: 1.2 },
  cut: { clip: "cut", dir: -1.4 },
  punch: { clip: "back_punch", dir: -0.2 }
};
/* every clip the shot table (game/shots.js) can ask for, with its natural direction */
const CLIP_DIR = {
  forward_defence: 0, back_defence: 0, straight_drive: 0, cover_drive: -0.95, on_drive: 0.45, lofted_drive: 0,
  slog: 0.85, flick: 1.1, leg_glance: 2.3, back_punch: -0.2, cut: -1.4, late_cut: -2.2, upper_cut: -1.8,
  pull: 1.2, hook: 1.6, sweep: 1.4, reverse_sweep: -1.4, scoop: 3.1
};
for (const [clip, dir] of Object.entries(CLIP_DIR)) if (!Object.values(STROKES).some((s) => s.clip === clip)) STROKES[clip] = { clip, dir };
function pickStroke(bat) {
  if (bat.clip && CLIP_DIR[bat.clip] != null) return { clip: bat.clip, dir: CLIP_DIR[bat.clip] };
  if (bat.shot === "defend" || bat.stroke === "defend") return bat.front ? STROKES.defendFront : STROKES.defendBack;
  if (bat.stroke === "drive") return bat.aim < -0.25 ? STROKES.cover : STROKES.straight;
  return STROKES[bat.stroke] || STROKES.straight;
}

/* the backlift: the straight drive's opening frames, up to frame 10 (bat lifted,
   weight forward a touch, front foot still down), eased in over `rise` seconds */
const BACKLIFT = { clip: "straight_drive", peak: 10 / 30, rise: 0.45 };

/* Pose a player at one moment of a clip with the root at the origin, run fn, restore. */
function sampleClip(player, name, time, fn) {
  const saved = { p: player.root.position.clone(), r: player.root.rotation.y };
  player.root.position.set(0, 0, 0);
  player.root.rotation.y = 0;
  const action = player.play(name, { fade: 0, loop: false });
  action.time = time;
  player.mixer.update(0);
  player.root.updateMatrixWorld(true);
  const out = fn();
  player.root.position.copy(saved.p);
  player.root.rotation.y = saved.r;
  return out;
}

export async function createSquadBatter({ kit, skin, lod = 0, home: homeIn }) {
  let home = { x: homeIn.x, z: homeIn.z };
  const rig = await loadRig(GROUPS);
  const player = await rig.createPlayer("batter", { kit: rigKit(kit, skin), lod });
  const batNode = player.bat.getObjectByProperty("isMesh", true) || player.bat;
  const info = (name) => rig.manifest.clips[name];

  /* where the sweet spot is at contact, for each shot clip, with the root at the origin */
  const sweetAt = {};
  for (const s of Object.values(STROKES)) {
    if (sweetAt[s.clip] || !rig.clips[s.clip]) continue;
    sweetAt[s.clip] = sampleClip(player, s.clip, info(s.clip).events.contact, () => batNode.localToWorld(SWEET.clone()));
  }
  player.root.position.set(home.x, 0, home.z);
  player.play("stance", { fade: 0 });

  /* left-handers: the model is mirrored (root scale x -1) and everything the
     clips measure (guard, sweet spot, turn) is worked out for a right-hander,
     then mirrored into the world */
  let hand = 1;
  const homeR = { x: home.x, z: home.z };
  function setHand(h) {
    h = h === -1 || h === "L" ? -1 : 1;
    if (h === hand) return;
    hand = h;
    player.root.scale.x = hand;
    home = { x: homeR.x * hand, z: homeR.z };
    if (!manual) { player.root.position.set(home.x, 0, home.z); target.set(home.x, 0, home.z); }
  }
  let lastBat = null, current = "stance", leaveAt = null;
  let swing = null;                       /* { action, contactAt, from, to, yaw, startAt } */
  let backlift = null;                    /* { action, t0 } while the bat is up waiting for the ball */
  const target = new THREE.Vector3(home.x, 0, home.z);
  let targetYaw = 0;

  function startSwing(bat, plan, now) {
    let s = pickStroke(bat);
    if (!rig.clips[s.clip]) s = bat.front ? STROKES.straight : STROKES.cut;     /* an older clip pack */
    const contactT = info(s.clip).events.contact;
    const remaining = Math.max(0.05, bat.contactAt - now);
    /* start late enough to finish the backlift in time, at most 2.4x speed */
    let start = Math.max(0, contactT - remaining * 2.4);
    /* from a held backlift the stroke picks up with the bat already up, not from the stance */
    if (current === "backlift") start = Math.max(start, Math.min(BACKLIFT.peak, contactT * 0.45));
    const span = contactT - start;
    const speed = remaining >= span ? 1 : span / remaining;
    const action = player.play(s.clip, { fade: Math.min(0.12, remaining * 0.5), loop: false });
    /* the clip's time is set every frame (timeScale 0; the mixer still runs the
       fade), so the bat is exactly at its contact frame when the ball arrives */
    action.timeScale = 0;
    action.time = start;
    const delay = Math.max(0, remaining - span);
    /* turn towards the aimed direction (a little), then shift so the sweet spot meets the ball */
    /* worked out as for a right-hander (mirrored back below) */
    const aimR = (bat.aim || 0) * hand;
    const yawR = bat.shot === "defend" ? 0 : THREE.MathUtils.clamp(aimR - s.dir, -0.3, 0.3);
    const sweet = sweetAt[s.clip].clone().applyAxisAngle(UP, yawR);
    const homeX = homeR.x;
    const at = plan ? { x: plan.at.x * hand, z: plan.at.z } : { x: homeX + sweet.x, z: home.z + sweet.z };
    const want = new THREE.Vector3(at.x - sweet.x, 0, at.z - sweet.z);
    want.x = THREE.MathUtils.clamp(want.x, homeX - 0.45, homeX + 0.45) * hand;
    want.z = THREE.MathUtils.clamp(want.z, home.z - 0.6, home.z + 0.6);
    const yaw = yawR * hand;
    swing = { action, contactAt: bat.contactAt, contactT, start, speed, from: player.root.position.clone(), to: want, yaw, startAt: now, delay, remaining };
    current = s.clip;
  }

  /* manual: the caller moves the root and picks clips (running, waiting at
     the non-striker's end); off again returns him to his guard */
  let manual = false;
  function setManual(on) {
    if (on === manual) return;
    manual = on;
    swing = null;
    lastBat = null;
    if (!on) {
      current = "stance";
      player.play("stance", { fade: 0.2 });
      player.root.position.set(home.x, 0, home.z);
      player.root.rotation.y = 0;
      target.set(home.x, 0, home.z);
      targetYaw = 0;
    } else current = null;
  }

  function update(dt, ctx, now) {
    if (manual) { player.update(dt); return; }
    const bat = ctx ? ctx.bat : { phase: "stance" };
    if (bat !== lastBat) {
      lastBat = bat;
      if (bat.phase === "swing") startSwing(bat, ctx && ctx.plan, now);
      else if (bat.phase === "backlift" && rig.clips[BACKLIFT.clip]) {
        /* the trigger and backlift: the opening frames of the straight drive
           (weight shifts, bat lifts), eased in and held until the shot */
        swing = null; current = "backlift";
        backlift = { action: player.play(BACKLIFT.clip, { fade: 0.15, loop: false }), t0: now };
        backlift.action.timeScale = 0;
        backlift.action.time = 0;
      }
      else if (bat.phase === "leave") {
        /* a bouncer: under it (the duck ends back in his stance); otherwise the bat goes up */
        const clip = bat.duck && rig.clips.duck ? "duck" : "leave";
        swing = null; current = clip; leaveAt = now; player.play(clip, { fade: clip === "duck" ? 0.1 : 0.15, loop: false });
      }
      else if (bat.phase === "bowled" && rig.clips.bowled_look) {
        /* bowled: he turns to look back at the stumps, then his head drops */
        swing = null; current = "bowled"; player.play("bowled_look", { fade: 0.35, loop: false });
      }
      else if (current !== "stance" && (bat.phase === "stance" || bat.phase === "recover")) {
        swing = null; current = "stance"; player.play("stance", { fade: 0.45 });
      }
    }
    /* a leave ends with the bat held high: once it is played out he relaxes
       instead of freezing there through an appeal or a review */
    if (!swing && (current === "leave" || current === "duck") && leaveAt != null && now - leaveAt > (rig.clips[current] ? info(current).duration : 1) + 0.4) {
      current = "rest";
      player.play("bat_idle", { fade: 0.5 });
    }
    /* the same after a shot: he holds the finish for a moment, then
       relaxes with the bat down (he stood frozen in the follow-through until
       the next ball) */
    if (swing && swing.endAt != null && now - swing.endAt > 0.7) {
      swing = null;
      current = "rest";
      player.play("bat_idle", { fade: 0.5 });
    }
    if (backlift && current === "backlift") {
      const k = THREE.MathUtils.clamp((now - backlift.t0) / BACKLIFT.rise, 0, 1);
      backlift.action.time = BACKLIFT.peak * k * k * (3 - 2 * k);
    } else backlift = null;
    if (swing) {
      const a = swing.action;
      const clipEnd = a.getClip().duration;
      a.time = now >= swing.contactAt
        ? Math.min(clipEnd, swing.contactT + (now - swing.contactAt))
        : swing.start + Math.max(0, now - swing.startAt - swing.delay) * swing.speed;
      if (swing.endAt == null && now >= swing.contactAt && a.time >= clipEnd - 1e-3) swing.endAt = now;
      const k = THREE.MathUtils.clamp((now - swing.startAt) / Math.max(0.08, swing.remaining), 0, 1);
      const e = k * k * (3 - 2 * k);
      player.root.position.lerpVectors(swing.from, swing.to, e);
      player.root.rotation.y = swing.yaw * e;
      target.copy(swing.to); targetYaw = swing.yaw;
    } else {
      /* drift back to the guard between balls */
      const settle = current === "stance" ? Math.min(1, dt * 2.5) : 0;
      player.root.position.lerp(target.set(home.x, 0, home.z), settle);
      targetYaw += (0 - targetYaw) * settle;
      player.root.rotation.y = targetYaw;
    }
    player.update(dt);
  }

  return { root: player.root, player, update, setManual, setHand, get hand() { return hand; }, get manual() { return manual; }, get clip() { return current; } };
}

export async function createSquadBowler({ kit, skin, lod = 0, runTimes = null }) {
  const rig = await loadRig(GROUPS);
  const player = await rig.createPlayer("bowler", { kit: rigKit(kit, skin), lod });
  player.ball.visible = false;                  /* the nets draw their own ball at ballHold */
  const ballHold = player.bones.prop_R;
  const v = () => new THREE.Vector3();

  /* measured once per delivery clip, with the root at the origin */
  const CLIPS = {};
  for (const name of ["bowl_fast", "bowl_spin"]) {
    const c = rig.manifest.clips[name];
    const release = c.events.release;
    const hand = sampleClip(player, name, release, () => ballHold.getWorldPosition(v()));
    const toe = sampleClip(player, name, release, () => (player.bones.toe_L || player.bones.foot_L).getWorldPosition(v()));
    const hipsStart = sampleClip(player, name, 0, () => player.bones.hips.getWorldPosition(v()));
    const hipsEnd = sampleClip(player, name, c.duration, () => player.bones.hips.getWorldPosition(v()));
    CLIPS[name] = { name, release, duration: c.duration, hand, toe, hipsStart, hipsEnd };
  }
  const RUN = rig.manifest.clips.bowler_run.duration;
  const POPPING_Z = 20.12 - 1.22;              /* bowler's popping crease */
  const RELEASE_X = { bowl_fast: -0.34, bowl_spin: -0.5 };
  const RUN_SPEED = { bowl_fast: 4.6, bowl_spin: 3.2 };
  /* seconds of run-up before the delivery clip takes over (the nets start the
     run 2.3 s / 1.4 s before release) */
  const RUN_TIME = {
    bowl_fast: (runTimes ? runTimes.fast : 2.3) - CLIPS.bowl_fast.release,
    bowl_spin: (runTimes ? runTimes.spin : 1.4) - CLIPS.bowl_spin.release
  };
  /* a real approach builds up: he sets off at about half pace and reaches
     full speed over the first 60% of the run. runLeft(r) is the distance still
     to cover with r seconds of run-up to go. */
  const EASE = 0.5, RAMP = 0.6;
  function runLeft(r, total, speed) {
    const T = total * RAMP, u = total - r;
    if (u >= T) return speed * r;
    return speed * ((total - T) + EASE * (T - u) + (1 - EASE) * (T * T - u * u) / (2 * T));
  }
  const pivot = v();
  let info = null, mode = null, walkFrom = null;
  let mine = null;                         /* the action this controller last started */
  /* a left-arm bowler is the same action mirrored (root scale x -1) */
  let arm = 1;
  function setArm(a) {
    arm = a === -1 || a === "L" ? -1 : 1;
    player.root.scale.x = arm;
  }

  /* the nets set every clip's time themselves, so no cross-fades here */
  function setMode(name) {
    /* only trust our own bookkeeping if that clip is really the one playing:
       a replay, a cutscene or an appeal can play another clip on him behind
       our back, and after a Skip he stood frozen in it (facing the camera) */
    if (mode === name && player.action === mine) return player.action;
    mode = name;
    const a = mine = player.play(name, { fade: 0, loop: !name.startsWith("bowl_") });
    a.timeScale = 0;
    return a;
  }

  /* Place the delivery so the hand is wide of the stumps at release and the
     front foot lands just behind the popping crease. */
  function place(name, round = false) {
    info = CLIPS[name];
    /* round the wicket: the release hand mirrors to the other side of the stumps */
    const hx = (round ? -RELEASE_X[info.name] : RELEASE_X[info.name]) * arm;
    pivot.set(hx - info.hand.x * arm, 0, POPPING_Z + 0.1 - info.toe.z);
  }
  /* something else drove him for a while (his appeal, a cutscene's
     celebration): his clip and facing are no longer what update() last set,
     so it starts afresh from where he stands. yaw: which way he now faces, in
     the fielding clips' frame (0 = towards his mark, PI = towards the batter).
     Before this, update() thought its own clip was still on, so he stayed
     frozen in the appeal or celebration pose, often facing the camera. */
  let resumed = null;
  function resume(yaw = 0) {
    resumed = { yaw, at: null };
    mode = null;
    walkFrom = { x: player.root.position.x, z: player.root.position.z };
  }
  function prepare(delivery) {
    place(delivery.spin ? "bowl_spin" : "bowl_fast", !!delivery.round);
    mode = null;
    resumed = null;
    walkFrom = null;
    update(-info.release);
    return info;
  }

  /* tau: seconds relative to release (negative before). settle: tau at which
     the ball went dead; until then he stays in his follow-through spot
     watching the batter, then turns round and walks back to his mark. */
  let lastTau = null, turnFrom = Math.PI;
  function update(tau, settle = null) {
    if (!info) place("bowl_fast");
    const start = -info.release, end = info.duration - info.release;
    const speed = RUN_SPEED[info.name];
    const dt = lastTau == null ? 0 : THREE.MathUtils.clamp(tau - lastTau, 0, 0.1);
    lastTau = tau;
    const wait = settle == null ? end + 1.0 : Math.max(end + 0.35, settle);
    if (tau < start - RUN_TIME[info.name]) {
      /* waiting at the top of his mark, facing the batter */
      const a = setMode("field_idle");
      a.time = ((tau % 2) + 2) % 2;
      player.root.position.set(pivot.x + info.hipsStart.x * arm, 0, pivot.z + info.hipsStart.z + runLeft(RUN_TIME[info.name], RUN_TIME[info.name], speed));
      player.root.rotation.y = Math.PI;
    } else if (tau < start) {
      /* run-up: in place on the loop, the root carried towards the crease;
         the loop's left foot lands as the delivery clip begins */
      const a = setMode("bowler_run");
      const left = runLeft(start - tau, RUN_TIME[info.name], speed);
      a.time = (((-left / 3.6) % RUN) + RUN) % RUN;
      player.root.position.set(pivot.x + info.hipsStart.x * arm, 0, pivot.z + info.hipsStart.z + left);
      player.root.rotation.y = 0;
    } else if (tau <= end) {
      const a = setMode(info.name);
      a.time = tau + info.release;
      player.root.position.copy(pivot);
      player.root.rotation.y = 0;
      walkFrom = null;
    } else {
      if (!walkFrom) walkFrom = { x: pivot.x + info.hipsEnd.x * arm, z: pivot.z + info.hipsEnd.z };
      if (tau < wait && !resumed) {
        /* follow-through done: he eases out of it and stands watching the batter
           (the fielding clips face +z, so turn him round) */
        if (mode !== "follow" || player.action !== mine) {
          mode = "follow";
          const a = mine = player.play("field_ready", { fade: 0.35, loop: true });
          a.timeScale = 1;
        }
        player.root.position.set(walkFrom.x, 0, walkFrom.z);
        player.root.rotation.y = Math.PI;
        turnFrom = Math.PI;
        player.mixer.update(dt);
        return;
      }
      /* ball dead: turn round over his shoulder, then walk back towards the mark */
      let k = tau - wait, from = turnFrom;
      /* taken back after an appeal or a cutscene: the turn and the walk start now, from where he is */
      if (resumed) { if (resumed.at == null) resumed.at = tau; k = tau - resumed.at; from = resumed.yaw; }
      const turn = THREE.MathUtils.smoothstep(k, 0, 0.7);
      const go = Math.max(0, k - 0.35);
      /* he stops at the top of his mark and turns to face the batter (before,
         the walk went on past it for as long as the ball stayed dead) */
      const markX = pivot.x + info.hipsStart.x * arm, markZ = pivot.z + info.hipsStart.z + runLeft(RUN_TIME[info.name], RUN_TIME[info.name], speed);
      const walkLen = Math.max(0, markZ - walkFrom.z) / 1.2;
      if (go >= walkLen) {
        if (mode !== "atmark" || player.action !== mine) { mode = "atmark"; mine = player.play("field_idle", { fade: 0.35, loop: true }); mine.timeScale = 1; }
        const back = THREE.MathUtils.smoothstep(go - walkLen, 0, 0.8);
        player.root.position.set(markX, 0, markZ);
        player.root.rotation.y = Math.PI * back;
        player.mixer.update(dt);
        return;
      }
      if (mode !== "walkback" || player.action !== mine) { mode = "walkback"; mine = player.play("walk", { fade: 0.3, loop: true }); mine.timeScale = 1; }
      player.root.rotation.y = from * (1 - turn);
      const f = walkLen > 0 ? go / walkLen : 1;
      player.root.position.set(walkFrom.x + (markX - walkFrom.x) * f, 0, walkFrom.z + go * 1.2);
      player.mixer.update(dt);
      return;
    }
    player.mixer.update(0);
  }

  return { root: player.root, ballHold, prepare, update, resume, player, setArm, get arm() { return arm; } };
}
