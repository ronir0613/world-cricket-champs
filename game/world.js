/* ==========================================================================
   The ground: outfield, pitch, stumps, rope, stands, sight screens, lights
   and the stadium. Everything is built in code, so there are no model files
   to load.
   ========================================================================== */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { ASSET_V, reflectSky, loader as gltfLoader } from "./rig.js";
import { PITCH } from "./ball.js";
import { GROUNDS, buildGround } from "./grounds.js";
import { createCrowd, crowdPlan } from "./crowd.js";

function canvasTexture(width, height, draw, repeat) {
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(repeat[0], repeat[1]); }
  return texture;
}

function noise(ctx, w, h, amount, alpha) {
  for (let i = 0; i < amount; i++) {
    const shade = Math.random() < 0.5 ? 0 : 255;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${Math.random() * alpha})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

/* The whole ground as one picture over the outfield disc (radius R, centred on
   the origin; the strip runs along z from -1.5 to 21.62). No mowing stripes:
   an even, well-kept outfield whose green drifts a little from place to
   place, as real turf does, with fine grain on top. The square is the one
   cut finer and paler, with the faint brown lines of strips used earlier in
   the season beside today's pitch; the run-ups are worn; the fielding
   circle is a dashed white line 30 yards from each set of stumps. */
function groundTexture(R) {
  const S = 2048;
  let seed = 4242;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return canvasTexture(S, S, (ctx, w, h) => {
    const ppm = w / (2 * R);
    const px = (x) => (x + R) * ppm, py = (z) => (z + R) * ppm;
    ctx.fillStyle = "#47923e"; ctx.fillRect(0, 0, w, h);
    /* soft patches, broad then smaller: lusher and drier turf */
    const blot = (x, y, r, rgba) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba); g.addColorStop(1, rgba.replace(/[\d.]+\)$/, "0)"));
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (const [n, r0, r1, a] of [[110, 10, 28, 0.09], [480, 3, 9, 0.07], [1800, 0.6, 2.2, 0.05]]) {
      for (let i = 0; i < n; i++) {
        const lush = rnd() < 0.5;
        blot(rnd() * w, rnd() * h, (r0 + rnd() * (r1 - r0)) * ppm, lush ? `rgba(38,110,40,${a})` : `rgba(150,170,80,${a})`);
      }
    }
    /* a touch greener out by the rope, where fewer feet go */
    const edge = ctx.createRadialGradient(w / 2, h / 2, R * 0.55 * ppm, w / 2, h / 2, R * ppm);
    edge.addColorStop(0, "rgba(30,100,35,0)"); edge.addColorStop(1, "rgba(30,100,35,0.10)");
    ctx.fillStyle = edge; ctx.fillRect(0, 0, w, h);
    /* the square: cut close, paler and a little dry */
    const sq = { x0: -11, x1: 11, z0: -7, z1: 27 };
    ctx.save();
    ctx.filter = `blur(${(0.9 * ppm).toFixed(1)}px)`;                 /* soft edges, no ruled line */
    ctx.fillStyle = "rgba(150,185,90,0.2)";
    ctx.fillRect(px(sq.x0), py(sq.z0), (sq.x1 - sq.x0) * ppm, (sq.z1 - sq.z0) * ppm);
    ctx.filter = "none";
    /* old strips: faint worn lines where earlier pitches were */
    for (const x of [-9.15, -6.1, -3.05, 3.05, 6.1, 9.15]) {
      if (rnd() < 0.3) continue;
      const g = ctx.createLinearGradient(px(x - 1.5), 0, px(x + 1.5), 0);
      const k = (0.07 + rnd() * 0.1).toFixed(2);
      g.addColorStop(0, "rgba(170,150,90,0)"); g.addColorStop(0.5, `rgba(170,150,90,${k})`); g.addColorStop(1, "rgba(170,150,90,0)");
      ctx.fillStyle = g; ctx.fillRect(px(x - 1.5), py(sq.z0 + 3), 3 * ppm, (sq.z1 - sq.z0 - 6) * ppm);
    }
    ctx.restore();
    /* worn patches: the bowlers' run-ups and the ends of the strip */
    /* soft ovals, long and narrow, fading out on every side */
    for (const [z, len] of [[-1.5, -6], [21.62, 18]]) {
      const r = Math.abs(len) * 0.6 * ppm;
      ctx.save();
      ctx.translate(px(0), py(z + len / 2));
      ctx.scale(0.22, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, "rgba(150,140,80,0.4)"); g.addColorStop(1, "rgba(150,140,80,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    /* the fielding circle: two 30-yard arcs from the middle stumps, joined by straights */
    const r30 = 27.43;
    ctx.strokeStyle = "rgba(255,255,255,0.85)"; ctx.lineWidth = Math.max(2, 0.16 * ppm);
    ctx.setLineDash([0.9 * ppm, 0.9 * ppm]);
    ctx.beginPath();
    ctx.arc(px(0), py(0), r30 * ppm, Math.PI, 0, false);
    ctx.lineTo(px(r30), py(20.12));
    ctx.arc(px(0), py(20.12), r30 * ppm, 0, Math.PI, false);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    noise(ctx, w, h, 260000, 0.06);
  });
}

/* fine grass grain, tiled every 1.5 m, as a bump map: the turf has texture
   up close instead of going smooth */
function grassGrain() {
  const t = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const v = Math.random() < 0.5 ? 40 : 215;
      ctx.strokeStyle = `rgba(${v},${v},${v},${0.25 + Math.random() * 0.3})`;
      ctx.lineWidth = 1;
      const x = Math.random() * w, y = Math.random() * h, a = Math.random() * Math.PI * 2, l = 2 + Math.random() * 4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
    }
  }, [1, 1]);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/* Pitch: worn strip with creases painted at both ends. */
/* The strip, by condition: hard (pale, a little sheen), dry (fine cracks),
   dusty (pale, rough footmarks at both ends), dead (flat brown). */
const PITCH_LOOK = {
  hard: { edge: "#c4ae7c", mid: "#d6c497", grain: 0.1, cracks: 0, rough: 0.2, dust: 0 },
  dry: { edge: "#c9b07a", mid: "#dcc690", grain: 0.13, cracks: 90, rough: 0.35, dust: 0.15 },
  dusty: { edge: "#cdb688", mid: "#e2d2a8", grain: 0.16, cracks: 60, rough: 0.8, dust: 0.45 },
  dead: { edge: "#a48a5e", mid: "#b29a6c", grain: 0.08, cracks: 0, rough: 0.15, dust: 0 },
  green: { edge: "#8e9a62", mid: "#a3ad76", grain: 0.12, cracks: 0, rough: 0.2, dust: 0 }
};
function pitchTexture(kind = "hard") {
  const L = PITCH_LOOK[kind] || PITCH_LOOK.hard;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return canvasTexture(256, 2048, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, L.edge); grad.addColorStop(0.5, L.mid); grad.addColorStop(1, L.edge);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    noise(ctx, w, h, 40000, L.grain);
    /* dust: soft pale blotches */
    for (let i = 0; i < 160 * L.dust; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      ctx.save(); ctx.translate(rnd() * w, rnd() * h); ctx.scale(10 + rnd() * 26, 10 + rnd() * 40);
      g.addColorStop(0, "rgba(245,232,200,0.35)"); g.addColorStop(1, "rgba(245,232,200,0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    /* cracks: thin dark zig-zags, mostly across the strip */
    ctx.strokeStyle = "rgba(70,52,30,0.55)"; ctx.lineWidth = 1;
    for (let i = 0; i < L.cracks; i++) {
      let x = rnd() * w, y = rnd() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += (rnd() - 0.3) * 18; y += (rnd() - 0.5) * 10; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    /* footmarks where the bowlers land: rough at both ends */
    ctx.fillStyle = `rgba(110,86,52,${0.18 + L.rough * 0.25})`;
    for (const y of [0.16, 0.84]) for (let i = 0; i < 40 + L.rough * 120; i++) {
      ctx.fillRect(w * (0.2 + rnd() * 0.6), h * y + (rnd() - 0.5) * (60 + L.rough * 90), 4 + rnd() * 6, 3 + rnd() * 4);
    }
    /* The strip runs from z = -1.5 to z = 21.62 (23.12 m). */
    const zToY = (z) => h - ((z + 1.5) / 23.12) * h;
    const mPerPx = w / 3.05;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    const line = (z, half) => ctx.fillRect(w / 2 - half * mPerPx, zToY(z) - 2.5, half * 2 * mPerPx, 5);
    for (const end of [0, PITCH.length]) {
      const dir = end === 0 ? 1 : -1;
      line(end, 1.32);                                   /* bowling crease */
      line(end + dir * PITCH.poppingCrease, 1.52);       /* popping crease */
      for (const x of [-1.32, 1.32]) {                   /* return creases */
        const y1 = zToY(end - dir * 1.0), y2 = zToY(end + dir * PITCH.poppingCrease);
        ctx.fillRect(w / 2 + x * mPerPx - 2.5, Math.min(y1, y2), 5, Math.abs(y2 - y1));
      }
    }
  });
}

/* Stand seating: one sector of rows, aisles at both edges, filled with a
   crowd. "bob" draws the same crowd a little higher, so swapping the two
   makes the crowd look alive. */
const CROWD_SHIRTS = ["#e6e9ef", "#1f5fbf", "#2f6fd6", "#f2c230", "#f08a3c", "#d43c3c", "#3aa35b", "#1d1f24", "#7a1f3d", "#ffffff"];
const CROWD_SKIN = ["#e0b48f", "#c99a76", "#a8774f", "#7d5236", "#5e3d27"];
function crowdLayout(rows, cols, fill, seed) {
  let x = seed;
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (c < 3 || c >= cols - 3) continue;                       /* aisles */
    if (rnd() > fill) continue;
    out.push({ r, c, shirt: CROWD_SHIRTS[(rnd() * CROWD_SHIRTS.length) | 0], skin: CROWD_SKIN[(rnd() * CROWD_SKIN.length) | 0], hop: rnd() < 0.55, arms: rnd() < 0.18 });
  }
  return out;
}
function seatTexture({ rows, cols, seat, seatAlt, fill, seed, bob = false, repeat }) {
  const W = 1024, H = Math.round((1024 / cols) * rows * 1.25);
  const people = crowdLayout(rows, cols, fill, seed);
  return canvasTexture(W, H, (ctx, w, h) => {
    const cw = w / cols, rh = h / rows;
    ctx.fillStyle = "#2a2f38"; ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      /* concrete step, then the seat row on it */
      ctx.fillStyle = r % 2 ? "#3a404a" : "#353b45"; ctx.fillRect(0, r * rh, w, rh);
      for (let c = 3; c < cols - 3; c++) {
        /* seat: one colour with every seventh in seatAlt, or a palette mixed seat by seat */
        ctx.fillStyle = Array.isArray(seat) ? seat[(((c * 73856093) ^ (r * 19349663)) >>> 0) % seat.length] : (c + r) % 7 === 0 ? seatAlt : seat;
        ctx.fillRect(c * cw + 1, r * rh + rh * 0.25, cw - 2, rh * 0.6);
      }
    }
    /* aisle steps */
    ctx.fillStyle = "#6b717b";
    for (let r = 0; r < rows; r++) for (const c0 of [0, cols - 3]) ctx.fillRect(c0 * cw, r * rh + rh * 0.5, cw * 3, rh * 0.12);
    for (const p of people) {
      const up = bob && p.hop ? rh * 0.22 : 0;
      const x = p.c * cw, y = p.r * rh + rh * 0.12 - up;
      ctx.fillStyle = p.shirt; ctx.fillRect(x + cw * 0.12, y + rh * 0.35, cw * 0.76, rh * 0.55);
      ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(x + cw / 2, y + rh * 0.22, Math.min(cw, rh) * 0.2, 0, Math.PI * 2); ctx.fill();
      if (bob && p.arms) { ctx.fillRect(x + cw * 0.08, y - rh * 0.3, cw * 0.14, rh * 0.55); ctx.fillRect(x + cw * 0.78, y - rh * 0.3, cw * 0.14, rh * 0.55); }
    }
    /* row shadows give the rake depth */
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let r = 0; r < rows; r++) ctx.fillRect(0, r * rh, w, rh * 0.1);
  }, repeat);
}

/* LED ribbon between the tiers: scrolling messages. */
function ribbonTexture(title = "PRACTICE NETS") {
  return canvasTexture(2048, 64, (ctx, w, h) => {
    const panels = [["#0b1d3f", "#ffffff", "WORLD CRICKET CHAMPS"], ["#15945e", "#ffffff", "FOUR"], ["#0f1c33", "#f2c230", title], ["#12357a", "#ffffff", "WORLD CRICKET CHAMPS"], ["#0f1c33", "#f08a3c", "SIX"], ["#e6e9ef", "#0b1d3f", "WCC"]];
    const pw = w / panels.length;
    panels.forEach(([bg, fg, text], i) => {
      ctx.fillStyle = bg; ctx.fillRect(i * pw, 0, pw, h);
      ctx.fillStyle = fg; ctx.font = "bold 40px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(text, i * pw + pw / 2, h / 2 + 2, pw - 20);
    });
    /* LED dot pattern */
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
  }, [-3, 1]);
}

/* Floodlight head: a grid of lamps. */
function lampTexture() {
  return canvasTexture(256, 160, (ctx) => {
    ctx.fillStyle = "#2b3038"; ctx.fillRect(0, 0, 256, 160);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 8; c++) {
      const x = 16 + c * 30, y = 16 + r * 30;
      const g = ctx.createRadialGradient(x, y, 1, x, y, 13);
      g.addColorStop(0, "#ffffff"); g.addColorStop(0.5, "#eef4ff"); g.addColorStop(1, "#7d8897");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 12, 0, Math.PI * 2); ctx.fill();
    }
  });
}

/* Big screen and scoreboard faces. */
function screenTexture(lines, bg = ["#0b1d3f", "#12357a"], band = "#15945e") {
  return canvasTexture(1024, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = band; ctx.fillRect(0, h - 70, w, 70);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const [text, size, colour, y] of lines) { ctx.fillStyle = colour; ctx.font = "bold " + size + "px Arial"; ctx.fillText(text, w / 2, y * h, w - 60); }
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  });
}

/* Sky: a vertex-coloured dome. paint() recolours it for the time of day. */
function skyDome() {
  const geometry = new THREE.SphereGeometry(600, 32, 16);
  const position = geometry.attributes.position;
  const colours = new THREE.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  geometry.setAttribute("color", colours);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
  const c = new THREE.Color();
  function paint(top, horizon, below) {
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i) / 600;
      if (y > 0) c.copy(horizon).lerp(top, Math.pow(y, 0.55)); else c.copy(below);
      colours.setXYZ(i, c.r, c.g, c.b);
    }
    colours.needsUpdate = true;
  }
  paint(new THREE.Color("#4f8fd8"), new THREE.Color("#d8e7f5"), new THREE.Color("#c9d7e6"));
  return { mesh, paint };
}

function makeStumps(z, material, bailMaterial) {
  const group = new THREE.Group();
  const geometry = new THREE.CylinderGeometry(0.018, 0.018, PITCH.stumpHeight, 10);
  const stumps = [];
  for (const x of [-0.095, 0, 0.095]) {
    const stump = new THREE.Mesh(geometry, material);
    stump.position.set(x, PITCH.stumpHeight / 2, z);
    stump.castShadow = true;
    reflectSky(stump);
    group.add(stump);
    stumps.push(stump);
  }
  const bails = [];
  for (const x of [-0.0475, 0.0475]) {
    const bail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.014, 0.014), bailMaterial);
    bail.position.set(x, PITCH.stumpHeight + 0.008, z);
    bail.castShadow = true;
    reflectSky(bail);
    group.add(bail);
    bails.push(bail);
  }
  return { group, stumps, bails, home: { stumps: stumps.map((s) => s.position.clone()), bails: bails.map((b) => b.position.clone()) } };
}

/* The stadium bowl: two tiers of seating with an LED ribbon between them,
   a cantilevered roof on steel ribs, floodlight towers, a big screen and a
   scoreboard. Angles: 0 is +z (the bowler's end), PI is -z (behind the
   striker). */
const BOWL = { inner: 88, wall: 2.2, lowTop: 104, lowH: 14, ribbonH: 2.4, upTop: 126, upH: 38, roofIn: 106, roofH: 46 };
/* labels: what the LED ribbon and the big screens show (nets by default) */
function stadium(quality, labels = {}) {
  const title = labels.title || "PRACTICE NETS";
  const group = new THREE.Group();
  const seg = quality.segments * 2;
  const B = BOWL;
  const concrete = new THREE.MeshStandardMaterial({ color: "#8c939d", roughness: 0.95, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b2330", roughness: 0.9, side: THREE.DoubleSide });
  const steel = new THREE.MeshStandardMaterial({ color: "#a7afba", roughness: 0.45, metalness: 0.6 });

  /* perimeter wall in front of the first row */
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(B.inner, B.inner, B.wall, seg, 1, true), new THREE.MeshStandardMaterial({ color: "#0f1c33", roughness: 0.8, side: THREE.BackSide }));
  wall.position.y = B.wall / 2;
  group.add(wall);

  /* the 3D crowd (crowd.js) takes over a tier's people at Medium graphics and up;
     that tier's texture then shows empty seats under them */
  const fans = createCrowd(quality, { teamColors: labels.teamColors, teamNames: labels.teamNames, seed: 11 });
  const plan = [crowdPlan(quality.crowd, 0), crowdPlan(quality.crowd, 1)];
  /* aisles at each seam of the seat texture (3 columns of 72 either side), and
     the sight screens across the lower tier at both ends */
  const aisle = (tiles, r) => (a) => { const d = ((a / (Math.PI * 2)) * tiles) % 1; return Math.min(d, 1 - d) * (Math.PI * 2 / tiles) * r < 1.7; };
  const screenHalf = 14 / (B.inner + 1);
  const behindScreen = (a, y) => y < 11.6 && [0, Math.PI, Math.PI * 2].some((e) => Math.abs(a - e) < screenHalf);

  /* lower tier */
  const lowTex = [false, true].map((bob) => seatTexture({ rows: 22, cols: 72, seat: "#1f4f9a", seatAlt: "#2a5fae", fill: plan[0] ? 0 : 0.72, seed: 11, bob, repeat: [16, 1] }));
  if (plan[0]) fans.tier({ r0: B.inner, h0: B.wall, r1: B.lowTop, h1: B.lowH, rows: 22, fill: 0.72, detail: plan[0],
    clear: (a, t, y, r) => aisle(16, r)(a) || behindScreen(a, y) });
  const lowMat = new THREE.MeshStandardMaterial({ map: lowTex[0], roughness: 0.92, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(B.inner, B.wall), new THREE.Vector2(B.lowTop, B.lowH)], seg), lowMat));

  /* concourse slab, and the LED ribbon on the front of the upper tier */
  group.add(new THREE.Mesh(new THREE.RingGeometry(B.lowTop, B.lowTop + 3, seg).rotateX(-Math.PI / 2).translate(0, B.lowH, 0), concrete));
  const ribbon = ribbonTexture(title);
  const ribbonMesh = new THREE.Mesh(new THREE.CylinderGeometry(B.lowTop + 0.3, B.lowTop + 0.3, B.ribbonH, seg, 1, true),
    new THREE.MeshStandardMaterial({ map: ribbon, emissive: "#ffffff", emissiveMap: ribbon, emissiveIntensity: 0.55, roughness: 0.5, side: THREE.BackSide }));
  ribbonMesh.position.y = B.lowH + B.ribbonH / 2 + 0.3;
  group.add(ribbonMesh);

  /* upper tier */
  const upTex = [false, true].map((bob) => seatTexture({ rows: 30, cols: 72, seat: "#2c3a52", seatAlt: "#f08a3c", fill: plan[1] ? 0 : 0.6, seed: 23, bob, repeat: [18, 1] }));
  if (plan[1]) fans.tier({ r0: B.lowTop + 0.3, h0: B.lowH + B.ribbonH + 0.6, r1: B.upTop, h1: B.upH, rows: 30, fill: 0.6, detail: plan[1],
    clear: (a, t, y, r) => aisle(18, r)(a) });
  group.add(fans.finish());
  const upMat = new THREE.MeshStandardMaterial({ map: upTex[0], roughness: 0.92, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(B.lowTop + 0.3, B.lowH + B.ribbonH + 0.6), new THREE.Vector2(B.upTop, B.upH)], seg), upMat));

  /* back wall and outer facade */
  const back = new THREE.Mesh(new THREE.CylinderGeometry(B.upTop, B.upTop + 4, B.roofH, seg, 1, true), dark);
  back.position.y = B.roofH / 2;
  group.add(back);

  /* roof: a sloping ring over the upper tier with a fascia at its edge */
  const roofMat = new THREE.MeshStandardMaterial({ color: "#eef1f5", emissive: "#59616d", roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide });  /* lit underside */
  group.add(new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(B.roofIn, B.roofH), new THREE.Vector2(B.upTop + 4, B.roofH - 3)], seg), roofMat));
  const fascia = new THREE.Mesh(new THREE.CylinderGeometry(B.roofIn, B.roofIn, 2.2, seg, 1, true), new THREE.MeshStandardMaterial({ color: "#d9dee5", roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }));
  fascia.position.y = B.roofH - 0.9;
  group.add(fascia);
  /* steel ribs over the roof, columns behind the top row */
  const ribs = 48, ribLen = B.upTop + 4 - B.roofIn;
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, ribLen), steel);
    rib.position.set(Math.sin(a) * (B.roofIn + ribLen / 2), B.roofH - 1.3, Math.cos(a) * (B.roofIn + ribLen / 2));
    rib.rotation.order = "YXZ";
    rib.rotation.set(Math.atan2(3, ribLen), a, 0);
    rib.position.y += 0.9;
    group.add(rib);
    if (i % 2 === 0) {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, B.roofH - B.upH, 6), steel);
      column.position.set(Math.sin(a) * (B.upTop - 0.8), B.upH + (B.roofH - B.upH) / 2, Math.cos(a) * (B.upTop - 0.8));
      group.add(column);
    }
  }

  /* sight screens: white panels across the lower tier at both ends */
  const screenMat = new THREE.MeshStandardMaterial({ color: "#f4f6f8", emissive: "#c9ced6", roughness: 0.85, side: THREE.DoubleSide });
  for (const end of [0, Math.PI]) {
    const width = 26 / (B.inner + 1);
    const screen = new THREE.Mesh(new THREE.CylinderGeometry(B.inner + 1, B.inner + 1, 11, 12, 1, true, end - width / 2, width), screenMat);
    screen.position.y = 5.5;
    group.add(screen);
  }

  /* big screen behind the striker, scoreboard at the bowler's end */
  const boards = [
    [Math.PI, screenTexture([["WORLD CRICKET CHAMPS", 64, "#ffffff", 0.28], [title, 92, "#f2c230", 0.55], ["LIVE", 46, "#ffffff", 0.93]])],
    [0, screenTexture((labels.board || [["NETS SESSION", 70, "#ffffff", 0.22], ["0 / 0", 150, "#ffffff", 0.52], ["OVERS 0.0", 46, "#ffffff", 0.93]]))]
  ];
  const faces = [];
  for (const [a, tex] of boards) {
    const frame = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(36, 18), new THREE.MeshStandardMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.7, roughness: 0.4 }));
    faces.push({ face, home: tex, shown: null });
    face.position.z = 0.8;
    frame.add(new THREE.Mesh(new THREE.BoxGeometry(38, 20, 1.5), dark), face);
    for (const side of [-12, 12]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1, 12, 1), steel);
      leg.position.set(side, -16, 0);
      frame.add(leg);
    }
    const r = B.upTop - 2;
    frame.position.set(Math.sin(a) * r, B.roofH + 12, Math.cos(a) * r);
    frame.lookAt(0, 12, 0);
    group.add(frame);
  }

  /* floodlight towers outside the bowl, heads tilted at the square */
  const lamp = lampTexture();
  const headMat = new THREE.MeshStandardMaterial({ map: lamp, emissive: "#ffffff", emissiveMap: lamp, emissiveIntensity: 0.8, roughness: 0.4 });
  const lampHeads = [];
  for (const a of [0.62, 2.52, 3.76, 5.66]) {
    const tower = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, 78, 10), steel);
    mast.position.y = 39;
    const head = new THREE.Mesh(new THREE.BoxGeometry(18, 11, 1.2), [dark, dark, dark, dark, headMat, dark]);
    head.position.y = 82;
    head.rotation.x = 0.5;
    tower.add(mast, head);
    tower.position.set(Math.sin(a) * (B.upTop + 14), 0, Math.cos(a) * (B.upTop + 14));
    tower.lookAt(0, 0, 0);
    group.add(tower);
    lampHeads.push(new THREE.Vector3(Math.sin(a) * (B.upTop + 12), 84, Math.cos(a) * (B.upTop + 12)));
  }

  /* crowd motion: swap between the still and the bobbing crowd */
  let excitement = 0, flip = 0, shown = false;
  function update(time, dt) {
    ribbon.offset.x = (time * 0.012) % 1;
    fans.update(time, dt);
    excitement = fans.excitement;
    flip += dt * (0.9 + excitement * 7);
    const bob = Math.floor(flip) % 2 === 1 && (excitement > 0.05 || Math.floor(time * 0.37) % 5 === 0);
    if (bob !== shown) {
      if (!plan[0]) lowMat.map = lowTex[bob ? 1 : 0];
      if (!plan[1]) upMat.map = upTex[bob ? 1 : 0];
      shown = bob;
    }
  }
  /* team: 0 or 1, whose fans get up (crowd.js); none, everyone */
  const cheer = (amount = 1, team = null) => fans.cheer(amount, team);
  /* both screens show a message (a review, the decision); null puts back the usual faces.
     message: { lines: [[text, size, colour, y], ...], bg: [top, bottom], band } */
  function setScreens(message) {
    for (const f of faces) {
      if (f.shown) { f.shown.dispose(); f.shown = null; }
      const tex = message ? screenTexture(message.lines, message.bg, message.band) : f.home;
      if (message) f.shown = tex;
      f.face.material.map = tex; f.face.material.emissiveMap = tex; f.face.material.needsUpdate = true;
    }
  }
  return { group, update, cheer, headMat, lampHeads, setScreens, crowd: fans };
}

/* Life around the rope: the two teams' dugouts with the squads, coaches and
   analysts, the players' gate between them, photographers' pits, TV cameras
   (one on a rail), ground staff, ball kids, stewards facing the crowd, the
   covers, the roller, a buggy and the reserves warming up. Low-poly shapes;
   everything that stands still is merged into one vertex-coloured mesh, so a
   dense boundary costs a few draw calls. Angles as for the stadium: 0 is +z
   (the bowler's end), PI/2 is +x. */
/* The dugouts' clutter: a mini fridge, a drinks cooler on an ice box, water bottles, kit bags,
   pads, bats, a helmet, gloves and towels. The models are from the Mint free 3D models catalog
   (CC0), built by tools/blender/build_dugout_props.py into assets/props/dugout_props.glb with
   vertex colours and no textures, so each dugout's props are merged into one mesh: one draw call.
   Layout in dugout space (+z towards the field). xa is measured away from the players' gate, so
   nothing lies on the next batter's way out; the back step and the end seats (0 and 7, which no
   seated player uses) are the same in both dugouts. Loaded after the ground: until then (or if the
   file is missing) the dugouts are just bare. */
function dugoutProps(groups, { FLOOR, STEP }) {
  const SEAT_F = FLOOR + 0.45, SEAT_B = FLOOR + STEP + 0.45;
  /* [prop, x, y, z, turn about y, tilt about x, away?] */
  const LAYOUT = [
    ["mini-fridge", -3.72, FLOOR + STEP, -2.92, 0, 0, false],
    ["tennis-racket-bag", 2.65, FLOOR, 0.0, 0.08, 0, true],
    ["cricket-helmet", 2.6, FLOOR + 0.71, 0.0, 0.5, 0, true],
    ["gym-duffel-bag", 1.55, FLOOR, 0.06, -0.18, 0, true],
    ["cricket-batting-gloves", 1.45, FLOOR + 0.53, 0.05, 1.2, 0, true],
    ["tennis-racket-bag", 0.55, FLOOR, 0.02, -0.06, 0, true],
    ["cricket-pads", 3.82, FLOOR, -0.4, -0.45, 0, true],
    ["cricket-bat", 3.2, FLOOR, 0.24, 0.3, 0.2, true],
    ["cricket-bat", 3.42, FLOOR, 0.24, -0.4, 0.17, true],
    ["plastic-water-bottle", -0.1, FLOOR, 0.3, 0, 0, true],
    ["plastic-water-bottle", 0.05, FLOOR, 0.33, 0.6, 0, true],
    ["sports-water-bottle", 1.95, FLOOR, 0.32, 0.2, 0, true],
    ["hard-cooler-box", 3.6, 0, 1.1, 0.1, 0, true],
    ["sports-water-cooler", 3.48, 0.4, 1.1, 0.6, 0, true],
    ["sports-water-bottle", 3.8, 0.4, 0.98, 0, 0, true],
    ["sports-water-bottle", 3.82, 0.4, 1.2, 1.1, 0, true],
    ["folded-bath-towel", -3.15, SEAT_F, -1.1, 0.15, 0, false],
    ["sports-water-bottle", 3.1, SEAT_F, -1.0, 0, 0, false],
    ["folded-bath-towel", 3.15, SEAT_B, -2.45, -0.1, 0, false],
    ["cricket-helmet", -3.15, SEAT_B, -2.42, 0.25, 0, false]
  ];
  /* meshopt-compressed files keep positions quantized (int16) under the node's transform:
     bake the node transform into plain floats before laying the copies out */
  const toFloat = (geo) => {
    for (const name of Object.keys(geo.attributes)) {
      const a = geo.attributes[name];
      if (a.array instanceof Float32Array && !a.normalized) continue;
      const out = new Float32Array(a.count * a.itemSize);
      for (let k = 0; k < a.count; k++) for (let c = 0; c < a.itemSize; c++) out[k * a.itemSize + c] = a.getComponent(k, c);
      geo.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
    }
    return geo;
  };
  gltfLoader.loadAsync(new URL("../assets/props/dugout_props.glb", import.meta.url).href + ASSET_V).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    const src = {};
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = toFloat(o.geometry.clone());
      g.applyMatrix4(o.matrixWorld);
      if (!g.attributes.color) return;
      for (const k of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(k)) g.deleteAttribute(k);
      src[o.name] = src[o.parent && o.parent.name] = g;
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), one = new THREE.Vector3(1, 1, 1);
    groups.forEach((d, i) => {
      const away = i === 0 ? 1 : -1;            /* the gate is towards local -x in dugout 0, +x in dugout 1 */
      const geos = [];
      for (const [name, x, y, z, ry, rx, side] of LAYOUT) {
        const g = src[name];
        if (!g) continue;
        q.setFromEuler(e.set(rx, side ? ry * away : ry, 0));
        geos.push(g.clone().applyMatrix4(m.compose(new THREE.Vector3(side ? x * away : x, y, z), q, one)));
      }
      if (!geos.length) return;
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
      for (const g of geos) g.dispose();
      mesh.name = "dugout_props";
      mesh.receiveShadow = true;
      d.add(mesh);
    });
    for (const g of new Set(Object.values(src))) g.dispose();
  }).catch((err) => console.warn("dugout props failed to load", err));
}

export const DUGOUT_ANGLES = [-Math.PI / 2 - 0.11, -Math.PI / 2 + 0.11];
export const DUGOUT_R = 79;
function boundaryLife(quality, labels = {}) {
  const group = new THREE.Group();
  const rich = quality.segments >= 64;
  const mats = new Map();
  const mat = (color, rough = 0.85) => {
    const key = color + rough;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough }));
    return mats.get(key);
  };
  const G = {
    leg: new THREE.BoxGeometry(0.14, 0.86, 0.18), thigh: new THREE.BoxGeometry(0.14, 0.16, 0.46),
    shin: new THREE.BoxGeometry(0.13, 0.46, 0.15), torso: new THREE.BoxGeometry(0.42, 0.6, 0.24),
    vest: new THREE.BoxGeometry(0.45, 0.5, 0.27), shoe: new THREE.BoxGeometry(0.12, 0.08, 0.26),
    arm: new THREE.BoxGeometry(0.1, 0.56, 0.12), head: new THREE.SphereGeometry(0.11, 10, 8),
    cap: new THREE.CylinderGeometry(0.12, 0.12, 0.06, 10), brim: new THREE.BoxGeometry(0.2, 0.02, 0.12),
    box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 12)
  };
  const SKIN = ["#e0b48f", "#c99a76", "#a8774f", "#7d5236", "#5e3d27"];
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (list) => list[(rnd() * list.length) | 0];
  const add = (parent, geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; parent.add(o); return o; };
  /* a box of w x h x d standing on (x, y, z) */
  const block = (parent, m, w, h, d, x, y, z) => { const o = add(parent, G.box, m, x, y + h / 2, z); o.scale.set(w, h, d); return o; };
  const drum = (parent, m, r, len, x, y, z) => { const o = add(parent, G.cyl, m, x, y, z); o.scale.set(r, len, r); return o; };

  /* A figure facing +z in its own space. pose: stand | sit (on a seat 0.45 m
     high) | lens (sitting, a long lens up to the eye) | hands (hands on hips) */
  function person({ shirt, trousers = "#2b2f36", pose = "stand", cap = null, vest = null }) {
    const p = new THREE.Group();
    const skin = mat(pick(SKIN));
    const top = mat(shirt), low = mat(trousers), shoe = mat(pick(["#f1f1ec", "#1d1f24", "#3a3f48"]));
    const sit = pose === "sit" || pose === "lens";
    const hy = sit ? 1.3 : 1.6, ty = sit ? 0.86 : 1.16;
    if (sit) {
      for (const x of [-0.1, 0.1]) { add(p, G.thigh, low, x, 0.5, 0.2); add(p, G.shin, low, x, 0.25, 0.42); add(p, G.shoe, shoe, x, 0.04, 0.48); }
    } else {
      for (const x of [-0.1, 0.1]) { add(p, G.leg, low, x, 0.47, 0); add(p, G.shoe, shoe, x, 0.04, 0.04); }
    }
    add(p, G.torso, top, 0, ty, 0);
    if (vest) add(p, G.vest, mat(vest, 0.6), 0, ty + 0.03, 0);
    if (pose === "lens") {
      for (const x of [-0.17, 0.17]) add(p, G.arm, top, x, ty + 0.16, 0.2, -1.25);
      drum(p, mat("#e9e9e4", 0.4), 0.075, 0.55, 0, hy - 0.04, 0.42).rotation.x = Math.PI / 2;
      block(p, mat("#15181d", 0.4), 0.16, 0.14, 0.16, 0, hy - 0.11, 0.1);
      add(p, new THREE.CylinderGeometry(0.012, 0.012, hy - 0.12, 4), mat("#15181d", 0.4), 0, (hy - 0.12) / 2, 0.55);   /* monopod */
    } else if (pose === "hands") {
      for (const x of [-0.3, 0.3]) { const a = add(p, G.arm, top, x, ty - 0.02, 0); a.rotation.z = x > 0 ? 0.45 : -0.45; }
    } else {
      for (const x of [-0.27, 0.27]) add(p, G.arm, top, x, sit ? ty - 0.02 : ty - 0.04, sit ? 0.08 : 0, sit ? -0.5 : 0);
    }
    add(p, G.head, skin, 0, hy, sit ? 0.02 : 0);
    if (cap) { add(p, G.cap, mat(cap), 0, hy + 0.1, 0); add(p, G.brim, mat(cap), 0, hy + 0.08, 0.1); }
    return p;
  }
  /* stand something at angle a, r metres out, facing the middle (or the crowd) */
  const taken = [];
  function place(obj, a, r, out = false, parent = group) {
    obj.position.set(Math.sin(a) * r, obj.position.y, Math.cos(a) * r);
    taken.push({ x: obj.position.x, z: obj.position.z });
    obj.lookAt(0, obj.position.y, 0);
    if (out) obj.rotateY(Math.PI);
    parent.add(obj);
    return obj;
  }
  const clearOfScreens = (a) => Math.abs(Math.sin(a)) > 0.17;
  const nearDugouts = (a, pad) => DUGOUT_ANGLES.some((d) => Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) < pad);

  /* ---------- the dugouts ----------
     Local space: +z towards the field, origin at the front edge of the floor.
     Two rows of bucket seats, the back row on a step; seat tops 0.45 m above
     the floor they stand on, so the sitting clips fit. */
  const colours = labels.teamColors || ["#1f5fbf", "#f2c230"];
  const FLOOR = 0.12, STEP = 0.35, ROW_X = (k) => -3.15 + k * 0.9;
  const seatsFront = [...Array(8)].map((_, k) => ({ x: ROW_X(k), y: FLOOR, z: -1.0 }));
  const seatsBack = [...Array(8)].map((_, k) => ({ x: ROW_X(k), y: FLOOR + STEP, z: -2.35 }));
  const glassMat = new THREE.MeshStandardMaterial({ color: "#a9c7d8", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false });
  const dugouts = colours.map((colour, i) => {
    const d = new THREE.Group();
    const people = new THREE.Group();          /* the stand-in squad: hidden while the real players sit here */
    people.userData.people = true;
    d.add(people);
    const dark = mat("#20262f", 0.6), panel = mat(colour, 0.55), grey = mat("#5d646e"), seat = mat("#2b313b", 0.5), white = mat("#eef0f2", 0.5);
    block(d, grey, 8.4, FLOOR, 3.7, 0, 0, -1.55);                         /* floor */
    block(d, grey, 8.4, STEP, 1.45, 0, FLOOR, -2.65);                     /* the back row's step */
    block(d, panel, 8.6, 2.9, 0.16, 0, 0, -3.42);                         /* back wall */
    block(d, white, 8.6, 0.22, 0.17, 0, 2.2, -3.41);                      /* a stripe across it */
    for (const x of [-4.25, 4.25]) {
      block(d, dark, 0.12, 2.9, 3.6, x, 0, -1.6);                          /* side frames */
      const g = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), glassMat);
      g.position.set(x * 0.985, 1.95, -1.4); g.rotation.y = Math.PI / 2; g.userData.keep = true; d.add(g);
    }
    const roof = block(d, panel, 9.0, 0.14, 4.3, 0, 2.9, -1.45); roof.rotation.x = -0.05;
    block(d, dark, 9.0, 0.38, 0.1, 0, 2.72, 0.72);                        /* fascia */
    block(d, white, 9.0, 0.06, 0.11, 0, 2.86, 0.72);
    /* front rail and posts, open at the end nearer the gate so the next batter can walk out */
    const gap = i === 0 ? -1 : 1;                  /* +1: the gate is towards local +x */
    block(d, dark, 5.7, 0.05, 0.05, -1.25 * gap, 0.92, 0.45);
    for (const x of [-4.1, -2.2, -0.3, 1.6]) block(d, dark, 0.05, 0.92, 0.05, x * gap, 0, 0.45);
    for (const row of [seatsFront, seatsBack]) for (const s of row) {
      block(d, seat, 0.48, 0.08, 0.46, s.x, s.y + 0.37, s.z - 0.08);     /* pan, top at 0.45 */
      block(d, panel, 0.48, 0.55, 0.07, s.x, s.y + 0.45, s.z - 0.33);    /* back */
      block(d, dark, 0.08, 0.37, 0.08, s.x, s.y, s.z - 0.1);             /* pedestal */
    }
    /* the analyst's desk and laptop (the fridge, drinks, kit bags and kit: dugoutProps below) */
    block(d, dark, 1.4, 0.74, 0.6, 3.5, FLOOR + STEP, -3.0);
    block(d, mat("#9cc8ff", 0.3), 0.36, 0.24, 0.02, 3.5, FLOOR + STEP + 0.74, -3.08).rotation.x = -0.25;
    /* stand-ins: the squad on the benches, the support staff around them */
    seatsFront.forEach((s) => {
      const pl = person({ shirt: colour, trousers: colour, pose: "sit", cap: rnd() < 0.5 ? colour : null });
      pl.position.set(s.x, s.y, s.z); people.add(pl);
    });
    seatsBack.forEach((s) => {
      if (rnd() < 0.3) return;
      const pl = person({ shirt: rnd() < 0.7 ? colour : "#1d1f24", trousers: "#1d1f24", pose: "sit", cap: rnd() < 0.4 ? colour : null });
      pl.position.set(s.x, s.y, s.z); people.add(pl);
    });
    const coach = person({ shirt: "#1d1f24", trousers: "#1d1f24", pose: "hands" });
    coach.position.set(2.7, FLOOR, 0.9); coach.rotation.y = -0.3; people.add(coach);
    const analyst = person({ shirt: "#1d1f24", trousers: "#1d1f24", pose: "sit" });
    analyst.position.set(3.5, FLOOR + STEP, -2.45); analyst.rotation.y = Math.PI; people.add(analyst);
    const physio = person({ shirt: "#f4f4f4", trousers: "#1d1f24", cap: colour });
    physio.position.set(-3.6, FLOOR, 0.8); physio.rotation.y = 0.4; people.add(physio);
    place(d, DUGOUT_ANGLES[i], DUGOUT_R);
    return { group: d, people };
  });

  /* the players' gate between the dugouts: white pickets either side of the walkway */
  {
    const gate = new THREE.Group(), white = mat("#f2f2ee", 0.6);
    for (const x of [-1.6, 1.6]) { block(gate, white, 0.12, 1.1, 0.12, x, 0, 0); block(gate, white, 1.2, 0.08, 0.06, x + (x > 0 ? 0.6 : -0.6), 0.9, 0); }
    block(gate, mat("#7b5a3a", 0.9), 2.8, 0.06, 9, 0, 0, -4.5);          /* matting back to the pavilion */
    place(gate, -Math.PI / 2, 74);
  }

  /* ---------- TV cameras on tripods ---------- */
  function tvCamera() {
    const c = new THREE.Group();
    const metal = mat("#2a2e35", 0.4);
    for (let k = 0; k < 3; k++) {
      const leg = add(c, new THREE.CylinderGeometry(0.02, 0.02, 1.5, 5), metal, Math.sin(k * 2.09) * 0.32, 0.72, Math.cos(k * 2.09) * 0.32);
      leg.rotation.z = Math.sin(k * 2.09) * 0.22; leg.rotation.x = -Math.cos(k * 2.09) * 0.22;
    }
    block(c, mat("#15181d", 0.5), 0.3, 0.34, 0.62, 0, 1.43, 0);
    drum(c, mat("#0b0d10", 0.3), 0.1, 0.5, 0, 1.6, 0.52).rotation.x = Math.PI / 2;
    block(c, mat("#3a3f48", 0.5), 0.22, 0.16, 0.05, 0, 1.55, -0.33);      /* viewfinder */
    const op = person({ shirt: "#2d3440", trousers: "#1d1f24", cap: "#1d1f24" });
    op.position.set(0.05, 0, -0.7);
    c.add(op);
    return c;
  }
  const camSpots = [[0.07, 77], [Math.PI - 0.07, 77], [Math.PI / 2 - 0.15, 75], [-Math.PI / 2 + 0.33, 76], [Math.PI * 0.75, 75],
    [Math.PI * 0.25, 74.5], [-Math.PI * 0.75, 74.5], [-Math.PI / 2 - 0.3, 75]];
  if (!labels.quiet) for (const [a, r] of rich ? camSpots : camSpots.slice(0, 5)) place(tvCamera(), a, r);
  /* a camera on a rail along the rope at deep square leg: it tracks up and down */
  const live = new THREE.Group();
  live.userData.live = true;
  group.add(live);
  const railA = Math.PI / 2 + 0.32, RAIL_R = 71.8;
  const rail = new THREE.Group();
  for (const x of [-0.3, 0.3]) block(rail, mat("#3a3f48", 0.5), 0.06, 0.06, 16, x, 0, 0);
  place(rail, railA, RAIL_R);
  rail.rotateY(Math.PI / 2);
  const dolly = tvCamera();
  block(dolly, mat("#2a2e35", 0.5), 0.9, 0.12, 1.1, 0, 0.05, -0.2);
  live.add(dolly);

  /* ---------- the covers ---------- */
  const STAFF = "#d8ef2a";
  for (const [a, len] of [[Math.PI / 2 + 0.55, 7], [-Math.PI / 2 - 0.62, 6], [Math.PI * 0.85, 5]]) {
    const cv = new THREE.Group();
    for (let k = 0; k < 3; k++) drum(cv, mat(k === 1 ? "#d9dde3" : "#2a5fae", 0.7), 0.42, len, (k - 1) * 0.9, 0.42, 0).rotation.z = Math.PI / 2;
    place(cv, a, 76.5);
  }
  /* the roller and a medical buggy */
  {
    const rl = new THREE.Group();
    block(rl, mat("#2f7d32", 0.6), 1.6, 0.9, 1.0, 0, 0.35, 0);
    drum(rl, mat("#8c939d", 0.4), 0.42, 1.6, 0, 0.42, 0.9).rotation.z = Math.PI / 2;
    block(rl, mat("#1d1f24", 0.6), 0.9, 0.5, 0.6, 0, 1.25, -0.1);
    place(rl, Math.PI / 2 + 0.75, 77);
    const bg = new THREE.Group();
    block(bg, mat("#f4f4f4", 0.5), 1.3, 0.55, 2.4, 0, 0.3, 0);
    block(bg, mat("#d92b2b", 0.5), 1.32, 0.1, 2.42, 0, 0.62, 0);
    block(bg, mat("#f4f4f4", 0.5), 1.3, 0.06, 1.6, 0, 1.9, -0.2);
    for (const x of [-0.6, 0.6]) for (const z of [-0.9, 0.9]) drum(bg, mat("#1d1f24", 0.8), 0.24, 0.16, x, 0.24, z).rotation.z = Math.PI / 2;
    for (const x of [-0.6, 0.6]) block(bg, mat("#9aa3ad", 0.4), 0.05, 1.05, 0.05, x, 0.85, 0.5);
    const driver = person({ shirt: "#d92b2b", trousers: "#1d1f24", pose: "sit" });
    driver.position.set(0.3, 0.2, -0.1);
    bg.add(driver);
    place(bg, -Math.PI / 2 + 0.3, 75.5);
  }

  /* ---------- stewards round the foot of the stands, facing the crowd ----------
     (a quiet training ground has no crowd, so none of the match-day staff) */
  const matchDay = !labels.quiet;
  for (let a = 0.03; matchDay && a < Math.PI * 2; a += rich ? 0.03 : 0.06) {
    if (!clearOfScreens(a) || nearDugouts(a, 0.2)) continue;
    const s = person({ shirt: "#1d1f24", trousers: "#1d1f24", vest: rnd() < 0.8 ? "#ff8a1e" : STAFF, pose: rnd() < 0.3 ? "hands" : "stand", cap: rnd() < 0.3 ? "#1d1f24" : null });
    place(s, a + (rnd() - 0.5) * 0.012, 85.9, true);
  }

  /* ---------- the reserves' chairs outside each dugout ---------- */
  /* beside each dugout on the side away from the gate, clear of the dugout cameras' view */
  dugouts.forEach(({ group: d, people }, i) => {
    const away = i === 0 ? 1 : -1;
    for (let k = 0; k < 6; k++) {
      const x = away * (5.0 + (k % 3) * 1.05), z = 0.6 + Math.floor(k / 3) * 1.3;
      block(d, mat("#e9ebee", 0.6), 0.46, 0.06, 0.44, x, 0.4, z);
      block(d, mat("#e9ebee", 0.6), 0.46, 0.5, 0.05, x, 0.46, z - 0.22);
      for (const lx of [-0.2, 0.2]) block(d, mat("#9aa3ad", 0.4), 0.03, 0.4, 0.03, x + lx, 0, z);
      if (rnd() < 0.75) {
        const pl = person({ shirt: rnd() < 0.5 ? "#ff6a13" : "#1d1f24", trousers: "#1d1f24", pose: "sit", cap: rnd() < 0.5 ? "#1d1f24" : null });
        pl.position.set(x, -0.05, z + 0.02);
        people.add(pl);
      }
    }
  });

  /* ---------- the TV studio at the side of the field: a desk, three presenters, lights ---------- */
  if (!labels.quiet) {
    const st = new THREE.Group();
    block(st, mat("#1b2330", 0.7), 5.5, 0.4, 3.5, 0, 0, 0);                  /* riser */
    block(st, mat("#e9ebee", 0.4), 3.2, 1.0, 0.7, 0, 0.4, 0.5);               /* desk */
    block(st, mat("#12357a", 0.5), 3.22, 0.3, 0.72, 0, 1.1, 0.5);
    for (const x of [-1.0, 0, 1.0]) {
      const p = person({ shirt: pick(["#1d2433", "#3a3f48", "#5a1f2a", "#e9ebee"]), trousers: "#1d1f24" });
      p.position.set(x, 0.4, -0.2); st.add(p);
    }
    for (const x of [-2.5, 2.5]) {
      block(st, mat("#2a2e35", 0.4), 0.05, 2.4, 0.05, x, 0.4, 1.4);
      block(st, mat("#f6f2e4", 0.3), 0.5, 0.4, 0.25, x, 2.8, 1.4);
    }
    /* the presenters face the stands with the field behind them; their camera looks back at them */
    const tc = tvCamera();
    tc.position.set(0.4, 0, 4.2);
    tc.rotation.y = Math.PI;
    st.add(tc);
    place(st, Math.PI / 2 + 0.95, 78, true);
  }

  /* ---------- crews standing by the covers, ready to run them on ---------- */
  for (const a0 of matchDay ? [Math.PI / 2 + 0.55, -Math.PI / 2 - 0.62, Math.PI * 0.85] : []) {
    for (let k = 0; k < (rich ? 5 : 3); k++) {
      const p = person({ shirt: STAFF, trousers: "#2b2f36", vest: STAFF, cap: rnd() < 0.6 ? STAFF : null, pose: rnd() < 0.4 ? "hands" : "stand" });
      place(p, a0 + (k - 2) * 0.012 + (rnd() - 0.5) * 0.004, 74.6 + rnd() * 0.8);
      p.rotateY((rnd() - 0.5) * 1.6);
    }
  }

  /* ---------- the spidercam over the square, slung from four roof corners ---------- */
  /* labels.spider: false for a ground without one, or its anchors [{ a (degrees), r, h }] */
  const spider = new THREE.Group();
  block(spider, mat("#1b1f26", 0.4), 0.6, 0.5, 0.6, 0, -0.25, 0);
  drum(spider, mat("#0b0d10", 0.3), 0.12, 0.3, 0, -0.6, 0.15);
  const anchors = labels.spider === false ? []
    : Array.isArray(labels.spider) ? labels.spider.map(({ a, r, h }) => new THREE.Vector3(Math.sin(a * Math.PI / 180) * r, h, Math.cos(a * Math.PI / 180) * r))
    : [0.75, 2.4, 3.9, 5.55].map((a) => new THREE.Vector3(Math.sin(a) * 104, 44, Math.cos(a) * 104));
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(Math.max(1, anchors.length) * 6), 3));
  const cables = new THREE.LineSegments(cableGeo, new THREE.LineBasicMaterial({ color: "#20242b", transparent: true, opacity: 0.55 }));
  cables.frustumCulled = false;
  if (anchors.length) live.add(spider, cables);

  /* ---------- the fielding side's reserves warming up near their dugout ---------- */
  const warm = [...Array(rich ? 4 : 2)].map((_, k) => {
    const w = person({ shirt: "#ff6a13", trousers: "#1d1f24", cap: k % 2 ? "#1d1f24" : null });
    live.add(w);
    return { w, phase: k * 0.45, lane: 74.6 + (k % 2) * 1.1 };
  });
  let warmSide = 1;


  /* ---------- people evenly all the way round, filling round what already stands there ----------
     68.2 m  ball kids just inside the boards
     72.6 m  a continuous row behind the boards: photographers and ground staff
     79.5 m  pairs of officials, security and media standing, groups on chairs, cool boxes */
  const free = (a, r, gap) => {
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    return clearOfScreens(a) && !nearDugouts(a, 0.19) && !taken.some((t) => Math.hypot(t.x - x, t.z - z) < gap);
  };
  const ringSlots = (r, spacing) => { const n = Math.round(Math.PI * 2 * r / spacing); return [...Array(n)].map((_, k) => (k + 0.5) / n * Math.PI * 2); };
  const placed = [];
  for (const a of ringSlots(68.2, rich ? 9 : 14)) if (free(a, 68.2, 2.5)) placed.push(() => {
    const st = new THREE.Group();
    block(st, mat("#3a4250"), 0.4, 0.42, 0.4, 0, 0, -0.08);
    st.add(person({ shirt: "#e8452c", trousers: "#2b2f36", pose: "sit", cap: rnd() < 0.5 ? "#e8452c" : null }));
    st.scale.setScalar(0.8);
    place(st, a, 68.2);
  });
  ringSlots(72.6, rich ? 2.1 : 3.4).forEach((a, k) => { if (matchDay && free(a, 72.6, 1.6)) placed.push(() => {
    const st = new THREE.Group();
    block(st, mat("#3a4250"), 0.36, 0.42, 0.36, 0, 0, -0.08);
    if (k % 3 === 2) {
      st.add(person({ shirt: STAFF, trousers: "#2b2f36", pose: "sit", vest: STAFF, cap: rnd() < 0.5 ? STAFF : null }));
    } else {
      st.add(person({ shirt: pick(["#1d1f24", "#2d3440", "#4a5260", "#f4f4f4"]), trousers: "#1d1f24", pose: "lens", cap: rnd() < 0.5 ? "#1d1f24" : null, vest: rnd() < 0.6 ? "#ff8a1e" : null }));
      if (rnd() < 0.5) block(st, mat("#15181d"), 0.4, 0.3, 0.25, 0.45, 0, -0.1);
    }
    place(st, a + (rnd() - 0.5) * 0.004, 72.6 + (rnd() - 0.5) * 0.3);
  }); });
  ringSlots(79.5, rich ? 3.6 : 6).forEach((a, k) => { if (matchDay && free(a, 79.5, 2.6)) placed.push(() => {
    const g = new THREE.Group();
    const kind = k % 4;
    if (kind === 3) {                                       /* a group on chairs round a cool box */
      block(g, mat(pick(["#2a6fd6", "#d92b2b", "#f4f4f4"]), 0.4), 0.55, 0.45, 0.4, 0, 0, 0.5);
      for (const x of [-0.75, 0.75]) {
        block(g, mat("#e9ebee", 0.6), 0.46, 0.06, 0.44, x, 0.4, 0);
        const p = person({ shirt: pick(["#1d1f24", "#3a3f48", "#12357a", "#f4f4f4"]), trousers: "#1d1f24", pose: "sit", cap: rnd() < 0.4 ? "#1d1f24" : null });
        p.position.set(x, -0.05, 0.02); g.add(p);
      }
    } else {                                                /* two standing: security, officials or media */
      const look = [["#1d1f24", "#ff8a1e"], ["#12357a", null], ["#f4f4f4", null], ["#1d1f24", STAFF]][kind];
      for (const x of [-0.35, 0.35]) {
        const p = person({ shirt: look[0], trousers: "#1d1f24", vest: look[1], pose: rnd() < 0.35 ? "hands" : "stand", cap: rnd() < 0.3 ? "#1d1f24" : null });
        p.position.x = x; p.rotation.y = (x > 0 ? -1 : 1) * (0.3 + rnd() * 0.5); g.add(p);
      }
    }
    place(g, a + (rnd() - 0.5) * 0.01, 79.5 + (rnd() - 0.5) * 0.8);
  }); });
  placed.forEach((f) => f());

  /* merge everything that stands still into one mesh under root */
  function merge(root, skipPeople) {
    root.updateMatrixWorld(true);
    const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const geos = [], kill = [];
    root.traverse((o) => {
      if (!o.isMesh || o.userData.keep) return;
      for (let p = o; p && p !== root; p = p.parent) if (p.userData.live || (skipPeople && p.userData.people)) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.deleteAttribute("uv");
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, o.matrixWorld));
      const c = o.material.color, n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      geos.push(g); kill.push(o);
    });
    for (const o of kill) o.removeFromParent();
    if (!geos.length) return null;
    const mesh = new THREE.Mesh(mergeGeometries(geos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    for (const g of geos) g.dispose();
    root.add(mesh);
    return mesh;
  }
  dugoutProps(dugouts.map((d) => d.group), { FLOOR, STEP });
  group.updateMatrixWorld(true);
  for (const d of dugouts) merge(d.people, false);        /* each squad its own mesh, so it can be hidden */
  merge(group, true);
  group.traverse((o) => { if (o.isMesh) o.castShadow = false; });

  function update(time) {
    /* the spidercam drifts over the square on its four cables */
    spider.position.set(Math.sin(time * 0.07) * 22, 23 + Math.sin(time * 0.11) * 4, 10 + Math.cos(time * 0.05) * 20);
    const cp = cableGeo.attributes.position.array;
    anchors.forEach((a, k) => { cp.set([a.x, a.y, a.z, spider.position.x, spider.position.y, spider.position.z], k * 6); });
    if (anchors.length) cableGeo.attributes.position.needsUpdate = true;
    /* the rail camera tracks along its 16 m of rail */
    const s = Math.sin(time * 0.13) * 7;
    dolly.position.set(Math.sin(railA) * RAIL_R + Math.cos(railA) * s, 0.1, Math.cos(railA) * RAIL_R - Math.sin(railA) * s);
    dolly.lookAt(0, 0.1, 10);
    /* shuttle runs along the boundary and back, a breather at each end */
    const base = DUGOUT_ANGLES[warmSide] + (warmSide ? 0.17 : -0.17);
    for (const { w, phase, lane } of warm) {
      const t = (time * 0.2 + phase) % 2;
      const k = Math.min(1, Math.max(0, (t < 1 ? t : 2 - t) * 1.25 - 0.125));
      const e = k * k * (3 - 2 * k);
      const a = base + (e - 0.5) * 0.14;
      const moving = k > 0 && k < 1;
      w.position.set(Math.sin(a) * lane, moving ? Math.abs(Math.sin(time * 9 + phase * 7)) * 0.06 : 0, Math.cos(a) * lane);
      /* face along the run (the tangent), or the middle while resting */
      w.rotation.y = moving ? a + (t < 1 ? Math.PI / 2 : -Math.PI / 2) : a + Math.PI;
    }
  }
  return {
    group, update,
    dugouts: dugouts.map((d) => ({ group: d.group, seatsFront, seatsBack })),
    /* the real players sit in dugout i: hide its stand-ins; the reserves warm up by the other one.
       both: the fielding side's real reserves sit in the other dugout, so its stand-ins go too */
    setBattingDugout(i, both = false) {
      dugouts.forEach((d, k) => { d.people.visible = k !== i && !both; });
      warmSide = i == null ? 1 : 1 - i;
    }
  };
}

/* Floodlight beams: under lights at dusk and night you see the light in the
   air, a soft cone from each lamp head down over the field, and a glare
   round the head itself. Additive and depth-write off, so they only ever
   brighten; the cone fades along its length and towards its silhouette
   edges, so there is no hard outline. Medium graphics and up (quality.beams). */
function floodBeams(heads) {
  const group = new THREE.Group();
  group.name = "floodBeams";
  const uniforms = { uStrength: { value: 0 } };
  const coneMat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float uStrength; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float along = vUv.y * vUv.y * smoothstep(1.0, 0.95, vUv.y);   /* bright near the lamps, gone by the end */
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.3); /* soft at the silhouette */
        gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * uStrength * along * edge, 1.0);
      }`
  });
  const glow = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(255,255,250,1)"); r.addColorStop(0.18, "rgba(255,250,235,0.55)"); r.addColorStop(0.5, "rgba(255,240,215,0.12)"); r.addColorStop(1, "rgba(255,240,215,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const glareMat = new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false });
  const down = new THREE.Vector3(0, -1, 0);
  for (const h of heads) {
    /* aimed a little short of the middle, the way the heads tilt at the square */
    const aim = new THREE.Vector3(h.x * 0.15, 0, h.z * 0.15);
    /* the shaft reaches about halfway, then is lost in the air: drawn to the
       grass, the camera stood inside a cone and the whole picture washed out */
    const dir = aim.clone().sub(h), len = dir.length() * 0.55;
    const geo = new THREE.CylinderGeometry(4, 15, len, 24, 1, true).translate(0, -len / 2, 0);
    const cone = new THREE.Mesh(geo, coneMat);
    cone.position.copy(h);
    cone.quaternion.setFromUnitVectors(down, dir.normalize());
    cone.renderOrder = 2;
    const glare = new THREE.Sprite(glareMat);
    glare.position.copy(h);
    glare.scale.setScalar(46);
    glare.renderOrder = 3;
    group.add(cone, glare);
  }
  group.visible = false;
  /* k: how far the floodlights are on, 0 to 1 */
  function set(k) {
    group.visible = k > 0.03;
    uniforms.uStrength.value = 1.1 * k;
    glareMat.opacity = 0.9 * k;
  }
  return { group, set };
}

/* Time of day. Each look sets the sky, fog, fill, sun and floodlights.
   `sun` is the direction the light comes from (from the sun's target).
   At night the "sun" stands in for the floodlights' combined key, so the
   players still throw a shadow. The afternoon look is the ground as built. */
const LOOKS = {
  morning: {
    top: "#6a9ad2", horizon: "#f1dcc2", below: "#d8d2c8",
    fog: "#e4e1d8", fogNear: 70, fogFar: 640,
    skyFill: "#d6e1f2", groundFill: "#4a5c38", fill: 1.15,
    sun: [44, 20, 18], sunColour: "#ffd9ab", sunIntensity: 4.0,
    exposure: 1.0, heads: 0.8, floods: 0
  },
  afternoon: {
    top: "#4f8fd8", horizon: "#d8e7f5", below: "#c9d7e6",
    fog: "#cfdceb", fogNear: 105, fogFar: 880,
    skyFill: "#dbe9ff", groundFill: "#4a6b3a", fill: 1.15,
    sun: [-28, 46, 12], sunColour: "#fff4e2", sunIntensity: 2.6,
    exposure: 1.0, heads: 0.8, floods: 0
  },
  evening: {
    top: "#40619f", horizon: "#ffbb7a", below: "#d4977a",
    fog: "#e6b48c", fogNear: 90, fogFar: 760,
    skyFill: "#e6dccd", groundFill: "#46553a", fill: 1.1,
    sun: [-50, 15, -14], sunColour: "#ffbf80", sunIntensity: 3.8,
    exposure: 1.0, heads: 2.2, floods: 0.35
  },
  night: {
    top: "#03060f", horizon: "#16213a", below: "#0c1019",
    fog: "#0d1322", fogNear: 220, fogFar: 900,
    skyFill: "#3c4d6e", groundFill: "#1c2a1a", fill: 0.3,
    sun: [-12, 52, 10], sunColour: "#eef3ff", sunIntensity: 1.0,
    exposure: 1.1, heads: 3.2, floods: 1
  }
};
/* hour -> look. Between two keys the looks blend. */
const DAY_KEYS = [[0, "night"], [5.5, "night"], [7.5, "morning"], [9.5, "morning"], [11.5, "afternoon"], [15.5, "afternoon"], [17.4, "evening"], [18.4, "evening"], [19.7, "night"], [24, "night"]];
function lookPair(hours) {
  const h = ((hours % 24) + 24) % 24;
  for (let i = 1; i < DAY_KEYS.length; i++) {
    const [h1, b] = DAY_KEYS[i], [h0, a] = DAY_KEYS[i - 1];
    if (h <= h1) {
      const t = h1 === h0 ? 0 : (h - h0) / (h1 - h0);
      return [LOOKS[a], LOOKS[b], t * t * (3 - 2 * t)];        /* smoothstep */
    }
  }
  return [LOOKS.night, LOOKS.night, 0];
}

/* Sky reflections: what the players, bat and ball see around them, so the
   helmet shell, the grille and the bat's face can look glossy and take on
   the ground's light at each time of day. A small stand-in of the view from
   the middle (the sky dome itself, sharing its colours, a dark band of stands
   round the horizon, the grass below and, under lights, the lamp heads) is
   drawn into a cube at the graphics level's size and blurred for each
   roughness (PMREM). The result goes in scene.userData.reflections, where
   rig.js picks it up for each player and prop as they are drawn; nothing
   else in the ground uses it, so the stadium looks as before.
   Off on the Very low and Low graphics levels. */
function skyReflections(renderer, quality, scene, sky, bowl, hemi) {
  const off = { update() {} };
  if (!quality.reflections || !renderer.capabilities.isWebGL2) return off;
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(sky.mesh.geometry, sky.mesh.material));
  /* the stands: from the horizon up to about 22 degrees, the top of the roof seen from the pitch */
  const standMat = new THREE.MeshBasicMaterial({ color: "#3a4250", side: THREE.BackSide, fog: false });
  const stands = new THREE.Mesh(new THREE.CylinderGeometry(200, 200, 80, 32, 1, true), standMat);
  stands.position.y = 40 - 1.5;
  const groundMat = new THREE.MeshBasicMaterial({ color: "#4a6b3a", fog: false });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 32), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.5;
  env.add(stands, ground);
  /* the lamp heads, bright enough to glint on the helmet under lights */
  const lampMat = new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false, toneMapped: false });
  const lamps = (bowl.lampHeads || []).map((p) => {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(9, 8, 6), lampMat);
    lamp.position.set(p.x, p.y - 1.5, p.z).normalize().multiplyScalar(180);
    env.add(lamp);
    return lamp;
  });
  const cube = new THREE.WebGLCubeRenderTarget(quality.envSize, { type: THREE.HalfFloatType });
  const camera = new THREE.CubeCamera(1, 1000, cube);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let target = null, lastHours = null, lastFloods = null;
  const night = new THREE.Color("#5a6272");
  /* how strongly they show: enough for a sheen, not a second light on the players */
  const reflection = { map: null, intensity: 0.7 };
  function update(hours = 14, floods = 0) {
    if (lastHours !== null && Math.abs(hours - lastHours) < 0.1 && Math.abs(floods - lastFloods) < 0.02) return;
    lastHours = hours; lastFloods = floods;
    /* stands in the haze's colour, darker; lit a little by the floodlights at night */
    standMat.color.copy(scene.fog.color).multiplyScalar(0.38).lerp(night, 0.5 * floods);
    groundMat.color.copy(hemi.groundColor).multiplyScalar(0.55 * hemi.intensity).lerp(new THREE.Color("#3f7a34"), 0.35 * floods);
    lampMat.color.setScalar(10 * floods);
    lamps.forEach((l) => { l.visible = floods > 0.05; });
    camera.update(renderer, env);
    target = pmrem.fromCubemap(cube.texture, target);
    reflection.map = target.texture;
    scene.userData.reflections = reflection;
  }
  /* -1: the first setTimeOfDay always redraws, whatever its hour (the weather may have greyed the sky) */
  update(-1, 0);
  return { update };
}

/* what grounds.js needs from here to paint its stands and screens */
const KIT = { canvasTexture, noise, seatTexture, screenTexture, lampTexture, ribbonTexture };

/* labels.venue: a CWC27 ground (grounds.js); without one, the WCC Arena */
export function buildWorld(renderer, quality, labels = {}) {
  const design = GROUNDS[labels.venue] || null;
  /* labels.weather: cloud greys the sky and softens the sun; haze pulls the fog in */
  const air = { overcast: { cloud: 1, haze: 0.7 }, humid: { cloud: 0.35, haze: 0.55 } }[labels.weather] || null;
  if (design) labels = { ...labels, spider: design.spider || false, quiet: !!design.quiet };
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#cfdceb", 220, 700);
  const sky = skyDome();
  scene.add(sky.mesh);

  /* Lights: soft sky fill plus a low sun for shape and shadows. */
  const hemi = new THREE.HemisphereLight("#dbe9ff", "#4a6b3a", 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff4e2", 2.6);
  sun.position.set(-28, 46, 18);
  sun.target.position.set(0, 0, 6);
  if (quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
    const cam = sun.shadow.camera;
    cam.left = -9; cam.right = 9; cam.top = 16; cam.bottom = -16; cam.near = 10; cam.far = 110;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
  }
  scene.add(sun, sun.target);

  /* Outfield */
  const grass = groundTexture(BOWL.inner + 0.5);
  const grain = grassGrain();
  grain.repeat.set((BOWL.inner + 0.5) * 2 / 1.5, (BOWL.inner + 0.5) * 2 / 1.5);
  const field = new THREE.Mesh(new THREE.CircleGeometry(BOWL.inner + 0.5, quality.segments), new THREE.MeshStandardMaterial({ map: grass, bumpMap: grain, bumpScale: 0.6, roughness: 0.95 }));
  if (design && design.grass) field.material.color.set(design.grass);
  field.rotation.x = -Math.PI / 2;
  field.receiveShadow = true;
  scene.add(field);

  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 23.12), new THREE.MeshStandardMaterial({ map: pitchTexture(labels.pitch), roughness: labels.pitch === "hard" ? 0.78 : 0.92 }));
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, 0.01, PITCH.length / 2);
  pitch.receiveShadow = true;
  scene.add(pitch);

  /* the boundary: one slim padded cushion, printed in sponsor blocks, its
     inner edge on the line (about 18 cm high and 30 cm across) */
  const cushionTex = canvasTexture(1024, 32, (ctx, w, h) => {
    const fills = ["#12357a", "#f2c230", "#15945e", "#e6e9ef", "#c8102e"];
    for (let i = 0; i < 20; i++) { ctx.fillStyle = fills[i % fills.length]; ctx.fillRect((i * w) / 20, 0, w / 20, h); }
    ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.font = "bold 20px Arial"; ctx.textBaseline = "middle";
    for (let i = 0; i < 20; i++) if (i % 5 !== 3) ctx.fillText("WCC", (i * w) / 20 + 12, h / 2);
  }, [12, 1]);
  const R = PITCH.boundary + 0.15;
  const cushion = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(R + 0.15, 0), new THREE.Vector2(R + 0.07, 0.18), new THREE.Vector2(R - 0.07, 0.18), new THREE.Vector2(R - 0.15, 0)], quality.segments * 2),
    new THREE.MeshStandardMaterial({ map: cushionTex, roughness: 0.7, side: THREE.DoubleSide }));
  scene.add(cushion);
  const life = boundaryLife(quality, labels);
  scene.add(life.group);
  /* Advertising boards just beyond the rope */
  const boards = new THREE.Mesh(new THREE.CylinderGeometry(PITCH.boundary + 4, PITCH.boundary + 4, 0.9, quality.segments, 1, true),
    new THREE.MeshStandardMaterial({ map: canvasTexture(1024, 64, (ctx, w, h) => {
      const fills = ["#12357a", "#15945e", "#0f1c33", "#e6e9ef"];
      for (let i = 0; i < 16; i++) { ctx.fillStyle = fills[i % fills.length]; ctx.fillRect((i * w) / 16, 0, w / 16, h); }
      ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.font = "bold 30px Arial"; ctx.textBaseline = "middle";
      /* labels.boards: a ground's own sponsors (Story Mode's invented brands), else the game's name */
      const ads = Array.isArray(labels.boards) && labels.boards.length ? labels.boards.map((t) => String(t).toUpperCase()) : null;
      for (let i = 0; i < 16; i++) if (ads || i % 4 !== 3) ctx.fillText(ads ? ads[i % ads.length] : "WORLD CRICKET CHAMPS", (i * w) / 16 + 4, h / 2, w / 16 - 8);
    }, [-4, 1]), side: THREE.BackSide, roughness: 0.7 }));
  boards.position.y = 0.45;
  /* a training ground has no advertising boards */
  if (!(design && design.boards === false)) scene.add(boards);
  /* behind the boards: a darker, worn apron up to the stands, and a plain low wall at their
     foot (the adverts are on the boards; a second ring of them looked doubled) */
  const apron = new THREE.Mesh(new THREE.RingGeometry(PITCH.boundary + 4.2, BOWL.inner + 0.4, quality.segments, 1),
    new THREE.MeshStandardMaterial({ color: (design && design.apron) || "#3a7232", roughness: 0.95 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.02;
  apron.receiveShadow = true;
  scene.add(apron);
  const led = new THREE.Mesh(new THREE.CylinderGeometry(BOWL.inner - 0.8, BOWL.inner - 0.8, 1.0, quality.segments * 2, 1, true),
    new THREE.MeshStandardMaterial({ color: "#1b2433", roughness: 0.85, side: THREE.BackSide }));
  led.position.y = 0.5;
  /* a small ground has a white picket fence at the foot of its banks instead */
  if (design && design.fence === "picket") {
    const pickets = canvasTexture(256, 64, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#f4f4ef";
      for (let x = 0; x < w; x += 16) { ctx.fillRect(x + 3, 8, 9, h - 8); ctx.beginPath(); ctx.moveTo(x + 3, 9); ctx.lineTo(x + 7.5, 1); ctx.lineTo(x + 12, 9); ctx.fill(); }
      ctx.fillRect(0, 18, w, 5); ctx.fillRect(0, h - 18, w, 5);
    }, [Math.round(Math.PI * 2 * (BOWL.inner - 0.8) / 4), 1]);
    led.material = new THREE.MeshStandardMaterial({ map: pickets, transparent: true, alphaTest: 0.5, roughness: 0.7, side: THREE.DoubleSide });
    led.scale.y = 1.1;
    led.position.y = 0.55;
  }
  scene.add(led);
  /* the boards are LED: every few seconds the adverts step round a panel */
  const boardTex = boards.material.map;
  boards.material.emissive = new THREE.Color("#ffffff");
  boards.material.emissiveMap = boardTex;
  boards.material.emissiveIntensity = 0.45;
  let boardStep = -1;
  function update(time, dt) {
    bowl.update(time, dt);
    life.update(time);
    const step = Math.floor(time / 6);
    if (step !== boardStep) { boardStep = step; boardTex.offset.x = (step % 16) / 16; }
  }

  const bowl = design ? buildGround(design, quality, labels, KIT) : stadium(quality, labels);
  scene.add(bowl.group);

  const stumpMat = new THREE.MeshStandardMaterial({ color: "#f3efe6", roughness: 0.5 });
  const bailMat = new THREE.MeshStandardMaterial({ color: "#f0d84a", roughness: 0.5 });
  const strikerStumps = makeStumps(0, stumpMat, bailMat);
  const bowlerStumps = makeStumps(PITCH.length, stumpMat, bailMat);
  scene.add(strikerStumps.group, bowlerStumps.group);

  const reflections = skyReflections(renderer, quality, scene, sky, bowl, hemi);

  /* Time of day. Nothing changes until the first call, so a ground that
     never calls this looks as built (afternoon). The floodlight beams are
     added on the first call: lights added later make every material
     recompile, so it happens once, before play. */
  let baseExposure = null, floods = null, beams = null;
  const ca = new THREE.Color(), cb = new THREE.Color(), cc = new THREE.Color();
  const da = new THREE.Vector3(), db = new THREE.Vector3();
  const mixColour = (out, a, b, t) => out.copy(ca.set(a)).lerp(cb.set(b), t);
  const mix = (a, b, t) => a + (b - a) * t;
  function setTimeOfDay(hours) {
    if (baseExposure === null) {
      baseExposure = renderer.toneMappingExposure;
      if (quality.beams) { beams = floodBeams(bowl.allHeads || bowl.lampHeads); scene.add(beams.group); }
      floods = bowl.lampHeads.map((p) => {
        /* decay 0: the beam's strength does not fall off over the 160 m throw */
        const beam = new THREE.SpotLight("#f2f6ff", 0, 0, 0.5, 0.6, 0);
        beam.position.copy(p);
        beam.target.position.set(0, 0, 10);
        scene.add(beam, beam.target);
        return beam;
      });
    }
    const [a, b, t] = lookPair(hours);
    const grey = (c) => { if (air) { const hsl = c.getHSL({}); c.setHSL(hsl.h, hsl.s * (1 - 0.8 * air.cloud), hsl.l + (0.62 - hsl.l) * 0.35 * air.cloud * Math.min(1, hsl.l * 3)); } return c; };
    sky.paint(grey(mixColour(new THREE.Color(), a.top, b.top, t)), grey(mixColour(new THREE.Color(), a.horizon, b.horizon, t)), grey(mixColour(new THREE.Color(), a.below, b.below, t)));
    grey(mixColour(scene.fog.color, a.fog, b.fog, t));
    /* air: hazy by the sea (below 1), clear at altitude (above 1) */
    const thin = ((design && design.air) || 1) * (air ? air.haze : 1);
    scene.fog.near = mix(a.fogNear, b.fogNear, t) * thin;
    scene.fog.far = mix(a.fogFar, b.fogFar, t) * thin;
    mixColour(hemi.color, a.skyFill, b.skyFill, t);
    mixColour(hemi.groundColor, a.groundFill, b.groundFill, t);
    hemi.intensity = mix(a.fill, b.fill, t);
    /* sun: blend the directions, keep its distance from the target */
    const dir = da.fromArray(a.sun).normalize().lerp(db.fromArray(b.sun).normalize(), t).normalize();
    sun.position.copy(sun.target.position).addScaledVector(dir, 55.2);
    mixColour(sun.color, a.sunColour, b.sunColour, t);
    sun.intensity = mix(a.sunIntensity, b.sunIntensity, t) * (air ? 1 - 0.6 * air.cloud : 1);
    if (air) hemi.intensity *= 1 + 0.15 * air.cloud;
    renderer.toneMappingExposure = baseExposure * mix(a.exposure, b.exposure, t);
    bowl.headMat.emissiveIntensity = mix(a.heads, b.heads, t);
    const beam = mix(a.floods, b.floods, t) * 0.3;
    for (const f of floods) f.intensity = beam;
    if (bowl.setNight) bowl.setNight(mix(a.floods, b.floods, t));
    if (beams) beams.set(mix(a.floods, b.floods, t));
    reflections.update(hours, mix(a.floods, b.floods, t));
  }

  /* change the strip's condition (a new match, or a new pitch) */
  function setPitchLook(kind) {
    const old = pitch.material.map;
    pitch.material.map = pitchTexture(kind);
    pitch.material.roughness = kind === "hard" ? 0.78 : 0.92;
    pitch.material.needsUpdate = true;
    if (old) old.dispose();
  }
  return { scene, sun, crowd: bowl.crowd, strikerStumps, bowlerStumps, update, cheer: bowl.cheer, setTimeOfDay, setScreens: bowl.setScreens, setPitchLook,
    dugouts: life.dugouts, setBattingDugout: life.setBattingDugout };
}

/* The ball, its ground shadow and a short trail.
   opts.white: the white ball of one-day and T20 cricket (red for Tests).
   The ball is the model built from the user's ball model (assets/props/ball.glb,
   see tools/blender/import_props.py); until it has loaded, a textured sphere.
   setRead(kind, d) shows what the delivery is doing, the way a batter reads it:
   the seam's angle and spin in the hand and in the air (upright for a seam-up
   ball, angled to the slips or to fine leg for swing, scrambled and rolling
   for a cutter, tumbling for a slower ball, spinning for a spinner). The
   trail is always whitish red; BALL_READ is the read's colour key. */
export const BALL_READ = {
  seam: "#ffffff", out: "#ffb547", in: "#5cc8ff", offcut: "#d68cff", legcut: "#d68cff",
  slower: "#9dffb4", off: "#8dffc0", leg: "#ffe27a", arm: "#ffffff"
};
export function buildBall(scene, opts = {}) {
  const white = !!opts.white;
  const LEATHER = white ? { color: "#f2f1ea", emissive: "#2a2a26", seam: "#6f7d72" } : { color: "#c8102e", emissive: "#5a0010", seam: "#f3e7d0" };
  /* Leather with a raised seam and two rows of stitching round the middle. */
  const leather = canvasTexture(256, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (white) { grad.addColorStop(0, "#dcdbd3"); grad.addColorStop(0.5, "#f4f3ec"); grad.addColorStop(1, "#dcdbd3"); }
    else { grad.addColorStop(0, "#9e0b22"); grad.addColorStop(0.5, "#c8102e"); grad.addColorStop(1, "#9e0b22"); }
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = LEATHER.seam; ctx.fillRect(0, h / 2 - 3, w, 6);
    ctx.fillStyle = white ? "#4b574d" : "#7a0818"; ctx.fillRect(0, h / 2 - 1, w, 2);
    ctx.fillStyle = white ? "#56645a" : "#fff4dc";
    for (let x = 0; x < w; x += 6) { ctx.fillRect(x, h / 2 - 8, 3, 2); ctx.fillRect(x + 3, h / 2 + 6, 3, 2); }
  });
  const ball = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(PITCH.ballRadius, 24, 16),           /* regulation size (it was drawn 1.45 times too big) */
    new THREE.MeshStandardMaterial({ map: leather, roughness: 0.32, emissive: LEATHER.emissive, emissiveIntensity: 0.25 })
  );
  /* the sphere's seam runs round its equator (normal +y); the model's seam normal is +x */
  sphere.rotation.z = -Math.PI / 2;
  sphere.castShadow = true;
  reflectSky(sphere);
  ball.add(sphere);
  gltfLoader.loadAsync(new URL("../assets/props/ball.glb", import.meta.url).href + ASSET_V).then((gltf) => {
    let src = null;
    gltf.scene.traverse((o) => { if (!src && o.isMesh) src = o; });
    if (!src) return;
    /* split the palette-mapped model into leather and seam by its UVs (palette
       cells: the ball's is column 6, the seam's column 7) */
    const g = src.geometry.index ? src.geometry.toNonIndexed() : src.geometry.clone();
    const uv = g.attributes.uv, n = g.attributes.position.count / 3;
    const order = [[], []];
    for (let t = 0; t < n; t++) order[uv && uv.getX(t * 3) > 0.875 ? 1 : 0].push(t);
    /* read through the attribute, not its raw array: the compressed model
       (meshopt, KHR_mesh_quantization) stores normalized integers, and
       copying those raw made the ball kilometres wide and invisible */
    const GET = ["getX", "getY", "getZ", "getW"];
    const remap = (attr) => {
      const out = new Float32Array(attr.count * attr.itemSize);
      let k = 0;
      for (const list of order) for (const t of list) for (let j = 0; j < 3; j++, k++) for (let c = 0; c < attr.itemSize; c++) out[k * attr.itemSize + c] = attr[GET[c]](t * 3 + j);
      return new THREE.BufferAttribute(out, attr.itemSize);
    };
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", remap(g.attributes.position));
    geo.setAttribute("normal", remap(g.attributes.normal));
    geo.addGroup(0, order[0].length * 3, 0);
    geo.addGroup(order[0].length * 3, order[1].length * 3, 1);
    src.updateWorldMatrix(true, false);
    geo.applyMatrix4(src.matrixWorld);
    const mats = [
      new THREE.MeshStandardMaterial({ color: LEATHER.color, roughness: white ? 0.42 : 0.34, emissive: LEATHER.emissive, emissiveIntensity: 0.25 }),
      new THREE.MeshStandardMaterial({ color: LEATHER.seam, roughness: 0.6, emissive: LEATHER.seam, emissiveIntensity: 0.12 })
    ];
    const model = new THREE.Mesh(geo, mats);
    model.castShadow = true;
    reflectSky(model);
    ball.remove(sphere);
    sphere.geometry.dispose();
    ball.add(model);
  }).catch(() => { /* keep the sphere */ });
  ball.castShadow = true;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.35, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 24), new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0.85, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  /* The trail: a thin ribbon about the ball's width behind it, tapering and
     fading down its tail. Two strips crossed (one upright, one flat), so it
     has width from any camera without facing it each frame. (It was a 1-pixel
     line: WebGL draws lines one pixel wide whatever linewidth says.) Four
     vertices per point: upright pair, then flat pair. */
  const trailCount = 18, TRAIL_W = 0.07;
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(trailCount * 4 * 3), 3));
  /* colour and alpha per vertex, written into the attribute's own array
     (Float32BufferAttribute copies what it is given: colours written to the
     original never reached the screen and the trail drew black) */
  trailGeometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(trailCount * 4 * 4), 4));
  const trailColors = trailGeometry.attributes.color.array;
  const trailIndex = [];
  for (let i = 0; i < trailCount - 1; i++) {
    for (const o of [0, 2]) {
      const a = i * 4 + o, b = a + 1, c = a + 4, e = a + 5;
      trailIndex.push(a, b, e, a, e, c);
    }
  }
  trailGeometry.setIndex(trailIndex);
  const trail = new THREE.Mesh(trailGeometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  trail.frustumCulled = false;
  const trailDir = new THREE.Vector3(), trailSide = new THREE.Vector3();
  scene.add(ball, blob, marker, trail);
  /* A white ring round the ball while it is bowled, so the eye finds it at once.
     The same size on screen however far the camera is (sizeAttenuation off), and
     drawn over everything, so it shows against the sight screen and the batter. */
  const haloTex = canvasTexture(128, 128, (ctx, w) => {
    ctx.clearRect(0, 0, w, w);
    ctx.lineWidth = 12; ctx.strokeStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.arc(w / 2, w / 2, w / 2 - 12, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 7; ctx.strokeStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(w / 2, w / 2, w / 2 - 12, 0, Math.PI * 2); ctx.stroke();
  });
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false, opacity: 0.95 }));
  halo.scale.setScalar(0.006);
  halo.renderOrder = 10;
  halo.visible = false;
  ball.add(halo);
  const history = [];
  /* one trail for every ball: whitish at the ball, warming to red down its
     tail (it used to change colour with the delivery's read) */
  const TRAIL_HEAD = new THREE.Color("#ffe6e3"), TRAIL_TAIL = new THREE.Color("#e8222f");
  const tint = new THREE.Color();
  function setTrailColor() {
    for (let i = 0; i < trailCount; i++) {
      const u = i / (trailCount - 1);
      tint.copy(TRAIL_HEAD).lerp(TRAIL_TAIL, Math.min(1, Math.sqrt(u) * 1.25));
      for (let k = 0; k < 4; k++) {
        const j = (i * 4 + k) * 4;
        trailColors[j] = tint.r; trailColors[j + 1] = tint.g; trailColors[j + 2] = tint.b;
        trailColors[j + 3] = 1 - u;              /* fades out down the tail */
      }
    }
    trailGeometry.attributes.color.needsUpdate = true;
  }
  setTrailColor();

  /* ---- the seam: orientation from the read, the direction of travel and time ---- */
  const UP = new THREE.Vector3(0, 1, 0);
  const travel = new THREE.Vector3(0, 0, -1), normal = new THREE.Vector3(), side = new THREE.Vector3(), axis = new THREE.Vector3();
  const basis = new THREE.Matrix4(), qBase = new THREE.Quaternion(), qSpin = new THREE.Quaternion();
  let read = { kind: "seam", sign: 1, t0: 0 };
  function orient(t) {
    const k = read.kind;
    /* seam normal: across the line of flight, turned by the read */
    side.crossVectors(travel, UP).normalize();
    normal.copy(side);
    let spinAxis = side, rate = 7, wobble = 0;
    if (k === "out" || k === "in") {
      /* seam angled (about 22 degrees) towards where it swings: the slips or fine leg */
      normal.applyAxisAngle(UP, 0.38 * read.sign);
      spinAxis = normal; rate = 8; wobble = 0.03;
    } else if (k === "offcut" || k === "legcut") {
      /* fingers down the side: the seam tilted over, the ball rolling sideways */
      normal.applyAxisAngle(travel, 1.0 * read.sign);
      spinAxis = UP; rate = 4.5 * read.sign;
    } else if (k === "slower") {
      /* out of the back of the hand: the seam turns over and over */
      normal.applyAxisAngle(UP, 0.9);
      spinAxis = side; rate = 3.5;
    } else if (k === "off" || k === "leg") {
      /* a spinner: the seam angled to the side, the ball spinning round an axis
         along the line of flight, tipped up */
      normal.applyAxisAngle(UP, 0.7 * read.sign);
      axis.copy(travel).multiplyScalar(0.75).addScaledVector(UP, 0.45).normalize();
      spinAxis = axis; rate = 5 * read.sign;
    } else {
      /* seam up: upright, a little wobble, backspin about the seam's own axis */
      wobble = 0.08;
      spinAxis = normal; rate = 8;
    }
    if (wobble) normal.applyAxisAngle(UP, Math.sin(t * 9) * wobble);
    /* model: seam normal +x; y towards the sky as near as it can be */
    const y = UP.clone().addScaledVector(normal, -UP.dot(normal)).normalize();
    basis.makeBasis(normal, y, new THREE.Vector3().crossVectors(normal, y));
    qBase.setFromRotationMatrix(basis);
    qSpin.setFromAxisAngle(spinAxis === normal ? normal.clone() : spinAxis.clone().normalize(), 2 * Math.PI * rate * Math.max(0, t));
    ball.quaternion.copy(qSpin).multiply(qBase);
  }

  return {
    ball, blob, marker, trail, white, halo,
    setHalo(on) { halo.visible = !!on; },
    /* kind: game/ball.js readOf(); sign: which way it moves (+1 to the leg side of a right-hander) */
    setRead(kind, d = null, t0 = 0) {
      let sign = 1;
      if (d && d.aim) {
        if (kind === "out" || kind === "in") sign = d.aim.swing < 0 ? 1 : -1;
        else sign = (d.aim.opts && d.aim.opts.deviation) < 0 ? -1 : 1;
      }
      read = { kind, sign, t0 };
      /* the trail stays whitish red whatever the read */
    },
    place(p, t = null) {
      if (history.length) travel.set(p.x - history[0][0], 0, p.z - history[0][2]);
      if (travel.lengthSq() < 1e-8) travel.set(0, 0, -1); else travel.normalize();
      ball.position.set(p.x, p.y, p.z);
      if (t != null) orient(t - read.t0);
      blob.position.set(p.x, 0.015, p.z);
      const s = Math.max(0.35, 1 - p.y / 12);
      blob.scale.setScalar(s);
      blob.material.opacity = 0.35 * s;
      history.unshift([p.x, p.y, p.z]);
      if (history.length > trailCount) history.pop();
      const array = trailGeometry.attributes.position.array;
      for (let i = 0; i < trailCount; i++) {
        const h = history[Math.min(i, history.length - 1)];
        const n = history[Math.min(i + 1, history.length - 1)], q = history[Math.max(0, Math.min(i, history.length - 1) - 1)];
        /* across the flight, flat: square to the way it travels here */
        trailDir.set(q[0] - n[0], 0, q[2] - n[2]);
        if (trailDir.lengthSq() < 1e-8) trailDir.set(0, 0, -1);
        trailSide.set(-trailDir.z, 0, trailDir.x).normalize();
        const w = TRAIL_W * 0.5 * (1 - 0.7 * i / (trailCount - 1));
        const o = i * 12;
        array[o] = h[0]; array[o + 1] = h[1] - w; array[o + 2] = h[2];
        array[o + 3] = h[0]; array[o + 4] = h[1] + w; array[o + 5] = h[2];
        array[o + 6] = h[0] - trailSide.x * w; array[o + 7] = h[1]; array[o + 8] = h[2] - trailSide.z * w;
        array[o + 9] = h[0] + trailSide.x * w; array[o + 10] = h[1]; array[o + 11] = h[2] + trailSide.z * w;
      }
      trailGeometry.attributes.position.needsUpdate = true;
    },
    /* in the bowler's hand: the grip shows the read, still */
    hold(p) {
      ball.position.set(p.x, p.y, p.z);
      travel.set(0, 0, -1);
      orient(0);
      blob.position.set(p.x, 0.015, p.z);
      history.length = 0;
    },
    resetTrail() { history.length = 0; },
    show(visible) { ball.visible = blob.visible = trail.visible = visible; }
  };
}
