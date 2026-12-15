/* ==========================================================================
   The practice nets at the training ground (Practice Nets, game/nets.js).

   buildNetLanes(scene, quality, { kit }) -> { group, stop(p, prev) }
     Three lanes side by side on the square, ours in the middle on the real
     pitch: an artificial practice strip with its crease markings at both
     ends, netting down both sides of the batter's half and across the back
     on steel poles with a top rail, and the kit round them: bags, bats
     leaning on the netting, helmets, pads, balls, drinks, cones, stumps.
     No one else is about: just the batter (and the bowler, or the machine).

   buildBowlingMachine() -> { group, mouth, setX(x), fire() }: the two-wheel
     machine that feeds the batter in batting practice.

   stop(p, prev): where a hit ball would meet our lane's netting between two
   points of its flight (null if it doesn't), so the nets can drop it there.

   Coordinates as in world.js: the striker's stumps at z = 0, the bowler's at
   z = PITCH.length, the camera's usual view from beyond the bowler (+z).
   ========================================================================== */
import * as THREE from "three";
import { PITCH } from "./ball.js";
import { KITS } from "./figure.js";

const LANE = 3.5;            /* lane width, net to net */
const NET_H = 3.2;           /* height of the side and back netting */
const BACK_Z = -3.2;         /* the back net, behind the batter */
const FRONT_Z = 12.5;        /* the side nets run from the back net to here */
const POLE_STEP = 3.1;

/* diamond mesh netting: dark twine on clear, tiled */
function netTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 64, 64);
  ctx.strokeStyle = "rgba(28,32,36,0.95)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, 32); ctx.lineTo(32, 0); ctx.lineTo(64, 32); ctx.lineTo(32, 64); ctx.closePath();
  ctx.moveTo(-32, 32); ctx.lineTo(0, 0); ctx.moveTo(64, 0); ctx.lineTo(96, 32);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/* the artificial strip: green synthetic weave with white crease markings.
   len metres long from z0, w wide */
function stripTexture(len, w, z0, tone) {
  const PX = 48;                                     /* pixels a metre */
  const c = document.createElement("canvas");
  c.width = Math.round(w * PX); c.height = Math.round(len * PX);
  const ctx = c.getContext("2d");
  ctx.fillStyle = tone; ctx.fillRect(0, 0, c.width, c.height);
  /* the weave: fine lengthways stripes */
  for (let x = 0; x < c.width; x += 3) { ctx.fillStyle = x % 6 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.05)"; ctx.fillRect(x, 0, 1.5, c.height); }
  /* scuffs where the bowlers land and the batter stands */
  const scuff = (z, r) => { const y = c.height - (z - z0) * PX; const g = ctx.createRadialGradient(c.width / 2, y, 0, c.width / 2, y, r * PX); g.addColorStop(0, "rgba(255,255,255,0.10)"); g.addColorStop(1, "rgba(255,255,255,0)"); ctx.fillStyle = g; ctx.fillRect(0, y - r * PX, c.width, r * 2 * PX); };
  scuff(0.6, 1.0); scuff(PITCH.length - 1.6, 1.2); scuff(4.5, 1.6);
  ctx.fillStyle = "#f4f4ee";
  const line = (x0, za, x1, zb) => {
    const X = (x) => c.width / 2 + x * PX, Y = (z) => c.height - (z - z0) * PX;
    ctx.fillRect(Math.min(X(x0), X(x1)) - 1.5, Math.min(Y(za), Y(zb)) - 1.5, Math.abs(X(x1) - X(x0)) + 3, Math.abs(Y(zb) - Y(za)) + 3);
  };
  for (const [stumps, dir] of [[0, 1], [PITCH.length, -1]]) {
    const pop = stumps + dir * 1.22;
    line(-w / 2 + 0.05, pop, w / 2 - 0.05, pop);                          /* popping crease */
    line(-1.32, stumps, 1.32, stumps);                                     /* bowling crease */
    for (const x of [-1.32, 1.32]) line(x, stumps - dir * 0.6, x, pop);    /* return creases */
    for (const x of [-0.89, 0.89]) line(x, pop, x, pop + dir * 0.35);      /* wide guides */
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildNetLanes(scene, quality) {
  const group = new THREE.Group();
  group.name = "netLanes";
  const centres = [-LANE, 0, LANE];
  const edges = [-1.5 * LANE, -0.5 * LANE, 0.5 * LANE, 1.5 * LANE];

  /* the strips: ours a little brighter (newer), from behind the batter to past the bowler's crease */
  const z0 = -1.6, len = PITCH.length + 3.4;
  for (const x of centres) {
    const w = 3.15;                    /* a touch wider than the pitch under it */
    const mat = new THREE.MeshStandardMaterial({ map: stripTexture(len, w, z0, x ? "#3f7f52" : "#3a8a55"), roughness: 0.95 });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, len), mat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.set(x, 0.016, z0 + len / 2);
    strip.receiveShadow = true;
    group.add(strip);
    /* the worn grass of each run-up */
    const run = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 18), new THREE.MeshStandardMaterial({ color: "#7c8a4e", roughness: 1, transparent: true, opacity: 0.55, depthWrite: false }));
    run.rotation.x = -Math.PI / 2;
    run.position.set(x + 0.2, 0.012, PITCH.length + 1.8 + 9);
    group.add(run);
  }

  /* netting: down each side of the batter's half and across the back */
  const tex = netTexture();
  const netMat = (w, h) => {
    const t = tex.clone(); t.needsUpdate = true;
    t.repeat.set(w / 0.18, h / 0.18);
    return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.08, depthWrite: false, side: THREE.DoubleSide, roughness: 1, color: "#ffffff" });
  };
  const sideLen = FRONT_Z - BACK_Z;
  for (const x of edges) {
    /* a net hangs a little slack: lower in the middle of each span */
    const g = new THREE.PlaneGeometry(sideLen, NET_H, 24, 4);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getX(i) / sideLen + 0.5) * sideLen / POLE_STEP;
      const sag = Math.sin(Math.PI * (u - Math.floor(u))) * 0.06 * (pos.getY(i) / NET_H + 0.5);
      pos.setZ(i, sag);
    }
    const net = new THREE.Mesh(g, netMat(sideLen, NET_H));
    net.rotation.y = Math.PI / 2;
    net.position.set(x, NET_H / 2, BACK_Z + sideLen / 2);
    group.add(net);
  }
  const backW = edges[3] - edges[0];
  const back = new THREE.Mesh(new THREE.PlaneGeometry(backW, NET_H), netMat(backW, NET_H));
  back.position.set(0, NET_H / 2, BACK_Z);
  group.add(back);
  /* a green skirt along the bottom of every net, where the ball gets in */
  const skirtMat = new THREE.MeshStandardMaterial({ color: "#20402e", roughness: 0.9, side: THREE.DoubleSide });
  for (const x of edges) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(sideLen, 0.35), skirtMat);
    s.rotation.y = Math.PI / 2; s.position.set(x, 0.175, BACK_Z + sideLen / 2); group.add(s);
  }
  const skirt = new THREE.Mesh(new THREE.PlaneGeometry(backW, 0.35), skirtMat);
  skirt.position.set(0, 0.175, BACK_Z); group.add(skirt);

  /* poles and top rails */
  const steel = new THREE.MeshStandardMaterial({ color: "#3e4a52", roughness: 0.5, metalness: 0.5 });
  const poles = [];
  for (const x of edges) for (let z = BACK_Z; z <= FRONT_Z + 0.01; z += POLE_STEP) poles.push([x, z]);
  for (const x of centres) poles.push([x, BACK_Z]);
  const poleGeo = new THREE.CylinderGeometry(0.035, 0.045, NET_H + 0.25, 8).translate(0, (NET_H + 0.25) / 2, 0);
  const poleMesh = new THREE.InstancedMesh(poleGeo, steel, poles.length);
  const m = new THREE.Matrix4();
  poles.forEach(([x, z], i) => poleMesh.setMatrixAt(i, m.makeTranslation(x, 0, z)));
  poleMesh.castShadow = true;
  group.add(poleMesh);
  /* a top rail between two points at the same height (along x or along z) */
  const rail = (x0, z0r, x1, z1) => {
    const L = Math.hypot(x1 - x0, z1 - z0r);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, L, 6), steel);
    if (x1 !== x0) r.rotation.z = Math.PI / 2; else r.rotation.x = Math.PI / 2;
    r.position.set((x0 + x1) / 2, NET_H + 0.02, (z0r + z1) / 2);
    group.add(r);
  };
  for (const x of edges) rail(x, BACK_Z, x, FRONT_Z);
  rail(edges[0], BACK_Z, edges[3], BACK_Z);

  /* the kit round the nets: bags, bats against the netting, helmets, pads,
     balls about, drinks and a cool box, cones, a spare set of stumps */
  props(group, quality);

  scene.add(group);

  /* where a ball going from prev to p meets our lane's netting (below the top rail) */
  const half = LANE / 2;
  function stop(p, prev) {
    if (!prev) return null;
    if (p.y > NET_H || p.z > FRONT_Z) return null;
    if (Math.abs(p.x) >= half && Math.abs(prev.x) < half) {
      const k = (Math.sign(p.x) * half - prev.x) / (p.x - prev.x);
      return { x: Math.sign(p.x) * (half - 0.08), y: prev.y + (p.y - prev.y) * k, z: prev.z + (p.z - prev.z) * k };
    }
    if (p.z <= BACK_Z && prev.z > BACK_Z) {
      const k = (BACK_Z - prev.z) / (p.z - prev.z);
      return { x: prev.x + (p.x - prev.x) * k, y: prev.y + (p.y - prev.y) * k, z: BACK_Z + 0.08 };
    }
    return null;
  }
  return { group, stop, lane: { half, back: BACK_Z, front: FRONT_Z, height: NET_H } };
}

/* ---------------------------------------------------------- the kit about */
const mats = new Map();
function mat(color, rough = 0.7, metal = 0) {
  const key = color + rough + metal;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  return mats.get(key);
}
function mesh(geo, m, x, y, z, ry = 0, rx = 0, rz = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
  o.castShadow = o.receiveShadow = true;
  return o;
}
/* a bat: blade, shoulders, handle and grip, standing on its toe */
function bat(colour = "#c9a46a") {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(0.108, 0.56, 0.05), mat(colour, 0.6), 0, 0.28, 0));
  g.add(mesh(new THREE.BoxGeometry(0.108, 0.06, 0.035), mat(colour, 0.6), 0, 0.585, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.30, 8), mat("#1d1f24", 0.8), 0, 0.76, 0));
  return g;
}
/* a helmet: a dome, a peak and the grille */
function helmet(colour) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(colour, 0.35), 0, 0.02, 0));
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.015, 0.09), mat(colour, 0.35), 0, 0.03, 0.12));
  g.add(mesh(new THREE.TorusGeometry(0.11, 0.008, 4, 12, Math.PI), mat("#8a9098", 0.4, 0.6), 0, -0.02, 0.06, 0, -0.5));
  return g;
}
/* a kit bag on wheels, unzipped with a pair of pads on top */
function kitBag(colour) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(1.0, 0.36, 0.38), mat(colour, 0.85), 0, 0.2, 0));
  g.add(mesh(new THREE.BoxGeometry(1.0, 0.03, 0.06), mat("#1d1f24", 0.6), 0, 0.395, 0));
  for (const x of [-0.42, 0.42]) g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), mat("#1d1f24", 0.6), x, 0.05, 0.17, 0, Math.PI / 2));
  for (const x of [-0.12, 0.14]) g.add(mesh(new THREE.BoxGeometry(0.17, 0.08, 0.66), mat("#f2f2ee", 0.7), x, 0.44, 0.06, 0.08));
  return g;
}
/* a drinks bottle: body and cap */
function bottle(colour) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.2, 10), mat(colour, 0.25), 0, 0.1, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.028, 0.04, 8), mat("#f4f4f4", 0.4), 0, 0.22, 0));
  return g;
}
/* a red cricket ball, a little worn */
const BALL_GEO = new THREE.SphereGeometry(0.036, 10, 8);
function ballAt(x, z, colour = "#a81c2c") { return mesh(BALL_GEO, mat(colour, 0.5), x, 0.036, z); }
function cone(colour = "#ff7a1a") {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.1, 0.22, 12, 1, true), mat(colour, 0.6), 0, 0.11, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.015, 12), mat(colour, 0.6), 0, 0.008, 0));
  return g;
}

function props(group, quality) {
  const B = BACK_Z, E = 1.5 * LANE;
  const put = (o, x, z, ry = 0) => { o.position.set(x, o.position.y, z); o.rotation.y = ry; group.add(o); return o; };
  /* behind the back net: the kit bags, helmets on top, bats against the net */
  put(kitBag("#1d2b4a"), -1.2, B - 0.9, 0.12);
  put(kitBag("#7a1f2b"), 1.6, B - 1.0, -0.2);
  put(kitBag("#20402e"), -4.4, B - 0.8, 0.3);
  const h1 = put(helmet("#1d2b4a"), -1.45, B - 0.9, 0.6); h1.position.y = 0.42;
  const h2 = put(helmet("#7a1f2b"), 1.95, B - 1.0, -1.2); h2.position.y = 0.42;
  const h3 = put(helmet("#2c3442"), -0.3, B - 0.55, 2.2); h3.position.y = 0.11;
  /* bats leaning on the back net from behind it */
  for (const [x, lean, c] of [[-2.25, 0.2, "#c9a46a"], [-2.05, 0.22, "#d8b47a"], [0.55, 0.18, "#cfa86c"], [2.9, 0.2, "#c39a5e"]]) {
    const b = bat(c);
    b.position.set(x, 0, B - 0.3);
    b.rotation.set(lean, (x * 7) % 0.4, 0);
    group.add(b);
  }
  /* a bat and a pair of gloves on the grass by our lane's back corner */
  const lying = bat("#cfa86c"); lying.position.set(1.95, 0.03, B + 0.6); lying.rotation.set(Math.PI / 2, 0.4, 0); group.add(lying);
  for (const dx of [0, 0.17]) group.add(mesh(new THREE.BoxGeometry(0.13, 0.05, 0.2), mat("#f2f2ee", 0.8), 2.4 + dx, 0.025, B + 1.1, 0.3));
  /* drinks: a cool box with bottles on and around it, by the end of the side net */
  const cool = new THREE.Group();
  cool.add(mesh(new THREE.BoxGeometry(0.6, 0.38, 0.4), mat("#1f5fbf", 0.5), 0, 0.19, 0));
  cool.add(mesh(new THREE.BoxGeometry(0.62, 0.06, 0.42), mat("#f4f4f4", 0.5), 0, 0.41, 0));
  put(cool, E + 1.1, FRONT_Z - 2.5, 0.3);
  ["#1aa1d6", "#f2c230", "#15945e", "#e4572e"].forEach((c, i) => {
    const bt = bottle(c);
    if (i < 2) { bt.position.set(E + 0.95 + i * 0.16, 0.44, FRONT_Z - 2.45); group.add(bt); }
    else put(bt, E + 0.6 + i * 0.12, FRONT_Z - 2.0 + i * 0.1);
  });
  /* a towel over the cool box's corner and a plastic chair beside it */
  const chair = new THREE.Group();
  chair.add(mesh(new THREE.BoxGeometry(0.46, 0.05, 0.44), mat("#e9ebee", 0.6), 0, 0.44, 0));
  chair.add(mesh(new THREE.BoxGeometry(0.46, 0.45, 0.05), mat("#e9ebee", 0.6), 0, 0.68, -0.2, 0, -0.12));
  for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) chair.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.44, 5), mat("#e9ebee", 0.6), x, 0.22, z));
  put(chair, E + 1.9, FRONT_Z - 2.6, -0.6);
  /* balls about: a bucket by our bowler's mark with some spilled, odd ones in the side lanes */
  const bucket = new THREE.Group();
  bucket.add(mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.32, 14, 1, true), mat("#e8e4d8", 0.7), 0, 0.16, 0));
  bucket.add(mesh(new THREE.CircleGeometry(0.15, 14), mat("#a81c2c", 0.6), 0, 0.27, 0, 0, -Math.PI / 2));
  put(bucket, -1.25, PITCH.length + 2.4);
  for (const [x, z] of [[-1.05, PITCH.length + 2.7], [-1.45, PITCH.length + 2.1], [-0.9, PITCH.length + 2.25]]) group.add(ballAt(x, z));
  for (const [x, z] of [[-LANE + 0.9, 3.5], [-LANE - 1.0, 8.2], [LANE + 0.6, 1.2], [LANE - 1.2, 6.4], [-1.55, B + 0.4], [1.45, B + 0.2], [LANE + 1.3, B + 0.5]]) group.add(ballAt(x, z));
  /* cones marking the run-ups, and a spare set of stumps in the next lane */
  for (const x of [-LANE, LANE]) for (const z of [PITCH.length + 9, PITCH.length + 15]) put(cone(), x + 0.4, z);
  put(cone("#f2c230"), 0.7, PITCH.length + 14);
  for (const dx of [-0.115, 0, 0.115]) group.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.71, 8), mat("#f3efe6", 0.5), -LANE + dx, 0.355, 0));
  for (const dx of [-0.115, 0, 0.115]) group.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.71, 8), mat("#f3efe6", 0.5), LANE + dx, 0.355, 0));
  /* a coach's clipboard and a stack of plastic marker discs on the grass */
  put(mesh(new THREE.BoxGeometry(0.24, 0.015, 0.32), mat("#7a5a3a", 0.8), 0, 0.008, 0), E + 0.7, FRONT_Z - 1.4, 0.5);
  for (let i = 0; i < 6; i++) group.add(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.012, 12), mat(i % 2 ? "#ff7a1a" : "#f2c230", 0.6), E + 0.4, 0.006 + i * 0.012, FRONT_Z - 0.9));
  if (!quality.shadows) group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
}

/* ----------------------------------------------------- the bowling machine
   A modern two-wheel machine: a wheeled trolley base, a telescopic column,
   and the head, two tyres one above the other between white side plates,
   the ball fed from the hopper on top down a tube into the gap between the
   tyres and out of the front at the release point (towards the batter, -z).
   The group's origin is on the ground under the mouth. */
export function buildBowlingMachine(release = { x: 0.15, y: 2.1, z: 18.6 }) {
  const g = new THREE.Group();
  g.name = "bowlingMachine";
  /* its own materials (not the shared prop ones): it fades while the ball is in the air */
  const own = [];
  const mm = (color, rough, metal = 0, opacity = 1) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, transparent: true, opacity });
    m.userData.base = opacity; own.push(m); return m;
  };
  const shell = mm("#f2f3f5", 0.35, 0.05), accent = mm("#15945e", 0.4, 0.1), chrome = mm("#c7ccd2", 0.25, 0.85),
    graphite = mm("#2a2f36", 0.5, 0.4), tyre = mm("#141618", 0.85), clear = mm("#e8eef2", 0.1, 0, 0.42), red = mm("#a81c2c", 0.5);
  const H = release.y, R = 0.16, GAP = 0.036;          /* tyre radius; the ball passes between them */
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = mesh(geo, m, x, y, z, ry, rx, rz); g.add(o); return o; };
  const BZ = 0.12;                                     /* the column stands right under the head */
  const YOKE = H - 2 * R - GAP / 2 - 0.05;

  /* trolley: a low chassis, two transport wheels at the back and two rubber feet at the front */
  add(new THREE.BoxGeometry(0.56, 0.06, 0.8), graphite, 0, 0.16, BZ + 0.1);
  add(new THREE.BoxGeometry(0.6, 0.02, 0.84), accent, 0, 0.195, BZ + 0.1);
  for (const x of [-0.31, 0.31]) {
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 20), tyre, x, 0.13, BZ + 0.42, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 14), chrome, x, 0.13, BZ + 0.42, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.035, 0.05, 0.13, 10), graphite, x * 0.8, 0.065, BZ - 0.22);
  }
  /* the column: a thick lower tube, a slimmer chrome tube telescoping out of it, a clamp between */
  const low = YOKE - 0.45;
  add(new THREE.CylinderGeometry(0.055, 0.06, low - 0.19, 16), graphite, 0, 0.19 + (low - 0.19) / 2, BZ);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 16), accent, 0, low, BZ);
  add(new THREE.CylinderGeometry(0.038, 0.038, YOKE - low, 14), chrome, 0, (low + YOKE) / 2, BZ);
  /* the yoke the head sits in */
  add(new THREE.BoxGeometry(0.2, 0.04, 0.14), graphite, 0, YOKE, BZ);

  /* the head: two tyres one above the other, axles across (x) */
  for (const dy of [R + GAP / 2, -(R + GAP / 2)]) {
    add(new THREE.CylinderGeometry(R, R, 0.1, 32), tyre, 0, H + dy, 0.12, 0, 0, Math.PI / 2);
    add(new THREE.CylinderGeometry(R * 0.55, R * 0.55, 0.104, 24), chrome, 0, H + dy, 0.12, 0, 0, Math.PI / 2);
    /* the motors on the right-hand plate */
    add(new THREE.CylinderGeometry(0.065, 0.065, 0.14, 18), graphite, 0.2, H + dy, 0.12, 0, 0, Math.PI / 2);
  }
  /* slim side frames holding the axles, a green band on each, and a guard arc over the top tyre */
  for (const x of [-0.075, 0.075]) {
    add(new THREE.BoxGeometry(0.025, H + R + 0.05 - YOKE, 0.13), shell, x, (H + R + 0.05 + YOKE) / 2, 0.12);
    add(new THREE.BoxGeometry(0.027, 0.05, 0.132), accent, x, H, 0.12);
  }
  add(new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.13, 24, 1, true, Math.PI * 0.15, Math.PI * 0.7), shell, 0, H + R + GAP / 2, 0.12, 0, 0, Math.PI / 2).material.side = THREE.DoubleSide;

  /* the hopper on top with a few balls in it, and the feed tube down into the gap from behind */
  const hz = 0.5, hy = H + 0.26;
  add(new THREE.LatheGeometry([new THREE.Vector2(0.03, 0), new THREE.Vector2(0.06, 0.03), new THREE.Vector2(0.14, 0.15), new THREE.Vector2(0.155, 0.19)], 24), clear, 0, hy, hz).material.side = THREE.DoubleSide;
  add(new THREE.TorusGeometry(0.155, 0.009, 6, 28), chrome, 0, hy + 0.19, hz, Math.PI / 2);
  /* two stays from the side frames up to the hopper's rim */
  for (const x of [-0.075, 0.075]) {
    const a = new THREE.Vector3(x, H + R + 0.04, 0.12), b = new THREE.Vector3(x * 1.9, hy + 0.15, hz);
    const stay = add(new THREE.CylinderGeometry(0.012, 0.012, a.distanceTo(b), 8), chrome, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    stay.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }
  for (const [x, y, z] of [[0.04, 0.08, 0.02], [-0.05, 0.1, -0.03], [0.0, 0.13, 0.06], [0.07, 0.14, -0.05]]) add(BALL_GEO, red, x, hy + y, hz + z);
  const feed = new THREE.CatmullRomCurve3([new THREE.Vector3(0, hy, hz), new THREE.Vector3(0, H + 0.14, 0.42), new THREE.Vector3(0, H + 0.02, 0.33)]);
  add(new THREE.TubeGeometry(feed, 16, 0.045, 10), clear, 0, 0, 0).material.side = THREE.DoubleSide;
  /* the control box on the column, its cable curling to the ground */
  add(new THREE.BoxGeometry(0.16, 0.2, 0.07), graphite, 0.11, low - 0.15, BZ);
  add(new THREE.BoxGeometry(0.1, 0.04, 0.005), accent, 0.11, low - 0.1, BZ - 0.038);
  const cable = new THREE.CatmullRomCurve3([new THREE.Vector3(0.15, low - 0.25, BZ), new THREE.Vector3(0.3, 0.4, BZ + 0.2), new THREE.Vector3(0.45, 0.02, BZ + 0.6), new THREE.Vector3(0.9, 0.02, BZ + 1.4)]);
  add(new THREE.TubeGeometry(cable, 24, 0.012, 6), tyre, 0, 0, 0);

  /* where the ball comes out: the front of the gap between the tyres */
  const mouth = new THREE.Object3D();
  mouth.position.set(0, H, 0.12 - R);
  g.add(mouth);
  g.position.set(release.x, 0, release.z);
  let kick = 0, alpha = 1;
  const wheels = g.children.filter((o) => o.material === tyre && o.geometry.type === "CylinderGeometry" && o.position.y > 1);
  return {
    group: g, mouth,
    setX(x) { g.position.x = x; },
    fire() { kick = 1; },
    /* the tyres spin, and the head nods a little as it fires */
    update(dt) {
      kick = Math.max(0, kick - dt * 6);
      g.rotation.x = -0.02 * kick;
      wheels.forEach((w, i) => { w.rotation.x += (i ? -1 : 1) * dt * 40; });
    },
    /* see-through (a near 0) while the ball is in the air: from the batting
       camera it would hide the ball and the length it lands on */
    fade(a, dt) {
      alpha += (a - alpha) * Math.min(1, dt * 12);
      for (const m of own) { m.opacity = m.userData.base * alpha; m.depthWrite = alpha > 0.98 && m.userData.base === 1; }
      g.traverse((o) => { if (o.isMesh) o.castShadow = alpha > 0.5; });
    }
  };
}

/* ------------------------------------------------------ the practice kit
   dressForNets(player, skin): the nets batter's training kit on the squad
   rig. White shirt and white shorts (the rig's trousers, cut off above the
   knee in the shader, so the calf below shows skin behind the leg pads), a
   thigh guard strapped to the front of each thigh and a guard round each
   forearm. The rig's batter is player = createSquadBatter(...).player. */
export const NETS_KIT = { shirt: "#f4f2ea", trim: "#15945e", trousers: "#f6f4ec", helmet: "#1c2541", sponsor: "#f4f2ea" };

export function dressForNets(player, skin = "#a8774f") {
  const mesh = player.lods[0];
  if (!mesh || !mesh.skeleton) return;
  const sk = mesh.skeleton, bones = player.bones;
  const bindOf = (name) => {
    const i = sk.bones.indexOf(bones[name]);
    if (i < 0) return null;
    const m = sk.boneInverses[i].clone().invert().premultiply(mesh.bindMatrixInverse);
    return new THREE.Vector3().setFromMatrixPosition(m);
  };
  /* shorts: in the bind pose, trousers below a quarter of the way down from knee to hip show skin */
  const hip = bindOf("thigh_L"), knee = bindOf("shin_L");
  if (hip && knee) {
    const up = hip.clone().sub(knee);
    const len = up.length();
    up.normalize();
    const cut = knee.dot(up) + len * 0.22;
    const mat = mesh.material;
    const trousers = new THREE.Color(NETS_KIT.trousers), skinC = new THREE.Color(skin);
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, r) => {
      if (prev) prev(shader, r);
      Object.assign(shader.uniforms, { uUp: { value: up }, uCut: { value: cut }, uTrousers: { value: trousers }, uSkin: { value: skinC } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uUp;\nvarying float vBindH;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBindH = dot(position, uUp);");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float uCut;\nuniform vec3 uTrousers;\nuniform vec3 uSkin;\nvarying float vBindH;")
        .replace("#include <map_fragment>", "#include <map_fragment>\nif (vBindH < uCut && distance(diffuseColor.rgb, uTrousers) < 0.006) diffuseColor.rgb = uSkin;");
    };
    mat.customProgramCacheKey = () => "nets-shorts";
    mat.needsUpdate = true;
  }
  /* the guards: shells on the bones, in each bone's own frame (its y runs down the limb) */
  const guardMat = new THREE.MeshStandardMaterial({ color: "#e9eef2", roughness: 0.55, side: THREE.DoubleSide });
  const strapMat = new THREE.MeshStandardMaterial({ color: "#1c2541", roughness: 0.8, side: THREE.DoubleSide });
  const toe = bindOf("toe_L"), foot = bindOf("foot_L");
  const fwdBind = toe && foot ? toe.clone().sub(foot).normalize() : new THREE.Vector3(0, 0, 1);
  function guard(boneName, childName, { radius, from, to, arc, front }) {
    const bone = bones[boneName], child = bones[childName];
    if (!bone || !child) return;
    const L = child.position.length();
    const axis = child.position.clone().normalize();
    /* the front, in the bone's frame: the bind-pose forward (toes) carried into it */
    const i = sk.bones.indexOf(bone);
    const boneBind = sk.boneInverses[i].clone().invert().premultiply(mesh.bindMatrixInverse);
    const inv = new THREE.Matrix3().setFromMatrix4(boneBind).invert();
    const f = (front || fwdBind).clone().applyMatrix3(inv);
    f.sub(axis.clone().multiplyScalar(f.dot(axis))).normalize();
    const x = new THREE.Vector3().crossVectors(axis, f).normalize();
    const basis = new THREE.Matrix4().makeBasis(x, axis, f);
    const h = (to - from) * L, r = radius * L;
    const g = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, h, 20, 1, true, -arc / 2, arc), guardMat);
    shell.position.y = (from + to) / 2 * L;
    g.add(shell);
    for (const s of [0.28, 0.72]) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.97, r * 0.97, h * 0.08, 20, 1, true), strapMat);
      strap.position.y = (from + (to - from) * s) * L;
      g.add(strap);
    }
    g.quaternion.setFromRotationMatrix(basis);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    bone.add(g);
  }
  for (const side of ["L", "R"]) {
    guard(`thigh_${side}`, `shin_${side}`, { radius: 0.22, from: 0.4, to: 0.9, arc: Math.PI * 1.1 });
    guard(`forearm_${side}`, `hand_${side}`, { radius: 0.19, from: 0.18, to: 0.8, arc: Math.PI * 2 });
  }
}

/* -------------------------------------------------------- the net lights
   buildNetLights(scene, quality) -> { set(k) }: four poles along the outside
   of the nets, two lamp heads on each, aimed in over the lanes; for the
   evening sessions. k is how far they are on, 0 to 1. Spot lights do the
   lighting (no shadows: the low sun keeps those); each head has a glare. */
export function buildNetLights(scene, quality) {
  const group = new THREE.Group();
  group.name = "netLights";
  const poleMat = mat("#5d646c", 0.5, 0.6);
  const lensMat = new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: "#fff4dc", emissiveIntensity: 0, roughness: 0.3 });
  const glow = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,252,240,1)"); r.addColorStop(0.25, "rgba(255,240,210,0.45)"); r.addColorStop(1, "rgba(255,235,200,0)");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glareMat = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false });
  const H = 8.5, X = 1.5 * LANE + 1.1;
  const spots = [];
  for (const side of [-1, 1]) for (const z of [BACK_Z + 2.5, FRONT_Z - 1.5]) {
    const x = side * X;
    group.add(mesh(new THREE.CylinderGeometry(0.07, 0.1, H, 10).translate(0, H / 2, 0), poleMat, x, 0, z));
    group.add(mesh(new THREE.BoxGeometry(0.9, 0.06, 0.08), poleMat, x, H, z, Math.PI / 2));
    for (const dz of [-0.32, 0.32]) {
      /* a lamp head on the cross-arm, tipped in and down at the lanes */
      const head = new THREE.Group();
      head.add(mesh(new THREE.BoxGeometry(0.5, 0.36, 0.16), poleMat, 0, 0, 0));
      const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.3), lensMat);
      lens.position.z = 0.081;
      head.add(lens);
      head.position.set(x - side * 0.05, H + 0.22, z + dz);
      head.lookAt(-side * 2, 0, z + dz * 2);
      group.add(head);
      const glare = new THREE.Sprite(glareMat);
      glare.position.copy(head.position).add(new THREE.Vector3(-side * 0.12, -0.05, 0));
      glare.scale.setScalar(2.6);
      group.add(glare);
    }
    /* one spot per pole, aimed across at the middle lane */
    const spot = new THREE.SpotLight("#fff1d8", 0, 40, 0.62, 0.55, 1.2);
    spot.position.set(x, H + 0.2, z);
    spot.target.position.set(-side * 0.8, 0, z + (z < 5 ? 0.8 : -1));
    group.add(spot, spot.target);
    spots.push(spot);
  }
  scene.add(group);
  return {
    group,
    set(k) {
      lensMat.emissiveIntensity = 2.4 * k;
      glareMat.opacity = 0.85 * k;
      for (const s of spots) s.intensity = 14 * k;
    }
  };
}
