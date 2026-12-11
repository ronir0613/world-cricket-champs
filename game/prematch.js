/* ==========================================================================
   Before the first ball of a Quick Match, in the 3D ground:

   staff     the intro: the ground staff at work (two pushing the heavy roller
             down the pitch, two marking the creases, one checking the surface,
             others crossing the outfield). No players are out yet.
   toss      the toss in the middle: the two captains (armbands on), the
             presenter with a microphone on one side and a guest who flips the
             coin. The coin is a real object: it goes up off the guest's thumb,
             spins and lands on the pitch showing the result.
   walkout   the teams come out: the umpires through the players' gate, the
             fielding side out of its dugout behind its captain, then the two
             openers out of the batting side's dugout.

   const pre = createPrematch({ scene, teams, skins, lod, farLod, dugoutFrame, gateAt });
   pre.startStaff() / pre.stopStaff()
   pre.introShot(now)            camera { at(t) } for the intro, cut between the staff
   await pre.startToss()         builds and shows the toss party
   pre.tossShot(name, now, info) camera for "wide" | "flip" | "coin" | "talk" (info.winner: 0 | 1)
   await pre.flip("Heads")       resolves when the coin has landed
   pre.endToss()
   pre.startWalkout({ ... })     see below; pre.walkShot(kind, now); pre.endWalkout()
   pre.update(now, dt)           every frame while pre.busy
   ========================================================================== */
import * as THREE from "three";
import { loadRig } from "./rig.js";
import { rigKit, lookFor } from "./squad-nets.js";

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (k) => k * k * (3 - 2 * k);
const clamp01 = (k) => Math.max(0, Math.min(1, k));
/* the walk clip covers about this many metres a second at timeScale 1 */
const WALK_PACE = 1.2;
const STAFF = { shirt: "#f26b1d", trousers: "#232a36", helmet: "#232a36", trim: "#e6ff3a", panel: "#f26b1d", sponsor: "#f26b1d" };
const SUIT = { shirt: "#1a2130", trousers: "#1a2130", helmet: "#1a2130", trim: "#c9ced8", panel: "#1a2130", sponsor: "#1a2130" };
const GUEST = { shirt: "#5a6270", trousers: "#2a2f38", helmet: "#2a2f38", trim: "#e7e3d6", panel: "#5a6270", sponsor: "#5a6270" };
/* the toss is held on the pitch, a little towards the striker's end, facing +x */
const TOSS_AT = V3(0.15, 0, 9.2);
/* the coin lies on the pitch, whose surface is 1 cm up (world.js): resting
   at 3.5 mm it sat inside the pitch, so the close-up showed no coin */
const COIN_REST = 0.01 + 0.0035 + 0.002;

/* a kit with long sleeves (a suit or blazer) */
const longSleeves = (kit, skin) => ({ ...rigKit(kit, skin), sleeve: kit.shirt });

function mat(color, rough = 0.6, metal = 0) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); }

/* ---------- props ---------- */
function makeRoller() {
  const g = new THREE.Group();
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.7, 28), mat("#3f6b3a", 0.45, 0.35));
  drum.rotation.z = Math.PI / 2;
  drum.position.y = 0.42;
  drum.castShadow = true;
  const spin = new THREE.Group();
  spin.position.y = 0.42;
  drum.position.y = 0;
  spin.add(drum);
  /* a stripe so the drum is seen to turn */
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.05, 0.1), mat("#e8e2cf", 0.5));
  stripe.position.y = 0.41;
  spin.add(stripe);
  g.add(spin);
  const steel = mat("#2b2f36", 0.4, 0.6);
  for (const x of [-0.9, 0.9]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.95), steel);
    side.position.set(x, 0.45, -0.1);
    g.add(side);
    /* the handle bars back to the pushers */
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 8), steel);
    bar.position.set(x * 0.55, 0.78, -0.85);
    bar.rotation.x = -1.05;
    bar.rotation.z = x > 0 ? -0.25 : 0.25;
    g.add(bar);
  }
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 8), steel);
  grip.rotation.z = Math.PI / 2;
  grip.position.set(0, 1.05, -1.38);
  g.add(grip);
  g.userData.spin = spin;
  return g;
}
function makeTrolley() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.5), mat("#f2f2ee", 0.5));
  body.position.y = 0.2;
  body.castShadow = true;
  g.add(body);
  const wheel = new THREE.CylinderGeometry(0.07, 0.07, 0.04, 12), dark = mat("#22252b", 0.7);
  for (const [x, z] of [[-0.16, -0.18], [0.16, -0.18], [-0.16, 0.18], [0.16, 0.18]]) {
    const w = new THREE.Mesh(wheel, dark);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.07, z);
    g.add(w);
  }
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), dark);
  handle.position.set(0, 0.55, -0.32);
  handle.rotation.x = -0.5;
  g.add(handle);
  return g;
}
function makeMic() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.19, 10), mat("#15171b", 0.4, 0.3));
  handle.position.y = 0.06;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), mat("#3a3e46", 0.35, 0.6));
  head.position.y = 0.175;
  /* the broadcaster's cube on the handle */
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.06), mat("#c8102e", 0.5));
  flag.position.y = 0.115;
  g.add(handle, head, flag);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
/* the coin's two faces, drawn on canvases: heads a head in profile, tails a set of stumps */
function coinFace(kind) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  const grad = x.createRadialGradient(54, 50, 8, 64, 64, 64);
  grad.addColorStop(0, "#fff4c4");
  grad.addColorStop(1, "#c8962c");
  x.fillStyle = grad;
  x.fillRect(0, 0, 128, 128);
  x.strokeStyle = "#8a6318";
  x.lineWidth = 5;
  x.beginPath(); x.arc(64, 64, 56, 0, Math.PI * 2); x.stroke();
  x.fillStyle = "#8a6318";
  if (kind === "heads") {
    x.beginPath(); x.ellipse(66, 52, 20, 24, 0, 0, Math.PI * 2); x.fill();          /* head */
    x.beginPath(); x.moveTo(30, 104); x.quadraticCurveTo(64, 64, 98, 104); x.closePath(); x.fill();   /* shoulders */
    x.beginPath(); x.moveTo(46, 54); x.lineTo(40, 60); x.lineTo(47, 62); x.fill();   /* nose */
  } else {
    for (const sx of [44, 61, 78]) x.fillRect(sx, 38, 8, 58);                         /* stumps */
    x.fillRect(42, 32, 20, 6); x.fillRect(66, 32, 20, 6);                             /* bails */
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function makeCoin() {
  const edge = mat("#b58a2e", 0.35, 0.8);
  const heads = new THREE.MeshStandardMaterial({ map: coinFace("heads"), roughness: 0.35, metalness: 0.65 });
  const tails = new THREE.MeshStandardMaterial({ map: coinFace("tails"), roughness: 0.35, metalness: 0.65 });
  /* CylinderGeometry groups: side, top (+y, heads), bottom (tails) */
  const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.007, 32), [edge, heads, tails]);
  coin.castShadow = true;
  return coin;
}
/* the captain's armband: a band round the left upper arm with a C on it */
function makeArmband(color) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 32;
  const x = c.getContext("2d");
  x.fillStyle = color; x.fillRect(0, 0, 256, 32);
  x.fillStyle = "#ffffff"; x.font = "bold 26px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  for (const at of [64, 192]) x.fillText("C", at, 17);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.06, 0.075, 18, 1, true),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
  return band;
}
/* fit the band to a player: on the upper arm, a third of the way to the elbow */
export function wearArmband(player, color) {
  const upper = player.bones.upper_arm_L, lower = player.bones.forearm_L;
  if (!upper || !lower) return null;
  const band = makeArmband(color);
  const along = lower.position.clone();
  const len = along.length();
  band.position.copy(along).multiplyScalar(0.36);
  band.quaternion.setFromUnitVectors(V3(0, 1, 0), along.normalize());
  /* the band in the bone's space: scale with the bone so it hugs the sleeve */
  const ws = upper.getWorldScale(V3(0, 0, 0));
  band.scale.setScalar(1 / Math.max(1e-3, ws.x));
  band.userData.len = len;
  upper.add(band);
  return band;
}

/* ---------- a little arm IK, for a hand that holds something up ---------- */
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const wp = (o) => o.getWorldPosition(V3(0, 0, 0));
function turnBoneWorld(bone, q) {
  bone.parent.getWorldQuaternion(_pq);
  const local = _pq.clone().invert().multiply(q).multiply(_pq);
  bone.quaternion.premultiply(local);
  bone.updateMatrixWorld(true);
}
/* bend the elbow and swing the upper arm so the hand reaches `target`; side is
   the character's right-hand direction (the elbow bends about it when straight) */
function reach(player, target, side, arm = "R", amount = 1) {
  const up = player.bones["upper_arm_" + arm], lo = player.bones["forearm_" + arm], hand = player.bones["hand_" + arm];
  if (!up || !lo || !hand || amount <= 0) return;
  player.root.updateMatrixWorld(true);
  const a = wp(up), b = wp(lo), c = wp(hand);
  const goal = c.clone().lerp(target, amount);
  const lab = a.distanceTo(b), lbc = b.distanceTo(c);
  const lat = Math.min(lab + lbc - 1e-3, Math.max(0.05, a.distanceTo(goal)));
  const ba = a.clone().sub(b), bc = c.clone().sub(b);
  const cur = ba.angleTo(bc);
  const want = Math.acos(THREE.MathUtils.clamp((lab * lab + lbc * lbc - lat * lat) / (2 * lab * lbc), -1, 1));
  let axis = ba.clone().cross(bc);
  if (axis.lengthSq() < 1e-8) axis = side.clone();
  axis.normalize();
  turnBoneWorld(lo, _q.setFromAxisAngle(axis, want - cur));
  const c2 = wp(hand);
  turnBoneWorld(up, _q.setFromUnitVectors(c2.sub(a).normalize(), goal.clone().sub(a).normalize()));
}

export function createPrematch({ scene, teams, skins, lod = 0, farLod = 1, dugoutFrame, gateAt = null, reduceMotion = false }) {
  const rigReady = loadRig(["batting", "bowling", "fielding", "umpire"]);
  const root = new THREE.Group();
  scene.add(root);
  const kitFor = (team, i) => rigKit(team.kit, skins[i % skins.length]);

  /* ---------- the ground staff ---------- */
  let staff = null, staffT0 = 0, staffOn = false;
  async function buildStaff() {
    const rig = await rigReady;
    const group = new THREE.Group();
    const make = (i, l = lod) => rig.createPlayer("fielder", { kit: rigKit(STAFF, skins[i % skins.length]), lod: l });
    const roller = makeRoller();
    const trolleys = [makeTrolley(), makeTrolley()];
    group.add(roller, ...trolleys);
    const [p1, p2, m1, m2, look, feel, ...walkers] = await Promise.all([0, 1, 2, 3, 4, 5, 0, 2, 3, 1].map((s, i) => make(s, i < 6 ? lod : farLod)));
    const actors = [];
    const actor = (player, at) => { group.add(player.root); const a = { player, at, clip: null }; actors.push(a); return a; };
    /* the roller goes down the pitch at a slow walk, two pushing behind it */
    const ROLL = { z0: 1.8, z1: 17.2, speed: 0.55 };
    const rollZ = (t) => Math.min(ROLL.z1, ROLL.z0 + t * ROLL.speed);
    const rolling = (t) => ROLL.z0 + t * ROLL.speed < ROLL.z1;
    for (const [p, x] of [[p1, -0.42], [p2, 0.42]]) {
      actor(p, (t) => ({ x, z: rollZ(t) - 1.55, yaw: 0, clip: rolling(t) ? "walk" : "field_idle", rate: ROLL.speed / WALK_PACE }));
    }
    roller.userData.at = (t) => rollZ(t);
    /* marking the popping creases: crouched, working slowly across */
    const CREASE = [20.12 - 1.22, 1.22];
    const markers = [[m1, CREASE[0], 1], [m2, CREASE[1], -1]];
    markers.forEach(([p, z, dir], i) => {
      actor(p, (t) => ({ x: dir * (1.7 - Math.min(3.0, t * 0.09)), z: z + 0.25 * dir, yaw: dir > 0 ? -Math.PI / 2 : Math.PI / 2, clip: "keeper_crouch", rate: 0.25 }));
      trolleys[i].userData.at = (t) => ({ x: dir * (1.7 - Math.min(3.0, t * 0.09)) - dir * 0.45, z: z + 0.65 * dir, yaw: dir > 0 ? -Math.PI / 2 : Math.PI / 2 });
    });
    /* the head groundsman looks on; another presses the surface */
    actor(look, () => ({ x: -2.7, z: 9.8, yaw: Math.PI / 2 + 0.2, clip: "field_idle", rate: 1 }));
    actor(feel, () => ({ x: -1.2, z: 12.4, yaw: Math.PI / 2, clip: "keeper_crouch", rate: 0.2 }));
    /* across the outfield and back */
    const ROUTES = [[[-28, 22], [-8, 40]], [[26, -6], [31, 26]], [[12, 46], [-15, 52]], [[-36, -8], [-18, -28]]];
    walkers.forEach((p, i) => {
      const [[ax, az], [bx, bz]] = ROUTES[i];
      const len = Math.hypot(bx - ax, bz - az), speed = 1.25, off = i * 7;
      actor(p, (t) => {
        const d = (t * speed + off) % (2 * len);
        const back = d > len, k = back ? 2 - d / len : d / len;
        return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, yaw: Math.atan2(back ? ax - bx : bx - ax, back ? az - bz : bz - az), clip: "walk", rate: speed / WALK_PACE };
      });
    });
    root.add(group);
    return { group, actors, roller, trolleys, near: { roller, marker: actors[2], walker: actors[7] } };
  }
  const staffBuilt = { p: null };
  function startStaff(now) {
    staffOn = true;
    staffT0 = now;
    staffBuilt.p = staffBuilt.p || buildStaff().then((s) => { staff = s; staff.group.visible = staffOn; return s; });
    if (staff) staff.group.visible = true;
    return staffBuilt.p;
  }
  function stopStaff() { staffOn = false; if (staff) staff.group.visible = false; }
  function updateStaff(now, dt) {
    if (!staff || !staffOn) return;
    const t = now - staffT0;
    for (const a of staff.actors) {
      const s = a.at(t);
      a.player.root.position.set(s.x, 0, s.z);
      a.player.root.rotation.y = s.yaw;
      if (a.clip !== s.clip) { a.action = a.player.play(s.clip, { fade: 0.3 }); a.clip = s.clip; }
      a.action.timeScale = s.rate;
      a.player.update(dt);
    }
    const rz = staff.roller.userData.at(t);
    staff.roller.position.set(0, 0, rz);
    staff.roller.userData.spin.rotation.x = (rz - 1.8) / 0.42;
    for (const tr of staff.trolleys) { const s = tr.userData.at(t); tr.position.set(s.x, 0, s.z); tr.rotation.y = s.yaw; }
  }
  /* the intro's pictures: the ground from high up, then in among the staff */
  function introShot(now) {
    const t0 = now;
    return {
      at(t) {
        const s = t - t0;
        const near = staff && staff.near;
        if (s < 5.5 || !near) {
          const a = 2.25 + s * 0.085, r = 72 - Math.min(s, 20) * 0.9;
          return { pos: V3(Math.sin(a) * r, 27 - Math.min(s, 20) * 0.6, 10 + Math.cos(a) * r), look: V3(0, 1.2, 10), fov: 36 };
        }
        if (s < 11.5) {
          /* the roller coming towards us down the pitch */
          const k = ease(clamp01((s - 5.5) / 6)), p = near.roller.position;
          return { pos: V3(3.4 - k * 0.8, 1.35, p.z + 6.2 - k * 1.4), look: V3(0, 0.75, p.z - 0.6), fov: 32 };
        }
        if (s < 16.5) {
          /* the crease being marked at the far end, the stumps behind */
          const k = ease(clamp01((s - 11.5) / 5)), p = near.marker.player.root.position;
          return { pos: V3(p.x + 2.6 - k * 0.7, 1.15 - k * 0.25, p.z - 3.4 + k * 0.9), look: V3(p.x - 0.4, 0.35, p.z + 0.3), fov: 30 };
        }
        if (s < 21.5) {
          /* someone crossing the outfield, the stands behind */
          const k = (s - 16.5) / 5, p = near.walker.player.root.position;
          return { pos: V3(p.x - 6.5 + k * 1.2, 1.7, p.z - 5.5 - k * 0.6), look: V3(p.x, 1.1, p.z), fov: 26 };
        }
        /* back out wide over the square */
        const k = ease(clamp01((s - 21.5) / 8));
        return { pos: V3(38 - k * 6, 13 - k * 2.5, 30 - k * 6), look: V3(0, 0.6, 10), fov: 30 };
      }
    };
  }

  /* ---------- the toss ---------- */
  let toss = null;
  async function buildToss() {
    const rig = await rigReady;
    const [presenter, guest, capA, capB] = await Promise.all([
      rig.createPlayer("bowler", { kit: longSleeves(SUIT, skins[1]), lod }),
      rig.createPlayer("bowler", { kit: longSleeves(GUEST, skins[4]), lod }),
      rig.createPlayer("bowler", { kit: kitFor(teams[0], 0), lod }),
      rig.createPlayer("bowler", { kit: kitFor(teams[1], 3), lod })
    ]);
    const group = new THREE.Group();
    group.add(presenter.root, guest.root, capA.root, capB.root);
    /* each of the four his own hair and face, the same every match */
    presenter.setLook(lookFor("toss~presenter"));
    guest.setLook(lookFor("toss~guest"));
    capA.setLook(lookFor(teams[0].captain || `${teams[0].short}~captain`, teams[0].short));
    capB.setLook(lookFor(teams[1].captain || `${teams[1].short}~captain`, teams[1].short));
    wearArmband(capA, teams[0].kit.trim || "#f2c230");
    wearArmband(capB, teams[1].kit.trim || "#f2c230");
    const mic = makeMic(), coin = makeCoin();
    group.add(mic, coin);
    root.add(group);
    const C = TOSS_AT;
    const people = {
      presenter: { player: presenter, home: V3(C.x + 0.15, 0, C.z - 1.8), yaw: Math.PI / 2 - 0.45, clip: "field_idle" },
      capA: { player: capA, home: V3(C.x, 0, C.z - 0.85), yaw: Math.PI / 2 - 0.2, clip: "field_idle" },
      guest: { player: guest, home: V3(C.x - 0.3, 0, C.z + 0.05), yaw: Math.PI / 2, clip: "field_idle" },
      capB: { player: capB, home: V3(C.x, 0, C.z + 0.95), yaw: Math.PI / 2 + 0.2, clip: "field_idle" }
    };
    for (const p of Object.values(people)) {
      p.pos = p.home.clone();
      p.player.root.position.copy(p.pos);
      p.player.root.rotation.y = p.yaw;
      p.action = p.player.play(p.clip, { fade: 0 });
      p.action.time = Math.random() * 2;
    }
    return { group, people, mic, coin, coinState: { mode: "held" }, talk: null, talkT0: 0 };
  }
  async function startToss() {
    toss = toss || await buildToss();
    toss.group.visible = true;
    for (const p of Object.values(toss.people)) { p.pos.copy(p.home); p.turn = null; }
    toss.coinState = { mode: "held" };
    toss.talk = null;
    for (const p of Object.values(toss.people)) p.player.setTalking(false);
    return toss;
  }
  function endToss() { if (toss) toss.group.visible = false; }
  const side = (yaw) => V3(-Math.cos(yaw), 0, Math.sin(yaw));     /* the character's right hand side */
  const fwd = (yaw) => V3(Math.sin(yaw), 0, Math.cos(yaw));
  function chestOf(p) { return wp(p.player.bones.chest || p.player.bones.spine); }
  function headOf(p) { return wp(p.player.bones.head); }
  function updateToss(now, dt) {
    if (!toss || !toss.group.visible) return;
    const P = toss.people;
    /* who is speaking: the presenter introduces the toss into his microphone
       until the coin goes up; at the interview he asks, the captain answers,
       and back again. The jaw (game/rig.js setTalking) moves while they speak */
    const asked = toss.talk != null ? (toss.talk === 0 ? P.capA : P.capB) : null;
    let speaker = toss.coinState.mode === "held" ? P.presenter : null;
    if (asked) {
      const s = (now - toss.talkT0) % 8;
      speaker = s < 2.3 ? P.presenter : s > 2.7 ? asked : null;
    }
    for (const p of Object.values(P)) p.player.setTalking(p === speaker);
    for (const p of Object.values(P)) {
      const yaw = p.turn != null ? p.turn : p.yaw;
      p.player.root.position.copy(p.pos);
      p.player.root.rotation.y += Math.atan2(Math.sin(yaw - p.player.root.rotation.y), Math.cos(yaw - p.player.root.rotation.y)) * Math.min(1, dt * 6);
      p.player.update(dt);
    }
    /* the presenter holds the microphone up: to himself, or out to the captain he is talking to */
    const pr = P.presenter, prYaw = pr.player.root.rotation.y;
    pr.player.root.updateMatrixWorld(true);
    const chest = chestOf(pr), talkTo = toss.talk != null ? (toss.talk === 0 ? P.capA : P.capB) : null;
    const toward = talkTo ? headOf(talkTo).sub(chest).setY(0).normalize() : fwd(prYaw);
    const handAt = chest.clone().addScaledVector(fwd(prYaw), 0.26).addScaledVector(toward, talkTo ? 0.12 : 0).add(V3(0, 0.12, 0)).addScaledVector(side(prYaw), 0.06);
    reach(pr.player, handAt, side(prYaw), "R");
    const hand = wp(pr.player.bones.prop_R || pr.player.bones.hand_R);
    const mouth = talkTo ? headOf(talkTo).add(V3(0, -0.06, 0)) : headOf(pr).addScaledVector(fwd(prYaw), 0.12).add(V3(0, -0.07, 0));
    toss.mic.position.copy(hand);
    toss.mic.quaternion.setFromUnitVectors(V3(0, 1, 0), mouth.sub(hand).normalize());
    /* the guest: coin on the thumb at chest height, a flick up as it goes */
    const g = P.guest, gYaw = g.player.root.rotation.y;
    const cs = toss.coinState;
    const flick = cs.mode === "flight" ? Math.max(0, 1 - (now - cs.t0) / 0.35) : 0;
    const gHand = chestOf(g).addScaledVector(fwd(gYaw), 0.3).add(V3(0, -0.06 + flick * 0.16, 0)).addScaledVector(side(gYaw), 0.04);
    const holding = cs.mode === "held" || (cs.mode === "flight" && now - cs.t0 < 0.6);
    reach(g.player, gHand, side(gYaw), "R", holding ? 1 : Math.max(0, 1 - (now - cs.t0 - 0.6) / 0.5));
    const coin = toss.coin, gh = wp(g.player.bones.prop_R || g.player.bones.hand_R);
    if (cs.mode === "held") {
      coin.visible = true;
      coin.position.copy(gh).add(V3(0, 0.03, 0));
      coin.rotation.set(0, 0, 0);
    } else if (cs.mode === "flight") {
      const s = now - cs.t0;
      const G = 9.8, v0 = cs.v0;
      let y = cs.from.y + v0 * s - 0.5 * G * s * s;
      const k = Math.min(1, s / cs.T);
      coin.position.set(cs.from.x + (cs.to.x - cs.from.x) * k, Math.max(COIN_REST, y), cs.from.z + (cs.to.z - cs.from.z) * k);
      coin.rotation.set(cs.spin * s, 0.4, 0);
      if (s >= cs.T) { cs.mode = "settle"; cs.t1 = now; cs.startRot = coin.rotation.x % (Math.PI * 2); }
    } else if (cs.mode === "settle") {
      /* a small bounce and wobble, then flat on the face it fell */
      const s = now - cs.t1, k = clamp01(s / 0.45);
      const hop = Math.sin(Math.PI * Math.min(1, s / 0.22)) * 0.05 * (s < 0.22 ? 1 : 0);
      coin.position.y = COIN_REST + hop;
      const end = cs.result === "Heads" ? Math.PI * 2 * Math.round(cs.startRot / (Math.PI * 2)) : Math.PI * (2 * Math.round((cs.startRot - Math.PI) / (Math.PI * 2)) + 1);
      coin.rotation.x = cs.startRot + (end - cs.startRot) * ease(k) + Math.sin(s * 30) * 0.12 * (1 - k);
      if (k >= 1 && !cs.done) { cs.done = true; cs.resolve(); }
    }
  }
  function flip(result) {
    if (!toss) return Promise.resolve();
    const g = toss.people.guest, yaw = g.player.root.rotation.y;
    const from = toss.coin.position.clone();
    const to = from.clone().addScaledVector(fwd(yaw), 0.75).addScaledVector(side(yaw), -0.2).setY(0);
    const peak = reduceMotion ? 0.8 : 2.1;
    const v0 = Math.sqrt(2 * 9.8 * peak);
    /* time to come back down to the ground */
    const T = (v0 + Math.sqrt(v0 * v0 + 2 * 9.8 * (from.y - COIN_REST))) / 9.8;
    return new Promise((resolve) => {
      toss.coinState = { mode: "flight", t0: clockNow, from, to, v0, T, spin: 26, result, resolve };
    });
  }
  /* the toss pictures. info.winner: which captain the presenter talks to */
  function tossShot(name, now, info = {}) {
    const t0 = now, P = toss && toss.people;
    const C = TOSS_AT;
    if (!P) return { at: () => ({ pos: V3(C.x + 8, 1.8, C.z + 2), look: V3(C.x, 1.2, C.z), fov: 30 }) };
    if (name === "flip") {
      const g = P.guest.pos;
      return { at(t) {
        const cy = toss.coin.position.y;
        return { pos: V3(g.x + 3.6, 1.35, g.z + 1.5), look: V3(g.x + 0.3, 1.3 + Math.max(0, cy - 1.3) * 0.45, g.z + 0.15), fov: 46 };
      } };
    }
    if (name === "coin") {
      return { at(t) {
        const k = ease(clamp01((t - t0) / 2.2)), c = toss.coin.position;
        return { pos: V3(c.x + 0.62 - k * 0.2, 0.7 - k * 0.2, c.z + 0.32 - k * 0.1), look: c.clone(), fov: 26 };
      } };
    }
    if (name === "talk") {
      const cap = info.winner === 1 ? P.capB : P.capA;
      /* the presenter steps across to the captain who won; they face each other, open to the camera */
      const dir = info.winner === 1 ? -1 : 1;
      P.presenter.pos.copy(cap.home).add(V3(0.32, 0, 0.72 * dir * -1));
      P.presenter.player.root.position.copy(P.presenter.pos);
      const faceP = Math.atan2(cap.home.x - P.presenter.pos.x, cap.home.z - P.presenter.pos.z);
      P.presenter.turn = faceP; P.presenter.player.root.rotation.y = faceP;
      cap.turn = Math.atan2(P.presenter.pos.x - cap.home.x, P.presenter.pos.z - cap.home.z) * 0.55 + Math.PI / 2 * 0.45;
      toss.talk = info.winner === 1 ? 1 : 0;
      toss.talkT0 = now;
      /* a waist-up two-shot that favours the captain, easing in, so the faces
         (and who is talking) read even on a phone */
      const mid = cap.home.clone().lerp(P.presenter.pos, 0.4);
      return { at(t) {
        const k = ease(clamp01((t - t0) / 5));
        return { pos: V3(mid.x + 3.1 - k * 0.7, 1.62, mid.z + 0.45 * dir), look: V3(mid.x, 1.48, mid.z), fov: 26 };
      } };
    }
    /* "wide": the four of them in the middle, the camera easing in */
    const mid = V3(C.x, 0, C.z - 0.35);
    return { at(t) {
      const k = ease(clamp01((t - t0) / 6));
      return { pos: V3(mid.x + 8.6 - k * 2.2, 1.95 - k * 0.3, mid.z + 2.8 - k * 1.2), look: V3(mid.x, 1.2, mid.z), fov: 30 };
    } };
  }

  /* ---------- the walk out ----------
     walkers: [{ player, root, start: Vector3, dir: Vector3, lat, delay, speed, clip, floorY, floorEnd }]
     Each is hidden until its delay, then walks along dir, fanning out by lat metres. */
  let walk = null;
  function startWalkout(now, walkers) {
    walk = { t0: now, walkers };
    for (const w of walkers) {
      w.root.visible = false;
      w.yaw = Math.atan2(w.dir.x, w.dir.z);
      w.side = V3(w.dir.z, 0, -w.dir.x);
      w.started = false;
    }
  }
  function updateWalk(now, dt) {
    if (!walk) return;
    const t = now - walk.t0;
    for (const w of walk.walkers) {
      if (t < w.delay) { w.root.visible = false; continue; }
      if (!w.started) {
        w.started = true;
        w.root.visible = true;
        w.action = w.player.play(w.clip || "walk", { fade: 0 });
        w.action.time = Math.random();
      }
      const d = (t - w.delay) * w.speed;
      const fan = w.lat * ease(clamp01((d - 1.5) / 7));
      const p = w.start.clone().addScaledVector(w.dir, d).addScaledVector(w.side, fan);
      p.y = d < (w.floorEnd || 0) ? (w.floorY || 0) : 0;
      w.root.position.copy(p);
      w.root.rotation.y = w.yaw + (w.lat ? Math.sign(w.lat) * -0.12 * (1 - clamp01((d - 1.5) / 7)) : 0);
      w.action.timeScale = w.speed / WALK_PACE;
      w.player.update(dt);
    }
  }
  /* kind: "field" | "bat" | "wide". frame: the dugout's frame; exit: where they come out */
  function walkShot(kind, now, { frame, exit, frames, lag = 1 } = {}) {
    const t0 = now;
    if (kind === "wide") {
      const mid = frames.map((f) => f.exit).reduce((a, b) => a.add(b), V3(0, 0, 0)).multiplyScalar(1 / frames.length);
      const ahead = frames[0].frame.fwd.clone();
      return { at(t) {
        const k = ease(clamp01((t - t0) / 5));
        return { pos: mid.clone().addScaledVector(ahead, -6 + k * 3).setY(13 - k * 2), look: mid.clone().addScaledVector(ahead, 13).setY(0), fov: 48 };
      } };
    }
    const F = frame;
    /* a different shot each walkout: ahead of the group tracking back with them;
       down low at the gate looking up as they file past, the camera rising; or
       behind them, high, the aim lifting off their backs to the whole ground */
    const style = Math.floor(Math.random() * 3);
    return { at(t) {
      /* framed on the group a step or two behind the leader (who sets off a second in) */
      const s = t - t0;
      const lead = Math.max(1.2, (s - lag) * 1.3 - 1.2);
      if (style === 1) {
        const k = ease(clamp01(s / 5));
        return {
          pos: exit.clone().addScaledVector(F.fwd, 4.6).addScaledVector(F.side, -F.gate * 3.4).setY(0.45 + k * 1.3),
          look: exit.clone().addScaledVector(F.fwd, lead).setY(1.5 - k * 0.3), fov: 38 - k * 4
        };
      }
      if (style === 2) {
        const k = ease(clamp01(s / 5));
        return {
          pos: exit.clone().addScaledVector(F.fwd, lead - 4.6).addScaledVector(F.side, F.gate * 2.6).setY(3.3 + k * 1.0),
          look: exit.clone().addScaledVector(F.fwd, lead + 3 + k * 9).setY(0.9 + k * 0.6), fov: 38 + k * 10
        };
      }
      return {
        pos: exit.clone().addScaledVector(F.fwd, lead + 7.2).addScaledVector(F.side, -F.gate * 2.1).setY(1.55),
        look: exit.clone().addScaledVector(F.fwd, lead).setY(1.15), fov: 34
      };
    } };
  }
  function endWalkout() {
    if (!walk) return;
    for (const w of walk.walkers) { w.root.visible = true; if (w.action) w.action.timeScale = 1; }
    walk = null;
  }

  let clockNow = 0;
  return {
    startStaff, stopStaff, introShot,
    startToss, endToss, tossShot, flip,
    startWalkout, walkShot, endWalkout,
    get busy() { return staffOn || !!(toss && toss.group.visible) || !!walk; },
    get tossParty() { return toss && toss.people; },
    update(now, dt) {
      clockNow = now;
      updateStaff(now, dt);
      updateToss(now, dt);
      updateWalk(now, dt);
    },
    destroy() { scene.remove(root); }
  };
}
