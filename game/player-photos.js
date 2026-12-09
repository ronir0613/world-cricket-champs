/* ==========================================================================
   Player photos: broadcast-style stills of the squad rig, for slideshows.

   renderPlayerPhoto({ role, kit, skin, clip, time, shot, size }) poses one
   player from game/rig.js on a clip at a time, frames it ("full" body,
   "portrait" head and shoulders, or a low 3/4 "action" crop), and renders it
   offscreen in front of a studio or blurred-stadium backdrop with a rim light.

   One offscreen WebGLRenderer and one player per role are shared by every
   photo; the player is re-dressed per kit. Finished photos are cached by
   player, pose, shot, size and backdrop, so asking again costs nothing.
   The first photo pays for loading the rig; after that a photo takes a few
   tens of milliseconds.

     const img = await renderPlayerPhoto({ pose: "milestone", kit: "IND", as: "dataURL" });
     const cv = await renderPlayerPhoto({ role: "bowler", kit: "AUS", clip: "appeal", time: 0.9, shot: "action" });

   A returned canvas is shared through the cache: draw it or copy it, but do
   not paint on it. Ask for as: "dataURL" to get a string for an <img>.
   ========================================================================== */
import * as THREE from "three";
import { loadRig, KITS as RIG_KITS } from "./rig.js?v=9";
import { rigKit } from "./squad-nets.js?v=15";
import { KITS as TEAM_KITS } from "./figure.js";

/* Pose presets for the slideshow moments; any field can still be overridden. */
export const PHOTO_POSES = {
  milestone: { role: "batter", clip: "raise_bat", time: 0.9, shot: "full" },       /* fifty / hundred */
  walk_off: { role: "batter", clip: "walk_off", time: 0.3, shot: "full" },        /* dismissed */
  celebrate: { role: "bowler", clip: "bowler_celebrate", time: 0.67, shot: "action" },
  fist_pump: { role: "bowler", clip: "bowler_celebrate", time: 1.37, shot: "action" },
  appeal: { role: "bowler", clip: "appeal", time: 0.9, shot: "action" },
  portrait: { role: "batter", clip: "portrait_idle", time: 0, shot: "portrait" }
};

const SHOTS = {
  /* fov: vertical degrees; az: degrees round from the player's front (+ = his left);
     el: camera height above the framed centre, as a slope; pad: extra room round the box */
  full: { size: [720, 960], fov: 26, az: 18, el: 0.08, pad: 1.12 },
  portrait: { size: [720, 720], fov: 22, az: 14, el: 0.04, pad: 1.0 },
  action: { size: [960, 720], fov: 30, az: 28, el: -0.12, pad: 1.06 }
};

const cache = new Map();
let stage = null;          /* renderer, scene, lights, camera, shadow; built on first use */
let queue = Promise.resolve();

/* ------------------------------------------------------------------ public */
export function renderPlayerPhoto(opts = {}) {
  const o = resolve(opts);
  const key = JSON.stringify([o.role, o.kitKey, o.skin, o.clip, o.time, o.shot, o.size, o.backdrop, o.as, o.quality, o.look || null, o.mouth]);
  if (!cache.has(key)) {
    const job = queue.then(() => shoot(o));
    queue = job.catch(() => {});
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

/* Load the rig and build the stage ahead of time, so the first real photo is quick too. */
export async function preloadPlayerPhotos(roles = ["batter", "bowler"]) {
  const rig = await loadRig();
  ensureStage();
  await Promise.all(roles.map((r) => playerFor(rig, r)));
}

export function clearPlayerPhotoCache() { cache.clear(); }

/* ------------------------------------------------------------------ options */
function resolve(opts) {
  const preset = PHOTO_POSES[opts.pose] || {};
  const o = { backdrop: "studio", as: "canvas", quality: 1, ...preset, ...stripUndefined(opts) };
  o.role ||= "batter";
  o.clip ||= o.role === "umpire" ? "umpire_idle" : "portrait_idle";
  o.time = Number(o.time) || 0;
  o.shot = SHOTS[o.shot] ? o.shot : "full";
  const sz = o.size ?? SHOTS[o.shot].size;
  o.size = typeof sz === "number" ? [sz, Math.round(sz * SHOTS[o.shot].size[1] / SHOTS[o.shot].size[0])]
    : Array.isArray(sz) ? sz.slice(0, 2) : [sz.width, sz.height];
  o.skin ||= "#b98563";
  const team = typeof o.kit === "string" ? TEAM_KITS[o.kit] : o.kit;
  o.teamKit = team || TEAM_KITS.IND;
  /* rig: a ready-made rig kit (clothes from squad-nets rigKit, a story outfit) wins over kit */
  o.rigKit = o.rig || (o.role === "umpire" && !o.kit ? { ...RIG_KITS.umpire, skin: o.skin } : rigKit(o.teamKit, o.skin));
  o.kitKey = typeof o.kit === "string" && !o.rig ? o.kit : JSON.stringify(o.rigKit);
  o.mouth = Math.max(0, Math.min(1, Number(o.mouth) || 0));
  return o;
}

function stripUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

/* ------------------------------------------------------------------ stage */
function ensureStage() {
  if (stage) return stage;
  const renderer = new THREE.WebGLRenderer({ canvas: document.createElement("canvas"), antialias: true, alpha: true,
    preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2418, 0.55);
  const key = new THREE.DirectionalLight(0xfff1df, 2.4);
  const rim = new THREE.DirectionalLight(0xdfeaff, 3.2);
  const rim2 = new THREE.DirectionalLight(0xffe2c0, 1.6);
  const fill = new THREE.DirectionalLight(0xbcd0ff, 0.45);
  for (const l of [key, rim, rim2, fill]) scene.add(l, l.target);
  scene.add(hemi);

  /* soft contact shadow under the feet (full shots) */
  const sc = document.createElement("canvas");
  sc.width = sc.height = 128;
  const g = sc.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(0,0,0,0.55)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.9),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, toneMapped: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  scene.add(shadow);

  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 50);
  stage = { renderer, scene, camera, lights: { key, rim, rim2, fill }, shadow, players: new Map(), backdrops: new Map() };
  return stage;
}

async function playerFor(rig, role) {
  const s = ensureStage();
  if (!s.players.has(role)) {
    s.players.set(role, rig.createPlayer(role, { lod: 0 }).then((p) => {
      p.ball.visible = false;
      p.root.visible = false;
      p._baseLook = p.look;
      s.scene.add(p.root);
      return p;
    }));
  }
  return s.players.get(role);
}

/* ------------------------------------------------------------------ shoot */
async function shoot(o) {
  const rig = await loadRig();
  const s = ensureStage();
  if (!rig.clips[o.clip]) throw new Error("player-photos: unknown clip " + o.clip);
  const player = await playerFor(rig, o.role);

  /* pose */
  for (const p of await Promise.all([...s.players.values()])) p.root.visible = p === player;
  player.setKit(o.rigKit);
  /* look: a face, hair and beard of its own (Story Mode's cast), else the role's own */
  player.setLook({ ...player._baseLook, ...(o.look || {}) });
  const info = rig.manifest.clips[o.clip];
  const action = player.play(o.clip, { fade: 0, loop: false });
  /* the jaw eases towards setMouth over time: settle it, then pose the clip */
  player.setMouth(o.mouth);
  player.mixer.update(0.5);
  action.time = info.loop ? o.time % info.duration : Math.min(o.time, info.duration - 1e-3);
  player.mixer.update(0);
  if (player.bat) player.bat.visible = info.group === "batting";
  player.root.updateMatrixWorld(true);

  /* where the player is and which way he faces */
  const B = player.bones;
  const P = (n) => B[n].getWorldPosition(new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0);
  const left = P("upper_arm_L").sub(P("upper_arm_R")).add(P("thigh_L").sub(P("thigh_R")));
  const fwd = left.clone().cross(up).setY(0).normalize();
  const head = P("head"), hips = P("hips");
  const box = new THREE.Box3();
  const headTop = head.clone().addScaledVector(up, o.shot === "portrait" ? 0.32 : 0.26);
  if (o.shot === "portrait") {
    box.expandByPoint(headTop);
    box.expandByPoint(head.clone().addScaledVector(up, -0.42));
    box.expandByPoint(P("upper_arm_L"));
    box.expandByPoint(P("upper_arm_R"));
    box.expandByScalar(0.06);
  } else {
    box.expandByPoint(headTop);
    for (const n of ["hand_L", "hand_R", "upper_arm_L", "upper_arm_R"]) box.expandByPoint(P(n));
    if (o.shot === "full") for (const n of ["toe_L", "toe_R", "foot_L", "foot_R"]) box.expandByPoint(P(n));
    else box.expandByPoint(hips.clone().addScaledVector(up, -0.32));
    if (player.bat?.visible) box.union(new THREE.Box3().setFromObject(player.bat));
    box.expandByScalar(0.1);
    if (o.shot === "full") box.min.y = Math.min(box.min.y, 0);
  }

  /* camera */
  const shot = SHOTS[o.shot];
  const [w, h] = o.size;
  const cam = s.camera;
  cam.fov = shot.fov;
  cam.aspect = w / h;
  const dir = fwd.clone().applyAxisAngle(up, THREE.MathUtils.degToRad(shot.az));
  const centre = box.getCenter(new THREE.Vector3());
  const ext = box.getSize(new THREE.Vector3());
  const t = Math.tan(THREE.MathUtils.degToRad(shot.fov / 2));
  const side = new THREE.Vector3().crossVectors(up, dir).normalize();
  const halfW = Math.abs(ext.x * side.x) / 2 + Math.abs(ext.z * side.z) / 2;
  const depth = Math.abs(ext.x * dir.x) / 2 + Math.abs(ext.z * dir.z) / 2;
  const dist = depth + Math.max(ext.y / 2 / t, halfW / (t * cam.aspect)) * shot.pad;
  cam.position.copy(centre).addScaledVector(dir, dist).addScaledVector(up, dist * shot.el);
  cam.lookAt(centre);
  cam.updateProjectionMatrix();

  /* lights follow the camera: key front-left high, rims from behind on both sides */
  const L = s.lights;
  const place = (light, a, y, d = 6) => {
    light.position.copy(centre).addScaledVector(dir.clone().applyAxisAngle(up, THREE.MathUtils.degToRad(a)), d).addScaledVector(up, y);
    light.target.position.copy(centre);
  };
  place(L.key, 40, 3.5);
  place(L.fill, -60, 1.0);
  place(L.rim, 150, 2.5);
  place(L.rim2, -145, 2.0);
  s.shadow.visible = o.shot === "full";
  s.shadow.position.set(hips.x, 0.002, hips.z);
  s.shadow.rotation.z = Math.atan2(fwd.x, fwd.z);

  /* render */
  const q = Math.max(0.5, Math.min(2, o.quality));
  s.renderer.setPixelRatio(q);
  s.renderer.setSize(w, h, false);
  s.renderer.render(s.scene, cam);

  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  /* backdrop "none": the player alone on transparency (a portrait for a story scene) */
  const clear = o.backdrop === "none";
  if (!clear) ctx.drawImage(backdrop(o.backdrop, w, h, o.teamKit), 0, 0);
  ctx.drawImage(s.renderer.domElement, 0, 0, w, h);
  if (!clear) grade(ctx, w, h);
  player.setMouth(0);
  return o.as === "dataURL" ? out.toDataURL(clear ? "image/png" : "image/jpeg", 0.9) : out;
}

/* ------------------------------------------------------------------ backdrops */
function backdrop(kind, w, h, kit) {
  const key = [kind, w, h, kit.shirt, kit.trim].join("|");
  const s = ensureStage();
  if (s.backdrops.has(key)) return s.backdrops.get(key);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (kind === "stadium") stadium(g, w, h, kit);
  else studio(g, w, h, kit);
  s.backdrops.set(key, c);
  return c;
}

function mix(hex, toward, k) {
  const a = new THREE.Color(hex), b = new THREE.Color(toward);
  return "#" + a.lerp(b, k).getHexString();
}

/* team-tinted studio sweep: a soft pool of light behind the player, falling to near black */
function studio(g, w, h, kit) {
  g.fillStyle = mix(kit.shirt, "#05070c", 0.86);
  g.fillRect(0, 0, w, h);
  const r = Math.max(w, h);
  const pool = g.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, r * 0.75);
  pool.addColorStop(0, mix(kit.shirt, "#c9d0da", 0.45));
  pool.addColorStop(0.35, mix(kit.shirt, "#0a0d14", 0.62));
  pool.addColorStop(1, "rgba(5,7,12,0)");
  g.fillStyle = pool;
  g.fillRect(0, 0, w, h);
  /* a faint trim-coloured band low on the sweep */
  const band = g.createLinearGradient(0, h * 0.78, 0, h);
  band.addColorStop(0, "rgba(0,0,0,0)");
  band.addColorStop(1, mix(kit.trim || kit.shirt, "#000000", 0.55));
  g.globalAlpha = 0.35;
  g.fillStyle = band;
  g.fillRect(0, h * 0.78, w, h * 0.22);
  g.globalAlpha = 1;
}

/* a night stadium, out of focus: floodlit sky, stands full of crowd, boards and outfield */
function stadium(g, w, h, kit) {
  const sharp = document.createElement("canvas");
  sharp.width = w;
  sharp.height = h;
  const s = sharp.getContext("2d");
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sky = s.createLinearGradient(0, 0, 0, h * 0.4);
  sky.addColorStop(0, "#070b18");
  sky.addColorStop(1, "#1a2440");
  s.fillStyle = sky;
  s.fillRect(0, 0, w, h);
  /* stands */
  const top = h * 0.26, bottom = h * 0.62;
  s.fillStyle = "#1b1f2a";
  s.fillRect(0, top, w, bottom - top);
  const dot = Math.max(2, Math.round(w / 220));
  const crowd = ["#c9cfd8", "#8a93a3", "#d9b98c", "#5a6274", kit.shirt, kit.shirt, kit.trim || "#f2c230", "#e8e2d4", "#a04040"];
  for (let y = top + dot; y < bottom - dot; y += dot * 1.6) {
    for (let x = 0; x < w; x += dot * 1.5) {
      if (rnd() < 0.18) continue;
      s.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
      s.globalAlpha = 0.55 + rnd() * 0.45;
      s.fillRect(x + rnd() * dot, y, dot, dot);
    }
  }
  s.globalAlpha = 1;
  for (let i = 1; i < 4; i++) {                       /* tier edges */
    s.fillStyle = "rgba(10,12,18,0.8)";
    s.fillRect(0, top + (bottom - top) * i / 4, w, Math.max(2, h * 0.006));
  }
  /* boundary boards */
  s.fillStyle = mix(kit.shirt, "#101010", 0.3);
  s.fillRect(0, bottom, w, h * 0.045);
  s.fillStyle = "rgba(255,255,255,0.75)";
  for (let x = w * 0.04; x < w; x += w * 0.22) s.fillRect(x, bottom + h * 0.015, w * 0.1, h * 0.015);
  /* outfield with mowing stripes */
  const gy = bottom + h * 0.045;
  const grass = s.createLinearGradient(0, gy, 0, h);
  grass.addColorStop(0, "#2f6b35");
  grass.addColorStop(1, "#1d4a24");
  s.fillStyle = grass;
  s.fillRect(0, gy, w, h - gy);
  s.fillStyle = "rgba(255,255,255,0.05)";
  for (let i = 0; i < 8; i += 2) s.fillRect(0, gy + (h - gy) * i / 8, w, (h - gy) / 8);
  /* floodlights */
  for (const [fx, fy] of [[0.12, 0.1], [0.88, 0.08], [0.5, 0.04]]) {
    const L = s.createRadialGradient(w * fx, h * fy, 0, w * fx, h * fy, w * 0.35);
    L.addColorStop(0, "rgba(255,250,235,0.95)");
    L.addColorStop(0.08, "rgba(255,245,220,0.55)");
    L.addColorStop(1, "rgba(255,240,210,0)");
    s.fillStyle = L;
    s.fillRect(0, 0, w, h);
  }
  g.filter = `blur(${Math.max(4, Math.round(w / 90))}px)`;
  g.drawImage(sharp, 0, 0);
  g.filter = "none";
  g.fillStyle = "rgba(4,6,12,0.25)";                /* push it back behind the player */
  g.fillRect(0, 0, w, h);
}

/* vignette, so the eye sits on the player */
function grade(g, w, h) {
  const v = g.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.35, w / 2, h * 0.45, Math.max(w, h) * 0.8);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.5)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
}
