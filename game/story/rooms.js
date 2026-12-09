/* ==========================================================================
   Story Mode interiors: simple low-poly rooms in the game's own style,
   rendered as stills for the visual-novel backdrops.
     const url = await roomStill("kitchen", { hour: 18.5 });
   Rooms: kitchen (the Marlows', Accrington), bakery (Kettleby's, Blackburn
   Road), studio (The Long Handle podcast), office (Sandhu Sports
   Management), dressing (Lancashire's home dressing room).
   Every brand shown comes from brands.js.
   ========================================================================== */
import * as THREE from "three";
import { BRANDS } from "./brands.js?v=1";

const W = 1280, H = 720;
const ROOM = { w: 9, d: 6.5, h: 2.9 };        /* back wall at z = -ROOM.d / 2 */
const BACK = -ROOM.d / 2;

const cache = new Map();
let renderer = null, queue = Promise.resolve();

export function roomStill(room, { hour = 15 } = {}) {
  const key = room + "|" + hour;
  if (!cache.has(key)) {
    const job = queue.then(() => shoot(room, hour));
    queue = job.catch(() => {});
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

async function shoot(room, hour) {
  const build = ROOMS[room];
  if (!build) throw new Error("rooms: unknown room " + room);
  try { await document.fonts.load('800 64px "Barlow Condensed"'); } catch (_) { /* a fallback face is fine */ }
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  const scene = new THREE.Scene();
  const kit = makeKit(scene);
  const cam = build(kit, hour) || {};
  const camera = new THREE.PerspectiveCamera(cam.fov || 50, W / H, 0.05, 60);
  camera.position.set(...(cam.from || [0, 1.55, 3.0]));
  camera.lookAt(new THREE.Vector3(...(cam.to || [0, 1.35, BACK])));
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/jpeg", 0.86);
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); }
  });
  return url;
}

/* ---------------------------------------------------------------- the kit */
function makeKit(scene) {
  const mats = new Map();
  const mat = (color, o = {}) => {
    const k = color + JSON.stringify(o);
    if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, flatShading: true, ...o }));
    return mats.get(k);
  };
  const add = (mesh, shadows = true) => { mesh.castShadow = shadows; mesh.receiveShadow = true; scene.add(mesh); return mesh; };
  /* a box by its centre-bottom: x, y (floor), z, and size */
  const box = (x, y, z, w, h, d, color, o) => {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === "string" ? mat(color, o) : color));
    m.position.set(x, y + h / 2, z);
    return m;
  };
  const cyl = (x, y, z, r, h, color, seg = 12, o) => {
    const m = add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(color, o)));
    m.position.set(x, y + h / 2, z);
    return m;
  };
  const ball = (x, y, z, r, color, sx = 1, sy = 1, sz = 1) => {
    const m = add(new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat(color)));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    return m;
  };
  /* a flat sign on a wall: text drawn on a canvas */
  const sign = (x, y, z, w, h, { text, bg = "#0f1c33", fg = "#ffffff", font = 800, size = 0.62, glow = false, sub = "", rotY = 0 }) => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = Math.round(1024 * h / w);
    const g = c.getContext("2d");
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let px = c.height * size * (sub ? 0.8 : 1);
    g.font = `${font} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    while (g.measureText(text).width > c.width * 0.9 && px > 10) { px -= 4; g.font = `${font} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`; }
    g.fillText(text, c.width / 2, sub ? c.height * 0.42 : c.height / 2);
    if (sub) {
      g.font = `600 ${c.height * 0.16}px "Barlow Condensed", sans-serif`;
      g.globalAlpha = 0.8;
      g.fillText(sub, c.width / 2, c.height * 0.78);
      g.globalAlpha = 1;
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow
      ? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
      : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    scene.add(m);
    return m;
  };
  /* walls, floor and ceiling; textures from small canvases */
  const shell = ({ wall = "#d8cfbd", floor = "#8a6a48", ceiling = "#ecebe6", floorTex = null, wallTex = null, sideWall = wall }) => {
    const floorMat = floorTex ? new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }) : mat(floor);
    const f = add(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d + 4), floorMat), false);
    f.rotation.x = -Math.PI / 2;
    f.position.z = 1.5;
    /* unlit: a lamp just under it would burn it white */
    const c = add(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d + 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(ceiling).multiplyScalar(0.42) })), false);
    c.rotation.x = Math.PI / 2;
    c.position.set(0, ROOM.h, 1.5);
    const backMat = wallTex ? new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 }) : mat(wall);
    const b = add(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.h), backMat), false);
    b.position.set(0, ROOM.h / 2, BACK);
    for (const s of [-1, 1]) {
      const side = add(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.d + 4, ROOM.h), mat(sideWall)), false);
      side.rotation.y = -s * Math.PI / 2;
      side.position.set(s * ROOM.w / 2, ROOM.h / 2, 1.5);
    }
    /* skirting */
    box(0, 0, BACK + 0.02, ROOM.w, 0.12, 0.04, "#efeae0");
  };
  /* a window in the back or side wall: the sky at this hour, and its light */
  const windowAt = (x, y, z, w, h, hour, { rotY = 0, frame = "#f2f0ea", light = true } = {}) => {
    const sky = skyAt(hour);
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const g = c.getContext("2d");
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(0.75, sky.low);
    grad.addColorStop(0.75, sky.ground);
    grad.addColorStop(1, sky.ground);
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    /* a terrace of rooftops across the street */
    g.fillStyle = sky.roofs;
    for (let i = 0, rx = -10; i < 8; i++, rx += 40) { g.fillRect(rx, 150 + (i % 3) * 6, 38, 60); g.fillRect(rx + 26, 132 + (i % 3) * 6, 6, 20); }
    if (sky.lit) { g.fillStyle = "#ffd58a"; for (let i = 0; i < 9; i++) g.fillRect(8 + i * 28, 170 + (i % 2) * 14, 7, 8); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const group = new THREE.Group();
    group.add(pane);
    const fm = mat(frame);
    for (const [fx, fy, fw, fh] of [[0, h / 2, w + 0.1, 0.06], [0, -h / 2, w + 0.12, 0.08], [-w / 2, 0, 0.06, h], [w / 2, 0, 0.06, h], [0, 0, 0.04, h]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.06), fm);
      bar.position.set(fx, fy, 0.02);
      group.add(bar);
    }
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    scene.add(group);
    if (light && sky.sun > 0) {
      const sun = new THREE.DirectionalLight(sky.light, sky.sun);
      const dir = new THREE.Vector3(0, 0.25, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      sun.position.set(x, y + 1.5, z).addScaledVector(dir, -4);
      sun.target.position.set(x, 0, z).addScaledVector(dir, 3);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.camera.left = -5; sun.shadow.camera.right = 5; sun.shadow.camera.top = 5; sun.shadow.camera.bottom = -5;
      scene.add(sun, sun.target);
    }
  };
  /* the room's own light: a warm ceiling lamp, a soft fill */
  const lights = ({ lamp = "#ffe2b8", power = 18, fill = 0.5, front = 0.9, at = [0, ROOM.h - 0.45, -0.6], ambient = "#c9d4e6" } = {}) => {
    scene.add(new THREE.HemisphereLight(ambient, "#3a2e24", fill));
    /* soft light from the camera's side, so faces towards us aren't black */
    const soft = new THREE.DirectionalLight(lamp, front);
    soft.position.set(0.8, 2.2, 5);
    soft.target.position.set(0, 0.8, BACK);
    scene.add(soft, soft.target);
    const p = new THREE.PointLight(lamp, power, 14, 1.6);
    p.position.set(...at);
    p.castShadow = true;
    p.shadow.mapSize.set(1024, 1024);
    p.shadow.bias = -0.002;
    scene.add(p);
    return p;
  };
  const tex = (draw, w = 256, h = 256, repeat = [1, 1]) => {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    return t;
  };
  return { scene, mat, box, cyl, ball, sign, shell, windowAt, lights, tex };
}

function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h < 4.8 || h > 21.2) return { top: "#070c1c", low: "#1a2440", ground: "#14161c", roofs: "#0b0d12", light: "#8090c0", sun: 0, lit: true };
  if (h < 7) return { top: "#2a3a66", low: "#e09a6a", ground: "#2a2824", roofs: "#1a1a22", light: "#ffc89a", sun: 0.6, lit: true };
  if (h < 17) return { top: "#7fa8d8", low: "#d6e4f0", ground: "#6b6b66", roofs: "#4a3c36", light: "#fff4e0", sun: 2.2, lit: false };
  if (h < 19.6) return { top: "#5a78b0", low: "#f2b27a", ground: "#4a4440", roofs: "#2e2624", light: "#ffc08a", sun: 1.4, lit: true };
  return { top: "#16204a", low: "#6a4a6a", ground: "#22202a", roofs: "#14121a", light: "#a08ab0", sun: 0.3, lit: true };
}

/* ---------------------------------------------------------------- rooms */
const ROOMS = {
  /* the Marlows' kitchen: fitted units, the window over the sink, the table, Mum's cap */
  kitchen(k, hour) {
    const lino = k.tex((g, w, h) => {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? "#c9b48e" : "#e8dcc0"; g.fillRect(x * w / 8, y * h / 8, w / 8, h / 8); }
    }, 256, 256, [5, 5]);
    const paper = k.tex((g, w, h) => {
      g.fillStyle = "#e3d3a8"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#d4be8a"; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 10, h);
    }, 256, 256, [6, 2]);
    k.shell({ wall: "#e3d3a8", sideWall: "#dccb9c", floorTex: lino, wallTex: paper });
    k.lights({ lamp: "#ffdcae", power: 16 });
    const unit = "#5d7f66", top = "#ece6d8";
    /* base units and worktop along the back */
    k.box(-0.6, 0, BACK + 0.32, 7.2, 0.88, 0.62, unit);
    k.box(-0.6, 0.88, BACK + 0.32, 7.3, 0.05, 0.66, top);
    for (let x = -3.9; x < 2.8; x += 0.6) k.box(x + 0.3, 0.1, BACK + 0.64, 0.02, 0.7, 0.01, "#4a6652");
    /* wall cupboards, with the window between them */
    k.box(-3.0, 1.55, BACK + 0.18, 2.2, 0.72, 0.34, unit);
    k.box(1.9, 1.55, BACK + 0.18, 1.6, 0.72, 0.34, unit);
    k.windowAt(-0.45, 1.6, BACK + 0.01, 1.9, 1.05, hour);
    /* sink and tap under the window */
    k.box(-0.45, 0.9, BACK + 0.32, 0.8, 0.03, 0.46, "#b8bcc2", { metalness: 0.6, roughness: 0.3 });
    k.cyl(-0.45, 0.93, BACK + 0.12, 0.02, 0.28, "#c8ccd2", 8, { metalness: 0.7, roughness: 0.3 });
    /* the fridge, the cooker, a kettle, the clock */
    k.box(3.55, 0, BACK + 0.36, 0.8, 1.85, 0.7, "#eeeeea");
    k.box(1.4, 0.93, BACK + 0.32, 0.6, 0.02, 0.55, "#2a2a2e");
    k.cyl(-1.9, 0.93, BACK + 0.35, 0.1, 0.22, "#c43c3c", 10);
    k.cyl(2.2, 2.38, BACK + 0.02, 0.17, 0.03, "#f6f2e8", 20).rotation.x = Math.PI / 2;
    /* the table, two chairs, and the cap on it */
    k.box(0.2, 0, 0.2, 1.6, 0.74, 0.9, "#9a7048");
    for (const [x, z] of [[-0.95, 0.2], [1.35, 0.2]]) {
      k.box(x, 0, z, 0.44, 0.45, 0.44, "#8a6040");
      k.box(x + (x < 0 ? -0.2 : 0.2), 0.45, z, 0.04, 0.5, 0.44, "#8a6040");
    }
    k.ball(0.35, 0.79, 0.15, 0.1, "#1b2a55", 1, 0.55, 1);         /* the England cap */
    k.box(0.35, 0.74, 0.29, 0.14, 0.012, 0.1, "#1b2a55");           /* its peak */
    k.cyl(-0.25, 0.74, 0.3, 0.045, 0.1, "#f4f0e6", 10);             /* a brew */
    /* a calendar from the bus company, by the fridge */
    k.sign(0.8, 1.85, BACK + 0.012, 0.44, 0.56, { text: BRANDS.buses.toUpperCase(), bg: "#f6f2e8", fg: "#8a1c28", size: 0.2, sub: "TIMETABLE" });
    return { from: [0.2, 1.5, 3.0], to: [-0.1, 1.25, BACK], fov: 52 };
  },

  /* Kettleby's Bakery before opening: the counter, the glass cabinet, shelves of loaves, the sign */
  bakery(k, hour) {
    const tiles = k.tex((g, w, h) => {
      g.fillStyle = "#f2efe8"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#d8d2c6"; g.lineWidth = 3;
      for (let y = 0; y <= h; y += 32) for (let x = (y / 32) % 2 ? 0 : -32; x <= w; x += 64) g.strokeRect(x, y, 64, 32);
    }, 256, 256, [8, 2.6]);
    const floor = k.tex((g, w, h) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? "#3c3a38" : "#d8d2c4"; g.fillRect(x * w / 4, y * h / 4, w / 4, h / 4); }
    }, 256, 256, [6, 6]);
    k.shell({ wall: "#f2efe8", sideWall: "#e8e2d4", floorTex: floor, wallTex: tiles });
    k.lights({ lamp: "#fff0d6", power: 22, fill: 0.55 });
    /* the sign across the back wall */
    k.sign(0, 2.35, BACK + 0.015, 3.6, 0.6, { text: BRANDS.bakery.toUpperCase(), bg: "#7a1f2b", fg: "#f6e7c8", size: 0.62, sub: "BLACKBURN ROAD · SINCE 1952" });
    /* shelves of loaves behind the counter */
    for (const y of [1.0, 1.45, 1.9]) {
      k.box(0, y, BACK + 0.2, 4.6, 0.04, 0.36, "#8a6038");
      for (let x = -2.1; x <= 2.1; x += 0.36) k.ball(x + (y * 7 % 0.1), y + 0.11, BACK + 0.2, 0.12, ["#b8743a", "#c98a4a", "#a8622e"][Math.round((x + 3) * 3) % 3], 1.35, 0.8, 0.9);
    }
    /* the counter and the glass cabinet */
    k.box(0, 0, -0.9, 5.2, 0.95, 0.7, "#7a1f2b");
    k.box(0, 0.95, -0.9, 5.3, 0.05, 0.76, "#e8e2d4");
    const glass = new THREE.MeshStandardMaterial({ color: "#cfe6ee", transparent: true, opacity: 0.25, roughness: 0.05 });
    k.box(-1.2, 1.0, -0.9, 2.2, 0.5, 0.66, glass);
    for (let x = -2.1; x <= -0.4; x += 0.28) k.ball(x, 1.08, -0.9, 0.08, "#d8a25a", 1.2, 0.6, 1);   /* barms */
    /* the till, a sports-drink fridge in the corner */
    k.box(1.6, 1.0, -0.95, 0.5, 0.28, 0.4, "#2a2e36");
    k.box(-3.7, 0, BACK + 0.4, 0.9, 1.9, 0.7, "#e8f0f4");
    k.sign(-3.7, 1.6, BACK + 0.76, 0.8, 0.4, { text: BRANDS.drink.toUpperCase(), bg: "#f28c28", fg: "#ffffff", size: 0.5 });
    k.windowAt(3.7, 1.5, BACK + 0.01, 1.1, 1.3, hour);
    return { from: [0.4, 1.55, 3.2], to: [0, 1.4, BACK], fov: 52 };
  },

  /* the podcast studio: acoustic panels, the desk, two mics, the lit sign */
  studio(k) {
    k.shell({ wall: "#22262e", sideWall: "#1c2028", floor: "#2c2a2a", ceiling: "#1a1c22" });
    k.lights({ lamp: "#ffd9b0", power: 16, fill: 0.6, front: 1.2, ambient: "#8090b0" });
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) {
      if (r === 1 && c >= 3 && c <= 5) continue;
      k.box(-3.6 + c * 0.9, 0.5 + r * 0.75, BACK + 0.04, 0.84, 0.69, 0.08, (r + c) % 2 ? "#3a3f4a" : "#2e333c");
    }
    k.sign(0, 1.62, BACK + 0.09, 2.6, 0.62, { text: BRANDS.podcast.toUpperCase(), bg: "#101420", fg: "#7fe0b0", glow: true, size: 0.6, sub: "THE CRICKET PODCAST" });
    const onAir = k.sign(2.6, 2.55, BACK + 0.09, 0.7, 0.24, { text: "ON AIR", bg: "#c8102e", fg: "#ffffff", glow: true, size: 0.7 });
    void onAir;
    /* the desk, two mics on arms, a laptop */
    k.box(0, 0, -0.4, 3.2, 0.74, 1.0, "#3a2c22");
    for (const x of [-0.8, 0.8]) {
      k.cyl(x, 0.74, -0.55, 0.012, 0.36, "#1a1a1e", 6);
      k.ball(x, 1.15, -0.45, 0.06, "#2a2a30", 0.8, 1.4, 0.8);
    }
    k.box(0, 0.74, -0.65, 0.5, 0.02, 0.34, "#c0c4cc", { metalness: 0.5 });
    const screen = k.box(0, 0.75, -0.82, 0.5, 0.32, 0.02, "#1a2440");
    screen.rotation.x = -0.25;
    /* warm practical lights */
    const strip = new THREE.PointLight("#7fe0b0", 3, 5, 2);
    strip.position.set(0, 1.6, BACK + 0.8);
    k.scene.add(strip);
    return { from: [0.1, 1.5, 2.8], to: [0, 1.3, BACK], fov: 52 };
  },

  /* Priya's agency: glass, the city out of the window, the framed bat, the brand on the wall */
  office(k, hour) {
    k.shell({ wall: "#e6e8ec", sideWall: "#dcdfe5", floor: "#6a5a4c", ceiling: "#f2f3f5" });
    k.lights({ lamp: "#fff4e6", power: 16, fill: 0.6 });
    k.windowAt(-2.4, 1.45, BACK + 0.01, 3.4, 1.9, hour);
    k.sign(2.0, 2.05, BACK + 0.015, 2.6, 0.5, { text: BRANDS.agency.toUpperCase(), bg: "#1a2130", fg: "#c9ced8", size: 0.5 });
    /* the framed bat: their first big deal */
    k.box(2.0, 0.85, BACK + 0.04, 0.7, 0.95, 0.04, "#1a2130");
    k.box(2.0, 0.95, BACK + 0.07, 0.16, 0.7, 0.02, "#e8d6a8");
    k.box(2.0, 1.65, BACK + 0.07, 0.04, 0.16, 0.02, "#2a2a2e");
    k.sign(2.0, 0.92, BACK + 0.08, 0.15, 0.12, { text: "MW", bg: "#e8d6a8", fg: "#1a2130", size: 0.7 });
    /* the desk, laptop, a plant, two chairs */
    k.box(0.2, 0, -0.7, 2.4, 0.74, 1.0, "#f4f4f2");
    k.box(0.2, 0.74, -0.8, 0.5, 0.02, 0.34, "#c0c4cc", { metalness: 0.5 });
    const lid = k.box(0.2, 0.75, -0.98, 0.5, 0.32, 0.02, "#30343c");
    lid.rotation.x = -0.25;
    k.cyl(-1.3, 0, -0.6, 0.22, 0.4, "#d8d2c6", 12);
    k.ball(-1.3, 0.75, -0.6, 0.34, "#3e7a46", 1, 1.3, 1);
    for (const x of [-0.9, 1.3]) { k.box(x, 0, 0.3, 0.5, 0.46, 0.5, "#4a5a78"); k.box(x, 0.46, 0.53, 0.5, 0.38, 0.06, "#4a5a78"); }
    return { from: [0.2, 1.52, 3.0], to: [0, 1.3, BACK], fov: 52 };
  },

  /* Lancashire's home dressing room: wooden pegs and lockers, shirts, the benches, the honours board */
  dressing(k) {
    k.shell({ wall: "#e8e4da", sideWall: "#ded8cc", floor: "#5a4636", ceiling: "#f0eee8" });
    k.lights({ lamp: "#fff0d8", power: 20, fill: 0.55 });
    /* the honours board */
    const board = k.sign(0, 2.15, BACK + 0.02, 2.4, 0.95, { text: "LANCASHIRE", bg: "#4a2c18", fg: "#e8c878", size: 0.36, sub: "HUNDREDS ON THIS GROUND" });
    void board;
    /* lockers with shirts on pegs, a bench in front */
    for (let i = 0; i < 9; i++) {
      const x = -3.8 + i * 0.95;
      if (Math.abs(x) < 1.3) continue;
      k.box(x, 0, BACK + 0.3, 0.9, 1.9, 0.55, "#6a4428");
      k.box(x, 1.05, BACK + 0.6, 0.5, 0.6, 0.06, i % 2 ? "#1b2a55" : "#c8102e");     /* a shirt */
      k.box(x, 1.55, BACK + 0.62, 0.3, 0.06, 0.08, "#d8d2c4");
    }
    /* the middle: the coffee table of drinks, the drinks fridge */
    k.box(0, 0, BACK + 0.4, 1.1, 1.6, 0.7, "#e8f0f4");
    k.sign(0, 1.25, BACK + 0.76, 0.95, 0.42, { text: BRANDS.drink.toUpperCase(), bg: "#f28c28", fg: "#ffffff", size: 0.5 });
    for (let x = -0.4; x <= 0.4; x += 0.2) for (const y of [0.25, 0.65]) k.cyl(x, y, BACK + 0.55, 0.035, 0.2, x > 0 ? "#2a6ad8" : "#f28c28", 8);
    k.box(-1.4, 0, -0.6, 3.2, 0.42, 0.4, "#8a6040");
    k.box(1.8, 0, -0.4, 2.2, 0.42, 0.4, "#8a6040");
    /* kit bags and a crate of drinks on the floor */
    k.box(-2.4, 0, 0.3, 0.9, 0.36, 0.4, "#1b2a55");
    k.box(1.2, 0, 0.6, 0.5, 0.3, 0.36, "#f28c28");
    k.cyl(2.6, 0.42, -0.4, 0.05, 0.9, "#e8d6a8", 6).rotation.z = 0.25;  /* a bat against the bench */
    return { from: [0.1, 1.55, 3.1], to: [0, 1.3, BACK], fov: 52 };
  }
};
