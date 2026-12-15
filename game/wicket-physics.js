/* ==========================================================================
   Stumps and bails as real objects.

   Each stump is a rod with its spike in the ground. A ball hitting it gives
   it an impulse at the height it struck: the rod swings back about its base
   while the soil grips the spike (so a spinner knocks it back a little, a
   fast one lays it right back), and if the push on the base is more than
   the soil can hold (a full, fast ball low down) the stump comes out of the
   ground and flies as a free body, cartwheeling and bouncing on the turf.
   The bails sit in their grooves until the stumps under them move: then
   they leave with the speed of the stump tops plus the pop out of the
   groove, and tumble and bounce. The ball comes off the stump it hit with
   the momentum it has left. Nothing is scripted, so no two wickets fall
   alike.

   const wk = createWicketPhysics({ A: strikerStumps, B: bowlerStumps });
   wk.ballHit("A", pos, vel)   -> { vel } the ball's velocity after the hit (or null: missed)
   wk.knock("A", dir, strength) gloves or a throw through the bails (a run out, a stumping)
   wk.step(dt)                 each frame
   wk.reset()                  everything back in the ground
   Units: metres, seconds, kilograms. The stumps object comes from world.js
   (three cylinders with their origin at their middle, two bails along x).
   ========================================================================== */
import * as THREE from "three";
import { PITCH } from "./ball.js";

const G = 9.81;
const L = PITCH.stumpHeight;          /* stump above the ground */
const R_STUMP = 0.018;
const M_STUMP = 0.75;
const I_BASE = M_STUMP * L * L / 3;   /* rod about its foot */
const I_CM = M_STUMP * L * L / 12;
const SOIL_TORQUE = 22;               /* N m the soil resists a planted stump turning with */
const SOIL_HOLD = 3.4;                /* N s the soil can take at the foot before it lets go */
const MAX_LEAN = 1.22;                /* a stump still in the ground can lean this far (rad) */
const BALL_M = 0.16, BALL_R = PITCH.ballRadius;
const E_BALL = 0.3;                   /* ball on wood */
const BAIL_LEN = 0.1, BAIL_R = 0.007, BAIL_M = 0.012;
const SEAT = 0.012;                   /* a stump top moved this far and its bail is out of the groove */
const SUB = 4;

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix3(), _m4 = new THREE.Matrix4();

/* a free rod: centre of mass, orientation, velocities. axis: its long axis
   in its own frame. Inertia about its centre: iPerp across it, iAxis along it. */
function freeBody(obj, { len, radius, mass, axis, iAxis }) {
  return {
    obj, len, radius, mass, axis: axis.clone(),
    iPerp: mass * len * len / 12 + mass * radius * radius / 4, iAxis: iAxis ?? mass * radius * radius / 2,
    v: new THREE.Vector3(), w: new THREE.Vector3(), still: 0, asleep: false
  };
}
/* world inverse inertia times a vector */
function invI(b, vec, out) {
  _q.copy(b.obj.quaternion);
  const a = _r.copy(b.axis).applyQuaternion(_q);           /* long axis in the world */
  const along = vec.dot(a);
  out.copy(vec).addScaledVector(a, -along).multiplyScalar(1 / b.iPerp).addScaledVector(a, along / b.iAxis);
  return out;
}
/* an impulse j at world point p */
function applyImpulse(b, j, p) {
  b.v.addScaledVector(j, 1 / b.mass);
  const r = _n.copy(p).sub(b.obj.position);
  const tq = new THREE.Vector3().crossVectors(r, j);
  b.w.add(invI(b, tq, new THREE.Vector3()));
  b.asleep = false; b.still = 0;
}
function stepFree(b, dt) {
  if (b.asleep) return;
  b.v.y -= G * dt;
  b.obj.position.addScaledVector(b.v, dt);
  const wl = b.w.length();
  if (wl > 1e-6) { _q.setFromAxisAngle(_w.copy(b.w).multiplyScalar(1 / wl), wl * dt); b.obj.quaternion.premultiply(_q).normalize(); }
  /* the ends (and the middle) against the turf */
  const a = _v.copy(b.axis).applyQuaternion(b.obj.quaternion);
  let touching = 0;
  for (const s of [-0.5, 0.5, 0]) {
    const p = new THREE.Vector3().copy(b.obj.position).addScaledVector(a, s * b.len);
    const pen = b.radius - p.y;
    if (pen <= 0) continue;
    touching++;
    const r = new THREE.Vector3().subVectors(p, b.obj.position);
    const vp = new THREE.Vector3().crossVectors(b.w, r).add(b.v);
    const up = new THREE.Vector3(0, 1, 0);
    const vn = vp.y;
    if (vn < 0) {
      const rxn = new THREE.Vector3().crossVectors(r, up);
      const k = 1 / b.mass + up.dot(new THREE.Vector3().crossVectors(invI(b, rxn, new THREE.Vector3()), r));
      const e = vn < -1.2 ? 0.32 : 0;                     /* a soft landing doesn't bounce */
      const jn = -(1 + e) * vn / k;
      applyImpulse(b, up.clone().multiplyScalar(jn), p);
      /* friction on the grass, as far as it stops the sliding */
      const vt = new THREE.Vector3(vp.x, 0, vp.z);
      const sp = vt.length();
      if (sp > 1e-4) {
        const t = vt.multiplyScalar(1 / sp);
        const rxt = new THREE.Vector3().crossVectors(r, t);
        const kt = 1 / b.mass + t.dot(new THREE.Vector3().crossVectors(invI(b, rxt, new THREE.Vector3()), r));
        const jt = Math.min(0.55 * jn, sp / kt);
        applyImpulse(b, t.multiplyScalar(-jt), p);
      }
    }
    b.obj.position.y += pen;
  }
  /* rolling resistance on the grass */
  if (touching) { b.w.multiplyScalar(Math.max(0, 1 - 3.5 * dt)); b.v.x *= Math.max(0, 1 - 1.2 * dt); b.v.z *= Math.max(0, 1 - 1.2 * dt); }
  if (touching >= 2 && b.v.length() < 0.06 && b.w.length() < 0.4) { if ((b.still += dt) > 0.25) { b.asleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } }
  else b.still = 0;
}

export function createWicketPhysics(ends) {
  const sets = {};
  for (const key of Object.keys(ends)) {
    const s = ends[key];
    sets[key] = {
      s,
      stumps: s.stumps.map((obj, i) => ({
        obj, i, home: s.home.stumps[i].clone(), base: s.home.stumps[i].clone().setY(0),
        planted: true, lean: { x: 0, z: 0 }, wx: 0, wz: 0, free: null, topPrev: null, topVel: new THREE.Vector3()
      })),
      bails: s.bails.map((obj, i) => ({ obj, i, home: s.home.bails[i].clone(), seated: true, free: null })),
      active: false
    };
  }

  function topOf(st, out) {
    if (st.free) return out.copy(st.free.axis).applyQuaternion(st.obj.quaternion).multiplyScalar(L / 2).add(st.obj.position);
    _e.set(st.lean.x, 0, st.lean.z);
    return out.set(0, L, 0).applyEuler(_e).add(st.base);
  }
  function placePlanted(st) {
    _e.set(st.lean.x, 0, st.lean.z);
    st.obj.rotation.copy(_e);
    st.obj.position.copy(st.base).add(_v.set(0, L / 2, 0).applyEuler(_e));
  }
  /* the spike lets go: the stump becomes a free body moving as it was */
  function uproot(st, extraV) {
    const body = freeBody(st.obj, { len: L, radius: R_STUMP, mass: M_STUMP, axis: new THREE.Vector3(0, 1, 0) });
    /* the turning it had about its foot, now about its middle */
    _e.set(st.lean.x, 0, st.lean.z);
    st.obj.quaternion.setFromEuler(_e);
    const w = new THREE.Vector3(st.wx, 0, st.wz);
    const r = new THREE.Vector3(0, L / 2, 0).applyEuler(_e);
    body.v.crossVectors(w, r);
    body.w.copy(w);
    if (extraV) body.v.add(extraV);
    st.free = body;
    st.planted = false;
  }
  function freeBail(b, v, w) {
    const body = freeBody(b.obj, { len: BAIL_LEN, radius: BAIL_R, mass: BAIL_M, axis: new THREE.Vector3(1, 0, 0) });
    body.v.copy(v);
    body.w.copy(w);
    b.free = body;
    b.seated = false;
  }

  /* a stump in the ground takes an impulse j (world, horizontal mostly) at height h */
  function pushPlanted(st, j, h) {
    st.wx += (h * j.z) / I_BASE;
    st.wz += (-h * j.x) / I_BASE;
  }

  /* The ball arrives at the stumps at pos with velocity vel. Each stump it
     touches takes its share; returns the ball's velocity after, or null. */
  function ballHit(key, pos, vel) {
    const set = sets[key];
    if (!set) return null;
    set.active = true;
    const v = new THREE.Vector3(vel.x, vel.y, vel.z);
    let hit = false;
    /* only the top of the bails: the ball flicks them out of the grooves */
    if (pos.y > L - 0.004) {
      for (const b of set.bails) {
        if (!b.seated || Math.abs(pos.x - b.home.x) > BAIL_LEN / 2 + BALL_R) continue;
        freeBail(b, new THREE.Vector3(v.x * 0.3, Math.abs(v.z) * 0.08 + 1.2, v.z * 0.28), new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 30));
        hit = true;
      }
      if (hit) { v.multiplyScalar(0.88); v.y += 0.6; }
      return hit ? { vel: v } : null;
    }
    const h = Math.max(0.03, Math.min(L, pos.y));
    for (const st of set.stumps) {
      const dx = pos.x - st.home.x;
      if (Math.abs(dx) >= R_STUMP + BALL_R || !st.planted) continue;
      /* the normal from the stump's axis to the ball's centre, on the side the ball comes from */
      const side = v.z < 0 ? 1 : -1;
      const dz = Math.sqrt(Math.max(0, (R_STUMP + BALL_R) ** 2 - dx * dx)) * side;
      const n = new THREE.Vector3(dx, 0, dz).normalize();
      const vn = v.dot(n);
      if (vn >= 0) continue;
      /* how heavy the stump feels where it is struck: about its foot in the ground */
      const mEff = I_BASE / (h * h);
      let j = -(1 + E_BALL) * vn * (BALL_M * mEff) / (BALL_M + mEff);
      const J = n.clone().multiplyScalar(-j);              /* on the stump (away from the ball) */
      /* what the soil has to take at the foot: none at the centre of percussion */
      const atFoot = j * Math.abs(1 - (M_STUMP * h * (L / 2)) / I_BASE);
      pushPlanted(st, J, h);
      if (atFoot > SOIL_HOLD) {
        /* out of the ground: the soil's grip is gone, the foot kicks out */
        const kick = J.clone().multiplyScalar((atFoot - SOIL_HOLD) / (atFoot * M_STUMP) * 0.9);
        kick.y = 0.8 + Math.random() * 1.2 + (atFoot - SOIL_HOLD) * 0.25;
        uproot(st, kick);
        /* the spike tears out low: the foot goes back faster than the top, so it somersaults */
        const spin = new THREE.Vector3(J.z, 0, -J.x).normalize().multiplyScalar(-(atFoot - SOIL_HOLD) * 2.2);
        st.free.w.add(spin);
        st.free.w.y += (Math.random() - 0.5) * 6;
      }
      /* a stump that gives way out of the ground takes less off the ball */
      v.addScaledVector(n, (st.free ? 0.7 : 1) * j / BALL_M);
      hit = true;
    }
    if (hit) { set.stumps.forEach((st) => { st.topPrev = null; }); }
    return hit ? { vel: v } : null;
  }

  /* gloves (or the ball in a fielder's hand) through the top of the stumps:
     the bails go the way of the hand, the stumps rock a little */
  function knock(key, dir = { x: 0, z: 1 }, strength = 1) {
    const set = sets[key];
    if (!set) return;
    set.active = true;
    const d = new THREE.Vector3(dir.x, 0, dir.z);
    if (d.lengthSq() < 1e-6) d.set(0, 0, 1);
    d.normalize();
    for (const b of set.bails) {
      if (!b.seated) continue;
      const v = d.clone().multiplyScalar((1.6 + Math.random() * 1.6) * strength);
      v.x += (Math.random() - 0.5) * 1.5 * strength;
      v.y = (1.4 + Math.random() * 1.4) * strength;
      freeBail(b, v, new THREE.Vector3((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 40).multiplyScalar(strength));
    }
    /* the hand clips one or two stumps at the top */
    set.stumps.forEach((st) => {
      if (!st.planted || Math.random() < 0.35) return;
      pushPlanted(st, d.clone().multiplyScalar((0.25 + Math.random() * 0.5) * strength), L);
    });
  }

  function stepSet(set, dt) {
    for (const st of set.stumps) {
      const before = topOf(st, new THREE.Vector3());
      if (st.free) stepFree(st.free, dt);
      else if (st.wx || st.wz || st.lean.x || st.lean.z) {
        /* gravity tips a leaning stump further; the soil holds against the turning */
        _e.set(st.lean.x, 0, st.lean.z);
        const u = _v.set(0, 1, 0).applyEuler(_e);
        st.wx += (M_STUMP * G * (L / 2) * u.z) / I_BASE * dt;
        st.wz += (-M_STUMP * G * (L / 2) * u.x) / I_BASE * dt;
        const w = Math.hypot(st.wx, st.wz);
        if (w > 1e-6) {
          const drop = Math.min(w, (SOIL_TORQUE / I_BASE) * dt * (1 - 0.5 * Math.min(1, Math.hypot(st.lean.x, st.lean.z) / MAX_LEAN)));
          st.wx -= (st.wx / w) * drop; st.wz -= (st.wz / w) * drop;
        }
        /* resting at a lean, the soil holds it there (gravity is well under its grip) */
        const leanNow = Math.hypot(st.lean.x, st.lean.z);
        if (Math.hypot(st.wx, st.wz) < 0.05 && M_STUMP * G * (L / 2) * Math.sin(leanNow) < SOIL_TORQUE * 0.25) { st.wx = 0; st.wz = 0; }
        st.lean.x += st.wx * dt; st.lean.z += st.wz * dt;
        const lean = Math.hypot(st.lean.x, st.lean.z);
        if (lean > MAX_LEAN) { st.lean.x *= MAX_LEAN / lean; st.lean.z *= MAX_LEAN / lean; st.wx = 0; st.wz = 0; }
        placePlanted(st);
      }
      const after = topOf(st, new THREE.Vector3());
      st.topVel.copy(after).sub(before).multiplyScalar(1 / dt);
    }
    /* a bail leaves its grooves once either stump under it has moved */
    for (const b of set.bails) {
      if (b.seated) {
        const under = [set.stumps[b.i], set.stumps[b.i + 1]].filter(Boolean);
        let moved = 0;
        const vel = new THREE.Vector3();
        for (const st of under) {
          const top = topOf(st, new THREE.Vector3());
          const home = new THREE.Vector3(st.home.x, L, st.home.z);
          moved = Math.max(moved, st.free ? 1 : Math.hypot(top.x - home.x, top.z - home.z));
          vel.addScaledVector(st.topVel, 1 / under.length);
        }
        if (moved > SEAT) {
          /* out of the grooves: carried at the speed of the tops, popped up off them,
             spun by the two stumps moving apart */
          const v = vel.clone();
          v.y = Math.max(v.y, 0) + 0.6 + 0.35 * Math.hypot(vel.x, vel.z) + Math.random() * 0.5;
          const diff = under.length === 2 ? under[1].topVel.clone().sub(under[0].topVel) : new THREE.Vector3();
          const w = new THREE.Vector3((Math.random() - 0.5) * 8 + diff.z * 12, (Math.random() - 0.5) * 6 - diff.z * 4, (Math.random() - 0.5) * 8 - diff.y * 12);
          w.add(new THREE.Vector3(-vel.z, 0, vel.x).multiplyScalar(4 + Math.random() * 6));
          freeBail(b, v, w);
        } else {
          /* sitting in the grooves, it rides along on the tops */
          const a = topOf(under[0], new THREE.Vector3()), c = under[1] ? topOf(under[1], new THREE.Vector3()) : a;
          b.obj.position.copy(a).add(c).multiplyScalar(0.5);
          b.obj.position.y += 0.008;
        }
      }
      if (b.free) stepFree(b.free, dt);
    }
  }

  return {
    ballHit, knock,
    step(dt) {
      const h = Math.min(dt, 1 / 20) / SUB;
      for (const set of Object.values(sets)) {
        if (!set.active) continue;
        for (let k = 0; k < SUB; k++) stepSet(set, h);
      }
    },
    reset() {
      for (const set of Object.values(sets)) {
        set.active = false;
        set.stumps.forEach((st) => {
          st.planted = true; st.free = null; st.lean = { x: 0, z: 0 }; st.wx = st.wz = 0; st.topVel.set(0, 0, 0);
          st.obj.position.copy(st.home); st.obj.rotation.set(0, 0, 0); st.obj.quaternion.identity();
        });
        set.bails.forEach((b) => { b.seated = true; b.free = null; b.obj.position.copy(b.home); b.obj.rotation.set(0, 0, 0); b.obj.quaternion.identity(); });
      }
    },
    /* for the probe: how each piece ended up */
    state(key) {
      const set = sets[key];
      return set ? { stumps: set.stumps.map((st) => ({ free: !!st.free, lean: +Math.hypot(st.lean.x, st.lean.z).toFixed(3) })), bails: set.bails.map((b) => !b.seated) } : null;
    }
  };
}
