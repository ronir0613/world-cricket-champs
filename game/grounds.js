/* ==========================================================================
   The CWC27 grounds. Each venue is a design: a list of parts set round the
   field (stands, grass banks, a pavilion, trees, floodlights, screens) and
   scenery far beyond (a mountain, hills, a city). The field itself, the rope,
   the dugouts and life round the boundary are the same everywhere (world.js);
   everything here stands outside the 88 m wall.

   Angles are in degrees round the ground: 0 is +z (the bowler's end and the
   scoreboard), 180 is -z (behind the striker, the background of the main TV
   view), 270 is -x (the dugouts and the players' gate), 90 is +x. A part's
   from/to may run past 360.

   These are made-up grounds in the spirit of each venue, not copies of the
   real buildings.
   ========================================================================== */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { WORLD_GROUNDS } from "./world-grounds.js";
import { createCrowd, crowdPlan } from "./crowd.js";

const D = Math.PI / 180;
/* Accrington red brick, weathered to a few shades */
const BRICKS = ["#a04a34", "#8e4330", "#b0583c", "#93503a", "#7f3f2e"];
const WALL_R = 88;

export const GROUNDS = {
  /* The Bullring: a steep, nearly closed bowl, the main stand two-tiered
     under a roof, a city skyline over the far stand, pale mine-dump hills */
  johannesburg: {
    seats: ["#b8312f", "#d9a400", "#1f4f9a", "#e6e9ef", "#2f8a4c"],
    land: "#8a8458", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 1.15,
    parts: [
      { type: "stand", from: 200, to: 340, tiers: [[88, 2, 104, 14], [105, 19, 121, 34]], band: "glass", fill: 0.78,
        roof: { style: "flat", r: 106, h: 43, colour: "#e9edf2" }, facade: "#b9bec6" },
      { type: "stand", from: 340, to: 460, tiers: [[88, 2, 116, 27]], fill: 0.72, facade: "#a9aeb6" },
      { type: "stand", from: 100, to: 200, tiers: [[88, 2, 116, 27]], fill: 0.7, facade: "#a9aeb6",
        roof: { style: "arc", r: 104, h: 33, rise: 3, colour: "#dfe4ea" } },
      { type: "city", from: 120, to: 175, r0: 330, r1: 470, n: 22, hMin: 30, hMax: 120, seed: 3 },
      { type: "hills", r: 400, h: 22, colour: "#b5a374", seed: 2 },
      { type: "screen", a: 180, r: 121, y: 39, w: 34, h: 17 },
      { type: "screen", a: 0, r: 120, y: 37, w: 30, h: 15, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 132, h: 82 },
    spider: [{ a: 43, r: 118, h: 40 }, { a: 137, r: 118, h: 40 }, { a: 223, r: 118, h: 40 }, { a: 318, r: 118, h: 40 }]
  },

  /* Grass banks under oaks behind the striker, a flat-topped mountain
     over them, modern stands with white roofs round the rest */
  "cape-town": {
    seats: ["#1b3f8f", "#2453a8", "#e6e9ef"],
    land: "#4f7a3c", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 1.0,
    parts: [
      { type: "bank", from: 125, to: 235, r1: 103, h1: 5, fill: 0.6 },
      { type: "trees", kind: "oak", from: 122, to: 238, r0: 107, r1: 126, n: 48, seed: 4 },
      { type: "mountain", a: 182, r: 380, width: 80, h: 150, depth: 150, table: true, peaks: [{ t: -0.92, h: 1.08, w: 0.16 }, { t: 0.95, h: 0.55, w: 0.1 }], low: "#46574f", high: "#7f8c86" },
      { type: "stand", from: 240, to: 320, tiers: [[88, 2, 100, 11], [101, 14, 112, 24]], band: "led", fill: 0.72,
        roof: { style: "arc", r: 100, h: 30, rise: 4, colour: "#f4f6f8" }, facade: "#d6dbe2" },
      { type: "stand", from: 320, to: 415, tiers: [[88, 2, 104, 12]], fill: 0.66, roof: { style: "flat", r: 96, h: 18, colour: "#eef1f5" }, facade: "#d6dbe2" },
      { type: "stand", from: 55, to: 122, tiers: [[88, 2, 102, 10]], fill: 0.62, roof: { style: "arc", r: 95, h: 16, rise: 3, colour: "#eef1f5" }, facade: "#d6dbe2" },
      { type: "trees", kind: "gum", from: 240, to: 470, r0: 125, r1: 150, n: 30, seed: 9 },
      { type: "screen", a: 140, r: 112, y: 15, w: 24, h: 12 },
      { type: "screen", a: 0, r: 108, y: 25, w: 26, h: 13, score: true }
    ],
    lights: { type: "masts", angles: [30, 100, 150, 210, 260, 330], r: 112, h: 62 },
    spider: false
  },

  /* By the sea: curved white roofs either side, palms on low banks at both
     ends, beachfront towers in the haze behind the striker */
  durban: {
    seats: ["#0f7a6e", "#11998a", "#f2c230"],
    land: "#4f8a40", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.7,
    parts: [
      { type: "stand", from: 220, to: 320, tiers: [[88, 2, 100, 11], [101, 15, 113, 26]], band: "glass", fill: 0.72,
        roof: { style: "arc", r: 99, h: 33, rise: 6, colour: "#f6f7f8" }, facade: "#e2e6ea" },
      { type: "stand", from: 40, to: 140, tiers: [[88, 2, 104, 13]], fill: 0.66, roof: { style: "arc", r: 96, h: 21, rise: 5, colour: "#f6f7f8" }, facade: "#e2e6ea" },
      { type: "bank", from: 140, to: 220, r1: 100, h1: 3, fill: 0.55 },
      { type: "bank", from: 320, to: 400, r1: 100, h1: 3, fill: 0.5 },
      { type: "trees", kind: "palm", from: 142, to: 218, r0: 101, r1: 116, n: 24, seed: 5 },
      { type: "trees", kind: "palm", from: 322, to: 398, r0: 101, r1: 116, n: 20, seed: 6 },
      { type: "city", from: 150, to: 215, r0: 330, r1: 450, n: 26, hMin: 40, hMax: 125, seed: 8 },
      { type: "screen", a: 200, r: 108, y: 16, w: 24, h: 12 },
      { type: "screen", a: 0, r: 104, y: 14, w: 24, h: 12, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 120, h: 72 },
    spider: false
  },

  /* Leafy and small: grass banks under jacarandas, an old pavilion with a
     red roof and clock, two small stands, the city beyond the trees */
  harare: {
    seats: ["#2f6b3a", "#d9a400", "#c23b2e"],
    land: "#5b7c3a", grass: "#ffffff", apron: "#3f7a35", fence: "picket", air: 1.0,
    parts: [
      { type: "pavilion", a: 270, r: 97, w: 40, floors: 2, wall: "#efe6cf", roof: "#8a3f2a", trim: "#ffffff", clock: true },
      { type: "stand", from: 250, to: 290, tiers: [[88, 1, 95, 4]], fill: 0.5, seats: ["#2f6b3a"], wall: "#2f4a2f", facade: "#d9d2bf" },
      { type: "stand", from: 60, to: 105, tiers: [[88, 1.2, 98, 7]], fill: 0.5, roof: { style: "flat", r: 92, h: 12, colour: "#d4d8dc" }, facade: "#c9c2b0" },
      { type: "stand", from: 330, to: 380, tiers: [[88, 1.2, 96, 5]], fill: 0.45, seats: ["#d9a400", "#c23b2e"], facade: "#c9c2b0" },
      { type: "bank", from: 105, to: 250, r1: 100, h1: 3.5, fill: 0.42 },
      { type: "bank", from: 290, to: 330, r1: 100, h1: 3, fill: 0.38 },
      { type: "bank", from: 20, to: 60, r1: 100, h1: 3, fill: 0.38 },
      { type: "trees", kind: "jacaranda", from: 105, to: 248, r0: 102, r1: 126, n: 52, seed: 7 },
      { type: "trees", kind: "jacaranda", from: 15, to: 62, r0: 101, r1: 118, n: 14, seed: 12 },
      { type: "trees", kind: "msasa", from: 292, to: 330, r0: 101, r1: 118, n: 12, seed: 13 },
      { type: "trees", kind: "gum", from: 240, to: 300, r0: 118, r1: 138, n: 14, seed: 14 },
      { type: "city", from: 160, to: 200, r0: 260, r1: 380, n: 10, hMin: 20, hMax: 70, seed: 15 },
      { type: "screen", a: 160, r: 104, y: 10, w: 16, h: 8 },
      { type: "screen", a: 0, r: 100, y: 9, w: 18, h: 9, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 108, h: 52 },
    spider: false
  },

  /* Dry and low: a green-roofed pavilion, an open concrete terrace, banks
     under thorn trees, red earth and far hills */
  bulawayo: {
    seats: ["#8c939d", "#9aa1aa"],
    land: "#8a6a45", grass: "#ece8c4", apron: "#6a7a3a", fence: "picket", air: 1.1,
    parts: [
      { type: "pavilion", a: 270, r: 96, w: 34, floors: 2, wall: "#e8dcc0", roof: "#3f5f3a", trim: "#f4f1e8", clock: false },
      { type: "stand", from: 252, to: 288, tiers: [[88, 1, 94, 3.5]], fill: 0.45, seats: ["#3f5f3a"], wall: "#3a3f2f", facade: "#d6ccb2" },
      { type: "stand", from: 20, to: 100, tiers: [[88, 1, 97, 6]], fill: 0.35, facade: "#b5ad9c" },
      { type: "stand", from: 120, to: 160, tiers: [[88, 1.2, 97, 6]], fill: 0.4, seats: ["#c8102e", "#d9a400"], roof: { style: "flat", r: 91, h: 11, colour: "#9aa3ad" }, facade: "#b5ad9c" },
      { type: "bank", from: 160, to: 252, r1: 99, h1: 2.5, fill: 0.3, dry: true },
      { type: "bank", from: 288, to: 380, r1: 99, h1: 2.5, fill: 0.28, dry: true },
      { type: "bank", from: 100, to: 120, r1: 99, h1: 2.5, fill: 0.28, dry: true },
      { type: "trees", kind: "msasa", from: 150, to: 255, r0: 101, r1: 122, n: 30, seed: 16 },
      { type: "trees", kind: "acacia", from: 290, to: 380, r0: 101, r1: 125, n: 22, seed: 17 },
      { type: "trees", kind: "acacia", from: 95, to: 125, r0: 101, r1: 120, n: 8, seed: 18 },
      { type: "hills", r: 420, h: 30, colour: "#8a7a5a", seed: 5 },
      { type: "screen", a: 180, r: 102, y: 9, w: 14, h: 7 },
      { type: "screen", a: 0, r: 100, y: 9, w: 16, h: 8, score: true }
    ],
    lights: { type: "masts", angles: [45, 135, 225, 315], r: 104, h: 48 },
    spider: false
  },

  /* Wide grass banks packed with picnickers at both ends, a main stand and
     a smaller one opposite, gum trees round the back, big floodlight towers */
  centurion: {
    seats: ["#c8102e", "#1d2b5a", "#e6e9ef"],
    land: "#6f8a48", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 1.1,
    parts: [
      { type: "stand", from: 245, to: 300, tiers: [[88, 2, 100, 11], [101, 14, 111, 23]], band: "glass", fill: 0.75,
        roof: { style: "flat", r: 100, h: 29, colour: "#e9edf2" }, facade: "#c9ced6" },
      { type: "stand", from: 65, to: 115, tiers: [[88, 2, 102, 11]], fill: 0.7, roof: { style: "flat", r: 95, h: 17, colour: "#e9edf2" }, facade: "#c9ced6" },
      { type: "bank", from: 115, to: 245, r1: 108, h1: 6, fill: 0.85 },
      { type: "bank", from: 300, to: 425, r1: 108, h1: 6, fill: 0.85 },
      { type: "trees", kind: "gum", from: 115, to: 245, r0: 116, r1: 136, n: 30, seed: 19 },
      { type: "trees", kind: "gum", from: 300, to: 425, r0: 116, r1: 136, n: 30, seed: 20 },
      { type: "screen", a: 165, r: 116, y: 20, w: 30, h: 15 },
      { type: "screen", a: 15, r: 114, y: 17, w: 24, h: 12, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 124, h: 78 },
    spider: false
  },

  /* A boutique ground in the highlands: a clubhouse and two small stands,
     a low bank under thorn trees, dry hills all round */
  windhoek: {
    seats: ["#0e3b7a", "#c8102e"],
    land: "#a08a62", grass: "#f0eed0", apron: "#7a8a4a", fence: "picket", air: 1.3,
    parts: [
      { type: "pavilion", a: 270, r: 96, w: 28, floors: 1, wall: "#f2ece0", roof: "#5b6770", trim: "#ffffff", clock: false },
      { type: "stand", from: 236, to: 258, tiers: [[88, 1, 95, 4.5]], fill: 0.4, roof: { style: "flat", r: 89.5, h: 8, colour: "#e3e6ea" }, facade: "#d6d0c2" },
      { type: "stand", from: 282, to: 304, tiers: [[88, 1, 95, 4.5]], fill: 0.4, roof: { style: "flat", r: 89.5, h: 8, colour: "#e3e6ea" }, facade: "#d6d0c2" },
      { type: "bank", from: 304, to: 596, r1: 96, h1: 1.8, fill: 0.22, dry: true },
      { type: "trees", kind: "acacia", from: 300, to: 600, r0: 98, r1: 135, n: 60, seed: 21 },
      { type: "hills", r: 360, h: 48, colour: "#8c7a5e", seed: 7 },
      { type: "hills", r: 520, h: 95, colour: "#9a8e7a", seed: 11 },
      { type: "screen", a: 0, r: 98, y: 6, w: 14, h: 7, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 100, h: 42 },
    spider: false
  }
};
/* The training ground: a team's own practice facility, for the Practice
   Nets (the net lanes are added by game/net-lane.js) and the practice match.
   A small open field with a low picket fence and no advertising boards, a
   single-storey clubhouse, a long low practice building with the indoor
   school, a few trees and open country. No stands, no crowd (quiet: the
   match plays no crowd sound), no floodlights. */
GROUNDS.academy = {
  seats: ["#2a3f7a"],
  land: "#5d8a43", grass: "#ffffff", apron: "#4a8038", fence: "picket", boards: false, quiet: true, air: 1.1,
  parts: [
    { type: "pavilion", a: 272, r: 95, w: 22, floors: 1, wall: "#e9e4d8", roof: "#43505c", trim: "#ffffff", clock: false },
    { type: "pavilion", a: 205, r: 104, w: 46, depth: 18, floors: 1, wall: "#cfd5db", roof: "#2f5d8a", trim: "#eef1f4", clock: false, roofH: 3 },
    { type: "trees", kind: "oak", from: 120, to: 175, r0: 96, r1: 120, n: 9, seed: 31 },
    { type: "trees", kind: "oak", from: 300, to: 345, r0: 96, r1: 116, n: 7, seed: 32 },
    { type: "trees", kind: "gum", from: 20, to: 80, r0: 110, r1: 140, n: 8, seed: 33 },
    { type: "trees", kind: "oak", from: 225, to: 255, r0: 118, r1: 140, n: 6, seed: 34 },
    { type: "hills", r: 420, h: 26, colour: "#7d8a5a", seed: 35, depth: 220 },
    { type: "screen", a: 0, r: 96, y: 3.5, w: 8, h: 4, score: true }
  ],
  lights: { type: "none" },
  spider: false
};
/* the grounds from round the world (world-grounds.js) are built the same way */
Object.assign(GROUNDS, WORLD_GROUNDS);

function rng(seed) {
  let x = (seed * 9301 + 49297) % 2147483647 || 1;
  return () => ((x = (x * 16807) % 2147483647) / 2147483647);
}
const lerp = (a, b, t) => a + (b - a) * t;
/* a triangle wave 0..1 with sharp tips: mountain peaks */
const saw = (x) => 1 - Math.abs((((x % 2) + 2) % 2) - 1);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
/* smooth value noise in 2D, layered (fbm) and ridged (sharp crests) */
function hash2(x, y) { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
function fbm(x, y, oct = 5) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { sum += amp * vnoise(x * f + i * 17.3, y * f - i * 9.1); norm += amp; f *= 2.03; amp *= 0.5; }
  return sum / norm;
}
function ridgedFbm(x, y, oct = 5) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(vnoise(x * f + i * 17.3, y * f - i * 9.1) * 2 - 1); sum += amp * n * n; norm += amp; f *= 2.07; amp *= 0.5; }
  return sum / norm;
}
const sectorSegs = (seg, from, to) => Math.max(4, Math.round(seg * (to - from) / (Math.PI * 2)));
function lathe(points, from, to, seg) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sectorSegs(seg, from, to), from, to - from);
}
function arcWall(r, y0, y1, from, to, seg) {
  return new THREE.CylinderGeometry(r, r, y1 - y0, sectorSegs(seg, from, to), 1, true, from, to - from).translate(0, (y0 + y1) / 2, 0);
}
function scaleUV(geo, su, sv = 1) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return geo;
}

/* everything plain-coloured that never moves goes into one mesh */
function solids() {
  const list = [];
  return {
    add(geo, colour) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      if (g !== geo) geo.dispose();
      if (g.attributes.uv) g.deleteAttribute("uv");
      if (!g.attributes.normal) g.computeVertexNormals();
      const c = new THREE.Color(colour), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) { col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      list.push(g);
    },
    mesh(material) {
      if (!list.length) return null;
      const m = new THREE.Mesh(mergeGeometries(list, false), material || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
      list.forEach((g) => g.dispose());
      return m;
    }
  };
}

/* A grass bank seen from the field: mown grass with people sitting on
   blankets in groups, a few umbrellas. "bob" has some of them up. */
const BLANKETS = ["#e6e9ef", "#d43c3c", "#1f5fbf", "#f2c230", "#3aa35b", "#f08a3c", "#7a1f3d"];
const SHIRTS = ["#e6e9ef", "#1f5fbf", "#2f6fd6", "#f2c230", "#f08a3c", "#d43c3c", "#3aa35b", "#1d1f24", "#ffffff", "#15945e"];
const SKIN = ["#e0b48f", "#c99a76", "#a8774f", "#7d5236", "#5e3d27"];
function bankTextures(kit, fill, dry, seed) {
  const rnd = rng(seed);
  const pick = (l) => l[(rnd() * l.length) | 0];
  const groups = [];
  for (let i = 0, n = Math.round(fill * 150); i < n; i++) {
    const g = { x: rnd() * 1024, y: 20 + rnd() * 470, blanket: rnd() < 0.7 ? pick(BLANKETS) : null, bw: 40 + rnd() * 50, umbrella: rnd() < 0.12 ? pick(BLANKETS) : null, people: [] };
    for (let k = 0, m = 1 + ((rnd() * 5) | 0); k < m; k++) g.people.push({ dx: (k - m / 2) * 11 + rnd() * 4, shirt: pick(SHIRTS), skin: pick(SKIN), hop: rnd() < 0.5, arms: rnd() < 0.25 });
    groups.push(g);
  }
  groups.sort((a, b) => a.y - b.y);
  const draw = (bob) => kit.canvasTexture(1024, 512, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, dry ? "#7f8a45" : "#4c8c3e"); grad.addColorStop(1, dry ? "#6d7a3c" : "#3d7d35");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) { ctx.fillStyle = (x / 64) % 2 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.03)"; ctx.fillRect(x, 0, 64, h); }
    kit.noise(ctx, w, h, 26000, 0.08);
    for (const g of groups) {
      if (g.blanket) { ctx.fillStyle = g.blanket; ctx.fillRect(g.x - g.bw / 2, g.y + 4, g.bw, 14); }
      if (g.umbrella) {
        ctx.fillStyle = "#3a3f48"; ctx.fillRect(g.x + g.bw / 2 - 2, g.y - 26, 2, 30);
        ctx.fillStyle = g.umbrella; ctx.beginPath(); ctx.arc(g.x + g.bw / 2 - 1, g.y - 24, 20, Math.PI, 0); ctx.fill();
      }
      for (const p of g.people) {
        const up = bob && p.hop ? 6 : 0, x = g.x + p.dx, y = g.y - up;
        ctx.fillStyle = p.shirt; ctx.fillRect(x - 4.5, y - 2, 9, 11);
        ctx.fillStyle = p.skin; ctx.beginPath(); ctx.arc(x, y - 6, 4, 0, Math.PI * 2); ctx.fill();
        if (bob && p.arms) { ctx.fillRect(x - 7, y - 14, 2.5, 11); ctx.fillRect(x + 4.5, y - 14, 2.5, 11); }
      }
    }
  }, [1, 1]);
  return [draw(false), draw(true)];
}

/* Building faces, one tile = 8 bays x 8 floors (32 m x 28 m). "office":
   pale wall (the vertex colour tints it), floor slabs, framed windows, some
   with blinds; "glass": a curtain wall with mullions and a sky reflection.
   Each has a night copy where some windows are lit. */
function facadeTextures(kit) {
  const rnd = rng(31), lit = [], blind = [];
  for (let i = 0; i < 64; i++) { lit.push(rnd() < 0.45); blind.push(rnd()); }
  const office = (night) => kit.canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = night ? "#000000" : "#f2f2f2"; ctx.fillRect(0, 0, w, h);
    if (!night) { kit.noise(ctx, w, h, 4000, 0.06); ctx.fillStyle = "rgba(0,0,0,0.10)"; for (let r = 0; r < 8; r++) ctx.fillRect(0, r * 32 + 28, w, 4); }
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const x = c * 32 + 5, y = r * 32 + 6;
      if (night) {
        if (lit[r * 8 + c]) {
          const b = blind[r * 8 + c];
          ctx.fillStyle = b < 0.35 ? "#e8a95a" : b < 0.7 ? "#f2c98a" : b < 0.88 ? "#d9d4c4" : "#9fb8d8";
          ctx.globalAlpha = 0.55 + b * 0.45; ctx.fillRect(x, y, 22, 19); ctx.globalAlpha = 1;
        }
        continue;
      }
      ctx.fillStyle = "#c9ccd0"; ctx.fillRect(x - 1.5, y - 1.5, 25, 22);                /* frame */
      const g = ctx.createLinearGradient(0, y, 0, y + 19);
      g.addColorStop(0, "#7d92a6"); g.addColorStop(1, "#3c4a58");
      ctx.fillStyle = g; ctx.fillRect(x, y, 22, 19);
      if (blind[r * 8 + c] < 0.25) { ctx.fillStyle = "#d9d4c8"; ctx.fillRect(x, y, 22, 6 + blind[r * 8 + c] * 40); }
      ctx.fillStyle = "#c9ccd0"; ctx.fillRect(x + 10, y, 2, 19);                          /* mullion */
    }
  }, [1, 1]);
  const glass = (night) => kit.canvasTexture(256, 256, (ctx, w, h) => {
    if (night) {
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (lit[(r * 8 + c + 13) % 64]) {
        const b = blind[(r * 8 + c + 13) % 64];
        ctx.fillStyle = b < 0.5 ? "#b9cde8" : "#eadcbc"; ctx.globalAlpha = 0.5 + b * 0.5;
        ctx.fillRect(c * 32 + 2, r * 32 + 3, 28, 24); ctx.globalAlpha = 1;
      }
      return;
    }
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#9fb4c6"); g.addColorStop(0.45, "#6f879c"); g.addColorStop(0.55, "#a9bccc"); g.addColorStop(1, "#5d7387");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(20,30,40,0.35)"; for (let r = 0; r < 8; r++) ctx.fillRect(0, r * 32 + 27, w, 5);
    ctx.fillStyle = "rgba(230,236,242,0.55)"; for (let c = 0; c <= 16; c++) ctx.fillRect(c * 16 - 1, 0, 2, h);
  }, [1, 1]);
  return { office: [office(false), office(true)], glass: [glass(false), glass(true)] };
}

/* the outside of a stand: wall panels, piers every bay, and a row of dark
   openings (stairs and concourse) at each level; tinted by the stand colour */
function wallTexture(kit) {
  /* the night copy: only the openings, lit warm from the concourse inside */
  const night = kit.canvasTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) {
      const g = ctx.createLinearGradient(0, 96, 0, 138);
      g.addColorStop(0, "#ffdca0"); g.addColorStop(1, "#8a6a40");
      ctx.fillStyle = g; ctx.fillRect(x + 8, 96, 48, 42);
      ctx.fillStyle = "#000"; ctx.fillRect(x + 8, 112, 48, 2);
    }
  }, [1, 1]);
  const day = kit.canvasTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#f4f4f4"; ctx.fillRect(0, 0, w, h);
    kit.noise(ctx, w, h, 5000, 0.05);
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = "rgba(0,0,0,0.16)"; ctx.fillRect(x + 6, 92, 52, 46);                 /* opening */
      ctx.fillStyle = "rgba(0,0,0,0.42)"; ctx.fillRect(x + 8, 96, 48, 42);
      ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fillRect(x + 8, 112, 48, 2);            /* rail */
      ctx.fillStyle = "rgba(0,0,0,0.12)"; ctx.fillRect(x, 0, 6, h);                         /* pier */
      ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(x + 6, 0, 2, h);
    }
    ctx.fillStyle = "rgba(0,0,0,0.12)"; ctx.fillRect(0, 40, w, 3); ctx.fillRect(0, h - 6, w, 6);
  }, [1, 1]);
  return [day, night];
}

/* aisle steps: concrete treads, darker risers, yellow nosing; one step per tile */
function stepTexture(kit) {
  return kit.canvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#9da3ab"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#6f757e"; ctx.fillRect(0, h * 0.55, w, h * 0.45);       /* riser */
    ctx.fillStyle = "#e2b93b"; ctx.fillRect(0, h * 0.5, w, 4);                /* nosing */
    kit.noise(ctx, w, h, 300, 0.12);
  }, [1, 1]);
}

/* cut stone blocks for old walls */
function stoneTexture(kit) {
  return kit.canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#e8e8e8"; ctx.fillRect(0, 0, w, h);
    const rnd = rng(5);
    for (let r = 0; r < 8; r++) for (let x = (r % 2) * -16; x < w; x += 32) {
      const v = 200 + ((rnd() * 50) | 0);
      ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`; ctx.fillRect(x + 1, r * 16 + 1, 30, 14);
    }
    kit.noise(ctx, w, h, 9000, 0.1);
    ctx.fillStyle = "rgba(60,50,40,0.18)";
    for (let i = 0; i < 14; i++) { const x = rnd() * w; ctx.fillRect(x, 0, 3 + rnd() * 6, h * (0.3 + rnd() * 0.7)); }   /* weathering streaks */
  }, [1, 1]);
}

/* the glass front of the boxes between two tiers */
function glassTexture(kit) {
  return kit.canvasTexture(1024, 64, (ctx, w, h) => {
    ctx.fillStyle = "#24303e"; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = (x / 32) % 3 ? "#3c4a5a" : "#55606c"; ctx.fillRect(x + 2, 8, 28, h - 16);
      ctx.fillStyle = "rgba(255,226,170,0.35)"; ctx.fillRect(x + 4, h - 20, 24, 6);
    }
    ctx.fillStyle = "#d9dee5"; ctx.fillRect(0, 0, w, 4); ctx.fillRect(0, h - 4, w, 4);
  }, [1, 1]);
}

/* an outer facade of arches: { wall, arch } colours */
function archTexture(kit, colours) {
  const wall = colours.wall || "#b5583a", arch = colours.arch || "#efe2c4";
  return kit.canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = wall; ctx.fillRect(0, 0, w, h);
    kit.noise(ctx, w, h, 9000, 0.08);
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = arch;                                              /* the frame of each arch */
      ctx.beginPath(); ctx.moveTo(x + 8, h); ctx.lineTo(x + 8, h * 0.45); ctx.arc(x + 32, h * 0.45, 24, Math.PI, 0); ctx.lineTo(x + 56, h); ctx.fill();
      ctx.fillStyle = "#2a1f1a";                                         /* the opening */
      ctx.beginPath(); ctx.moveTo(x + 14, h); ctx.lineTo(x + 14, h * 0.47); ctx.arc(x + 32, h * 0.47, 18, Math.PI, 0); ctx.lineTo(x + 50, h); ctx.fill();
      ctx.fillStyle = arch; ctx.fillRect(x + 20, h * 0.12, 24, 12);     /* a small window above */
    }
    ctx.fillStyle = arch; ctx.fillRect(0, 0, w, 8);
  }, [1, 1]);
}

/* Trees, one instanced pair (trunk, crown) per kind. Crowns are clusters
   of lobes, darker underneath, so they read as foliage, not balls. */
function shadeByHeight(g, dark = 0.68) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox, pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = lerp(dark, 1, (pos.getY(i) - min.y) / Math.max(1e-3, max.y - min.y));
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
function lobes(list, detail = 1) {
  const parts = list.map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, detail).translate(x, y, z).toNonIndexed());
  const g = mergeGeometries(parts);
  parts.forEach((q) => q.dispose());
  return shadeByHeight(g);
}
const BROAD = () => lobes([[0, 0.05, 0, 0.82], [0.55, -0.18, 0.25, 0.62], [-0.52, -0.12, -0.28, 0.64], [0.12, 0.42, -0.18, 0.58], [-0.25, -0.2, 0.5, 0.55], [0.3, 0.2, -0.5, 0.5]]);
function palmCrown() {
  /* drooping fronds: each rises, then bends down, in two pieces */
  const fronds = [];
  for (let k = 0; k < 11; k++) {
    const yaw = (k / 11) * Math.PI * 2 + (k % 2) * 0.2, lift = k % 3 ? 0.45 : 0.75;
    fronds.push(new THREE.BoxGeometry(1.1, 0.06, 2.6).translate(0, 0, 1.3).rotateX(-lift).rotateY(yaw));
    const tip = new THREE.BoxGeometry(0.8, 0.06, 2.4).translate(0, 0, 1.2).rotateX(0.55);
    tip.translate(0, Math.sin(lift) * 2.6, Math.cos(lift) * 2.6).rotateY(yaw);
    fronds.push(tip);
  }
  fronds.push(new THREE.SphereGeometry(0.55, 8, 6).translate(0, -0.2, 0));          /* the coconuts */
  const g = mergeGeometries(fronds.map((f) => f.toNonIndexed()));
  fronds.forEach((f) => f.dispose());
  return shadeByHeight(g, 0.6);
}
function pineCrown() {
  const tiers = [[1, 0.5, -0.22], [0.78, 0.42, 0.06], [0.55, 0.36, 0.3], [0.32, 0.28, 0.48]].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 8).translate(0, y, 0).toNonIndexed());
  const g = mergeGeometries(tiers);
  tiers.forEach((q) => q.dispose());
  return shadeByHeight(g, 0.6);
}
const TREES = {
  oak: { trunk: [0.4, 4, "#5a4632"], crown: BROAD, cs: [5.5, 4.2, 5.5], cy: 6.8, size: [0.8, 1.3], colours: ["#3f6b2f", "#4a7a35", "#355e29", "#527f3a"] },
  jacaranda: { trunk: [0.35, 3.6, "#5a4632"], crown: BROAD, cs: [5, 3.4, 5], cy: 6, size: [0.8, 1.2], colours: ["#8d6cc8", "#9b7bd4", "#7f63b8", "#a585dc", "#4d7a3a"] },
  msasa: { trunk: [0.35, 3.4, "#4d3b2a"], crown: BROAD, cs: [4.6, 3.2, 4.6], cy: 5.6, size: [0.8, 1.2], colours: ["#8a8f3a", "#b0732f", "#6f7d34", "#a3542c", "#7d8a3a"] },
  palm: { trunk: [0.28, 13, "#8a7a62"], crown: palmCrown, cs: [1, 1, 1], cy: 13, size: [0.75, 1.15], colours: ["#4b7a2e", "#5c8a36", "#3f6e2a"] },
  acacia: { trunk: [0.25, 3.2, "#4d3b2a"], crown: () => lobes([[0, 0, 0, 0.7], [0.6, -0.05, 0.2, 0.55], [-0.55, 0, -0.2, 0.55], [0.1, 0.05, -0.6, 0.5], [-0.1, -0.05, 0.6, 0.5]]).scale(1, 0.32, 1), cs: [5.2, 2.4, 5.2], cy: 3.9, size: [0.7, 1.2], colours: ["#6b7a3a", "#5a6b30", "#7a8040"] },
  gum: { trunk: [0.32, 9, "#cfc5b0"], crown: () => lobes([[0, 0, 0, 0.6], [0.3, 0.45, 0.1, 0.48], [-0.25, -0.35, -0.1, 0.5], [0.15, -0.6, 0.25, 0.4], [-0.2, 0.7, -0.15, 0.38]]), cs: [3.6, 6.5, 3.6], cy: 11, size: [0.8, 1.25], colours: ["#6e8a6a", "#5f7d5c", "#78917a"] },
  pine: { trunk: [0.3, 3, "#4a3a2c"], crown: pineCrown, cs: [2.8, 11, 2.8], cy: 8, size: [0.8, 1.35], colours: ["#2f4f35", "#38593b", "#27452f"] },
  fig: { trunk: [0.7, 4, "#5a4a3a"], crown: BROAD, cs: [8, 5, 8], cy: 7.8, size: [0.85, 1.2], colours: ["#2f5a2a", "#376632", "#2a4f26"] },
  willow: { trunk: [0.4, 3.5, "#5a4a3a"], crown: () => lobes([[0, 0.3, 0, 0.7], [0.55, -0.25, 0.2, 0.5], [-0.5, -0.3, -0.25, 0.5], [0.2, -0.35, -0.55, 0.45], [-0.25, -0.3, 0.55, 0.45]]), cs: [5, 6, 5], cy: 5.8, size: [0.8, 1.2], colours: ["#8aa84a", "#9ab85a", "#7a9a40"] },
  tea: { trunk: [0.1, 0.3, "#4a3a2c"], crown: () => shadeByHeight(new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), 0.7), cs: [1.6, 0.9, 1.6], cy: 0.7, size: [0.8, 1.2], colours: ["#3f7a34", "#4a8a3a", "#36702e"] }
};
function trees(t, group, groundAt = () => 0) {
  const T = TREES[t.kind] || TREES.oak, rnd = rng(t.seed || 1);
  const [tr, th, tc] = T.trunk;
  const trunkGeo = new THREE.CylinderGeometry(tr * 0.7, tr, th, 6).translate(0, th / 2, 0);
  const crownGeo = T.crown().scale(...T.cs).translate(0, T.cy, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: tc, roughness: 0.9 }), t.n);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.9, flatShading: true, side: t.kind === "palm" ? THREE.DoubleSide : THREE.FrontSide }), t.n);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < t.n; i++) {
    const a = lerp(t.from, t.to, (i + rnd()) / t.n) * D, r = lerp(t.r0, t.r1, rnd()), k = lerp(T.size[0], T.size[1], rnd());
    p.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    p.y = groundAt(p.x, p.z);
    if (p.y > 0) p.y -= 0.6;
    q.setFromEuler(e.set((rnd() - 0.5) * 0.06, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.06));
    s.set(k, k * lerp(0.9, 1.1, rnd()), k);
    m.compose(p, q, s);
    trunks.setMatrixAt(i, m); crowns.setMatrixAt(i, m);
    crowns.setColorAt(i, c.set(T.colours[(rnd() * T.colours.length) | 0]));
  }
  trunks.frustumCulled = crowns.frustumCulled = false;
  group.add(trunks, crowns);
}

/* A ridge far away: a mountain or a ring of hills. A grid from the foot up
   the face, over the crest and down the back, roughened by 2D noise so the
   slopes have gullies and spurs instead of stripes; coloured by height and
   steepness (grass and scrub low, rock on steep faces, snow up high).
   heightAt(t, a) gives the outline: t runs -1..1 across, a is the angle.
   o: { from, to, r, depth, heightAt, low, high, peak, snow, jagged, rough,
        rock, seed, forest: number of trees on the lower slopes } */
function ridge(o) {
  const { from, to, r, heightAt, peak } = o, depth = o.depth || 160, seed = o.seed || 1;
  const rough = o.rough ?? 1;
  const cols = Math.max(48, Math.min(560, Math.round((to - from) * r / 4.5)));
  const foot = r - peak * 1.7, back = r + depth + 80;
  const prof = [];
  /* rows close enough (a few metres) for the noise to show both ways */
  const faceRows = Math.max(16, Math.min(44, Math.round((r - foot) / 6)));
  for (let j = 0; j <= faceRows; j++) { const t = j / faceRows; prof.push([lerp(foot, r, t), lerp(t * t * (3 - 2 * t), Math.pow(t, 1.5), 0.5)]); }
  for (let j = 1; j <= 6; j++) { const t = j / 6; prof.push([lerp(r, back, t), 1 - t * t]); }
  const R = prof.length, n = (cols + 1) * R;
  const pos = new Float32Array(n * 3), idx = [];
  const fs = 1 / (o.jagged ? 85 : 120);
  /* jagged: ridged noise makes the peaks and the spurs between them */
  const detail = (x, z) => o.jagged ? 0.3 + 1.25 * ridgedFbm(x * fs + seed * 7.1, z * fs - seed * 3.3, 4) : 0.55 + 0.9 * fbm(x * fs + seed * 7.1, z * fs - seed * 3.3, 3);
  const lift = (H, k, x, z) => H * k * (1 + (detail(x, z) - 1) * rough * Math.min(1, 0.35 + k));
  for (let i = 0; i <= cols; i++) {
    const t = (i / cols) * 2 - 1, a = lerp(from, to, i / cols), H = heightAt(t, a);
    for (let j = 0; j < R; j++) {
      const [rr, k] = prof[j];
      const x = Math.sin(a) * rr, z = Math.cos(a) * rr, y = lift(H, k, x, z);
      pos.set([x, j === 0 || j === R - 1 ? -2 : y - 2, z], (i * R + j) * 3);
    }
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < R - 1; j++) {
    const a0 = i * R + j, b0 = (i + 1) * R + j;
    idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal, col = new Float32Array(n * 3);
  const cl = new THREE.Color(o.low), ch = new THREE.Color(o.high), rock = new THREE.Color(o.rock || "#6f6a62");
  const white = new THREE.Color("#f2f5f9"), c = new THREE.Color();
  const spots = [];
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1] + 2, z = pos[v * 3 + 2];
    const ny = Math.abs(nrm.getY(v)), m = fbm(x / 30, z / 30, 2);
    c.copy(cl).lerp(ch, clamp01(y / peak + (m - 0.5) * 0.35));
    /* darker patches of scrub and forest low down */
    if (y < peak * 0.6) c.multiplyScalar(lerp(1, 0.78, clamp01((m - 0.5) * 4)));
    /* bare rock on the steep faces */
    const bare = clamp01((0.82 - ny) * 3) * (o.rocky ?? 0.8);
    c.lerp(rock, bare);
    /* layered bands on the cliffs */
    if (bare > 0.2) c.multiplyScalar(lerp(1, 0.86 + 0.14 * Math.sin(y / 3.2 + m * 7), bare));
    if (o.snow) {
      const line = peak * (o.snow + (m - 0.5) * 0.18);
      if (y > line) c.lerp(white, clamp01((y - line) / (peak * 0.05)) * (ny > 0.5 ? 1 : 0.55));
    }
    col.set([c.r, c.g, c.b], v * 3);
    if (o.forest && y > 3 && y < peak * (o.treeLine ?? 0.55) && ny > 0.62) spots.push(v);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const out = new THREE.Group();
  /* the height of the ground at any point, so trees and houses can stand on it */
  out.userData.groundAt = (x, z) => {
    const rr = Math.hypot(x, z);
    if (rr <= foot || rr >= back) return 0;
    let a = Math.atan2(x, z);
    while (a < from) a += Math.PI * 2;
    while (a > from + Math.PI * 2) a -= Math.PI * 2;
    if (a > to) return 0;
    let j = 0;
    while (j < R - 2 && prof[j + 1][0] < rr) j++;
    const f = (rr - prof[j][0]) / (prof[j + 1][0] - prof[j][0]), k = lerp(prof[j][1], prof[j + 1][1], f);
    return Math.max(0, lift(heightAt(((a - from) / (to - from)) * 2 - 1, a), k, x, z) - 2);
  };
  out.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })));
  /* dark conifers dotted over the lower slopes */
  if (o.forest && spots.length) {
    const rnd = rng(seed * 13 + 5), count = Math.min(o.forest, spots.length * 3);
    const geo = shadeByHeight(mergeGeometries([new THREE.ConeGeometry(1, 2.2, 6).translate(0, 1.1, 0), new THREE.ConeGeometry(0.75, 1.6, 6).translate(0, 2.1, 0)].map((q) => q.toNonIndexed())), 0.6);
    const trees = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }), count);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), tc = new THREE.Color();
    const tone = new THREE.Color(o.forestColour || "#2e4a30");
    for (let i = 0; i < count; i++) {
      const v = spots[(rnd() * spots.length) | 0], k = lerp(2.6, 4.6, rnd());
      p.set(pos[v * 3] + (rnd() - 0.5) * 14, pos[v * 3 + 1] - 1.5, pos[v * 3 + 2] + (rnd() - 0.5) * 14);
      sc.set(k, k * lerp(1.1, 1.6, rnd()), k);
      mm.compose(p, q, sc);
      trees.setMatrixAt(i, mm);
      trees.setColorAt(i, tc.copy(tone).multiplyScalar(lerp(0.8, 1.15, rnd())));
    }
    trees.frustumCulled = false;
    out.add(trees);
  }
  return out;
}

/* haze that is thinner than the scene's fog: distant scenery seen through
   clear air (k < 1 reads the distance as shorter) */
function thinFog(mat, k) {
  mat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\n#ifdef USE_FOG\n vFogDepth *= " + k.toFixed(3) + ";\n#endif"); };
  mat.customProgramCacheKey = () => "thinfog" + k.toFixed(3);
  return mat;
}

/* A great range of snow peaks far away (the Himalaya behind Dharamsala).
   A true 2D heightfield: a row of individual summits on a connecting spine,
   each carved by ridged noise into aretes and gullies, so the skyline is a
   saw of real peaks and no outline is dragged down the faces as stripes.
   Forest low down, bare rock on the steep faces, snow above a ragged line
   that runs down the gullies, and banks of cloud along its foot.
   o: { from, to (deg), crest, h, n (summits), seed, snow, low, mid, rock, fog, clouds } */
function massif(o, kit) {
  const D = Math.PI / 180, from = o.from * D, to = o.to * D, H = o.h, crest = o.crest, seed = o.seed || 5;
  const rnd = rng(seed * 31 + 7);
  const r0 = crest - H * 1.35, r1 = Math.min(crest + H * 1.2, 1300);
  /* the summits: evenly spread with jitter, a few standing taller */
  const n = o.n || 18, peaks = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5 + (rnd() - 0.5) * 0.7) / n;
    peaks.push({ a: lerp(from, to, t), r: crest + (rnd() - 0.4) * H * 0.7, h: H * lerp(0.64, 0.92, rnd()), w: H * lerp(0.5, 0.8, rnd()) });
  }
  for (let k = 0; k < 3; k++) { const p = peaks[1 + ((rnd() * (n - 2)) | 0)]; p.h = H * lerp(0.98, 1.06, rnd()); p.w *= 1.2; }
  const amid = (from + to) / 2, angOf = (x, z) => { let a = Math.atan2(x, z); while (a < amid - Math.PI) a += Math.PI * 2; while (a > amid + Math.PI) a -= Math.PI * 2; return a; };
  const heightAt = (x, z) => {
    const rr = Math.hypot(x, z), a = angOf(x, z);
    /* fade out at both ends of the range and down to the foot */
    const ends = clamp01(Math.min(a - from, to - a) / (28 * D)), foot = clamp01((rr - r0) / (H * 0.9));
    if (ends <= 0 || foot <= 0) return 0;
    let v = H * 0.42 * Math.max(0, 1 - Math.abs(rr - crest) / (H * 1.5)) ** 1.3;
    for (const p of peaks) {
      const d = Math.hypot((a - p.a) * crest / p.w, (rr - p.r) / (p.w * 1.35));
      if (d < 1) v = Math.max(v, p.h * (1 - d) ** 1.3);
    }
    /* aretes and gullies */
    const rd = ridgedFbm(x / 115 + seed * 3.1, z / 115 - seed, 5);
    v *= 0.62 + 0.6 * rd;
    /* the lower slopes roll into wooded foothills */
    v += H * 0.08 * fbm(x / 90, z / 90, 3) * foot;
    return v * (ends * ends * (3 - 2 * ends)) * (foot * foot * (3 - 2 * foot));
  };
  const cols = Math.max(64, Math.min(620, Math.round((to - from) * crest / 6.5)));
  const rows = Math.max(30, Math.min(90, Math.round((r1 - r0) / 11)));
  const N = (cols + 1) * (rows + 1), pos = new Float32Array(N * 3), idx = [];
  for (let i = 0; i <= cols; i++) {
    const a = lerp(from, to, i / cols);
    for (let j = 0; j <= rows; j++) {
      const rr = lerp(r0, r1, j / rows), x = Math.sin(a) * rr, z = Math.cos(a) * rr;
      pos.set([x, j === rows ? -2 : heightAt(x, z) - 2, z], (i * (rows + 1) + j) * 3);
    }
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a0 = i * (rows + 1) + j, b0 = a0 + rows + 1; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal, col = new Float32Array(N * 3);
  const low = new THREE.Color(o.low || "#2c4630"), mid = new THREE.Color(o.mid || "#6b6f63"), rock = new THREE.Color(o.rock || "#4f5057");
  const snow = new THREE.Color("#f4f7fb"), shade = new THREE.Color("#c9d6e6"), c = new THREE.Color();
  const top = H * 1.06;
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1] + 2, z = pos[v * 3 + 2], ny = Math.abs(nrm.getY(v));
    const m = fbm(x / 26, z / 26, 3), streak = fbm(x / 9 + 40, z / 60, 2);
    /* forest low, grey-green scrub and scree higher */
    c.copy(low).lerp(mid, clamp01((y / top - 0.18) * 3 + (m - 0.5) * 0.6));
    c.multiplyScalar(lerp(0.82, 1.08, m));
    const bare = clamp01((0.8 - ny) * 2.6);
    c.lerp(rock, bare * clamp01(y / (top * 0.25)));
    /* snow: a ragged line, lower down the gullies, thin on the steepest rock */
    const line = top * ((o.snow ?? 0.5) + (m - 0.5) * 0.22 - (streak - 0.5) * 0.25);
    if (y > line) {
      const cover = clamp01((y - line) / (top * 0.04)) * (ny > 0.62 ? 1 : ny > 0.42 ? 0.75 : 0.25 + 0.3 * streak);
      c.lerp(ny > 0.5 ? snow : shade, cover);
    }
    col.set([c.r, c.g, c.b], v * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const out = new THREE.Group();
  out.add(new THREE.Mesh(g, thinFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), o.fog ?? 0.42)));
  out.userData.groundAt = (x, z) => { const rr = Math.hypot(x, z); return rr > r0 && rr < r1 ? Math.max(0, heightAt(x, z) - 2) : 0; };
  /* banks of cloud lying along the foot of the range */
  if (o.clouds) {
    const tex = kit.canvasTexture(256, 96, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      const r = rng(seed + 90);
      for (let i = 0; i < 26; i++) {
        const cx = lerp(w * 0.12, w * 0.88, r()), cy = lerp(h * 0.45, h * 0.7, r()), rad = lerp(14, 34, r());
        const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        gr.addColorStop(0, "rgba(255,255,255,0.3)"); gr.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
      }
    }, [1, 1]);
    const mat = thinFog(new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, emissive: "#ffffff", emissiveIntensity: 0.15, side: THREE.DoubleSide }), (o.fog ?? 0.42) * 1.3);
    for (let i = 0; i < o.clouds; i++) {
      const a = lerp(from + 35 * D, to - 35 * D, (i + rnd()) / o.clouds), rr = crest - H * lerp(0.35, 0.6, rnd());
      const w = H * lerp(1.0, 1.6, rnd()), y = H * lerp(0.4, 0.55, rnd());
      const q = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.38), mat);
      q.position.set(Math.sin(a) * rr, y, Math.cos(a) * rr);
      q.lookAt(0, y, 0);
      q.renderOrder = 2;
      out.add(q);
    }
  }
  return out;
}

export function buildGround(design, quality, labels, kit) {
  const group = new THREE.Group();
  const seg = quality.segments * 2;
  const solid = solids();
  const crowd = [];             /* { mat, tex: [still, bob] } */
  /* the 3D crowd (crowd.js): at Medium graphics and up it takes over the stands' people */
  const fans = createCrowd(quality, { teamColors: labels.teamColors, teamNames: labels.teamNames, seed: 31 });
  const glow = [];              /* materials that light up after dark */
  const steel = new THREE.MeshStandardMaterial({ color: "#a7afba", roughness: 0.45, metalness: 0.6 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#1b2330", roughness: 0.9 });
  /* roof sheeting: ribs across it every 8 m, panel seams, and a band of
     translucent sheeting along the front edge (v = 0 is the front) */
  const roofTex = kit.canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(170,195,215,0.55)"; ctx.fillRect(0, 0, w, h * 0.22);
    ctx.fillStyle = "rgba(0,0,0,0.07)"; for (let y = h * 0.22; y < h; y += 14) ctx.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = "rgba(0,0,0,0.22)"; ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillRect(x + 4, 0, 2, h);
    }
    ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(0, 0, w, 3);
  }, [1, 1]);
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  const roofMats = new Map();
  const roofMat = (colour) => {
    if (!roofMats.has(colour)) roofMats.set(colour, new THREE.MeshStandardMaterial({ color: colour, map: roofTex, emissive: "#59616d", emissiveIntensity: 0.6, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide }));
    return roofMats.get(colour);
  };
  /* the outside walls of the stands, one material per colour */
  const [backTex, backNight] = wallTexture(kit), backMats = new Map();
  const backMat = (colour) => {
    if (!backMats.has(colour)) {
      const mat = new THREE.MeshStandardMaterial({ map: backTex, color: colour, emissive: "#ffffff", emissiveMap: backNight, emissiveIntensity: 0, roughness: 0.85, side: THREE.DoubleSide });
      backMats.set(colour, mat);
      glow.push({ mat, day: 0, night: 0.9 });
    }
    return backMats.get(colour);
  };
  const stepMat = new THREE.MeshStandardMaterial({ map: stepTexture(kit), roughness: 0.9, side: THREE.DoubleSide });
  const stairs = [];             /* aisle geometry, merged into one mesh at the end */
  const lit = solids();          /* windows that glow after dark */
  const beacons = [];            /* red lights on the tallest roofs */
  const stoneTex = stoneTexture(kit);
  /* crowd textures, shared by stands with a similar rake: rows in buckets */
  const crowdCache = new Map();
  const crowdTex = (rows, seats, fill) => {
    const bucket = rows < 10 ? 8 : rows < 17 ? 14 : rows < 25 ? 20 : 30;
    const key = bucket + "|" + seats.join() + "|" + Math.round(fill * 10);
    if (!crowdCache.has(key)) crowdCache.set(key, [false, true].map((bob) => kit.seatTexture({ rows: bucket, cols: 72, seat: seats, seatAlt: seats[0], fill, seed: 11 + bucket, bob, repeat: [1, 1] })));
    return crowdCache.get(key);
  };
  const bankCache = new Map();
  const bankTex = (fill, dry) => {
    const key = Math.round(fill * 10) + (dry ? "d" : "g");
    if (!bankCache.has(key)) bankCache.set(key, bankTextures(kit, fill, dry, 40 + bankCache.size));
    return bankCache.get(key);
  };

  /* the land round the ground, out to the fog */
  /* mottled, not one flat colour: patches of lighter and darker ground */
  const landTex = kit.canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#f6f6f6"; ctx.fillRect(0, 0, w, h);
    const rnd = rng(77);
    for (let i = 0; i < 220; i++) {
      const x = rnd() * w, y = rnd() * h, r = 14 + rnd() * 70, dark = rnd() < 0.55;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, dark ? "rgba(0,0,0,0.09)" : "rgba(255,255,255,0.12)"); g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g; ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    kit.noise(ctx, w, h, 14000, 0.08);
  }, [36, 36]);
  const land = new THREE.Mesh(new THREE.RingGeometry(WALL_R + 0.3, 1200, 96, 1).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: design.land || "#5b7c3a", map: landTex }));
  land.position.y = -0.05;
  group.add(land);

  /* Staircases up each tier: over the aisle the crowd texture leaves at
     every tile seam, and one halfway between. A handrail up the middle; in
     the deeper tiers, a tunnel mouth (vomitory) between the aisles. */
  function aisles(from, to, r0, h0, r1, h1, rows, tiles) {
    const n = Math.max(1, Math.round(tiles)), span = to - from, len = Math.hypot(r1 - r0, h1 - h0);
    const up = new THREE.Vector2(r1 - r0, h1 - h0).normalize();
    for (let i = 0; i <= n * 2; i++) {
      const a = from + (span * i) / (n * 2);
      /* skip the very ends: the stand's end walls are there */
      if (i === 0 || i === n * 2) continue;
      const half = 1.25;
      const pos = [], uv = [];
      for (const [r, y, v] of [[r0, h0, 0], [r1, h1, rows]]) {
        const lift = 0.07, rr = r - up.y * lift, yy = y + up.x * lift;   /* just above the seats */
        const da = half / rr;
        pos.push(Math.sin(a - da) * rr, yy, Math.cos(a - da) * rr, Math.sin(a + da) * rr, yy, Math.cos(a + da) * rr);
        uv.push(0, v, 1, v);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex([0, 1, 2, 1, 3, 2]);
      g.computeVertexNormals();
      stairs.push(g);
      /* handrail on short posts, a metre up the middle of the steps */
      const rail = new THREE.CylinderGeometry(0.05, 0.05, len, 4).rotateZ(-Math.atan2(r1 - r0, h1 - h0)).rotateY(-Math.PI / 2)
        .translate(0, (h0 + h1) / 2 + 1, (r0 + r1) / 2).rotateY(a);
      solid.add(rail, "#c9ced6");
      for (let k = 0; k <= Math.floor(len / 6); k++) {
        const t = Math.min(1, (k * 6 + 1) / len), r = lerp(r0, r1, t), y = lerp(h0, h1, t);
        solid.add(new THREE.CylinderGeometry(0.04, 0.04, 1, 4).translate(Math.sin(a) * r, y + 0.5, Math.cos(a) * r), "#c9ced6");
      }
      /* a tunnel mouth halfway between this aisle and the last, in deep tiers */
      if (rows >= 14 && i % 2 === 1) {
        const am = a - span / (n * 4), t0 = 0.3, t1 = 0.42;
        const ra = lerp(r0, r1, t0), ya = lerp(h0, h1, t0), rb = lerp(r0, r1, t1), yb = lerp(h0, h1, t1), hw = 1.7;
        const M = new THREE.Matrix4().makeRotationY(am);
        const local = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(M);
        /* the dark opening, a level floor at the front row's height, and two side walls */
        const quad = (p, colour) => {
          const g2 = new THREE.BufferGeometry().setFromPoints(p);
          g2.setIndex([0, 1, 2, 0, 2, 3]); g2.computeVertexNormals(); solid.add(g2, colour);
        };
        quad([local(-hw, ya, ra), local(hw, ya, ra), local(hw, yb + 0.4, rb), local(-hw, yb + 0.4, rb)].map((v, k) => k < 2 ? v : v), "#101318");
        quad([local(-hw, ya + 0.02, ra), local(hw, ya + 0.02, ra), local(hw, ya + 0.02, ra - 0.4), local(-hw, ya + 0.02, ra - 0.4)], "#9da3ab");
        for (const x of [-hw - 0.15, hw + 0.15]) {
          const wall = new THREE.BoxGeometry(0.3, 1.1, Math.hypot(rb - ra, yb - ya) + 0.6).rotateX(-Math.atan2(yb - ya, rb - ra))
            .translate(x, (ya + yb) / 2 + 0.55, (ra + rb) / 2).applyMatrix4(M);
          solid.add(wall, "#b9bec6");
        }
        solid.add(new THREE.BoxGeometry(hw * 2 + 0.6, 0.12, 0.12).translate(0, ya + 1.05, ra - 0.1).applyMatrix4(M), "#c9ced6");
      }
    }
  }

  function stand(s) {
    const from = s.from * D, to = s.to * D, T = s.tiers;
    const seats = s.seats || design.seats || ["#1f4f9a"];
    const facade = s.facade || "#c9ced6";
    const outline = [];
    T.forEach(([r0, h0, r1, h1], k) => {
      const base = k ? T[k - 1][3] : 0;
      /* the seats */
      const rows = Math.max(6, Math.round(Math.hypot(r1 - r0, h1 - h0) / 0.85));
      const detail = crowdPlan(quality.crowd, k);
      const pair = crowdTex(rows, seats, detail ? 0 : s.fill ?? 0.65);
      const mat = new THREE.MeshStandardMaterial({ map: pair[0], roughness: 0.92, side: THREE.DoubleSide });
      const geo = scaleUV(lathe([[r0, h0], [r1, h1]], from, to, seg), Math.max(1, Math.round((to - from) * (r0 + r1) / 2 / 37.5)));
      group.add(new THREE.Mesh(geo, mat));
      if (detail) {
        /* clear of the aisles (aisles() below), the tunnel mouths in deep tiers and the stand's ends */
        const n = Math.max(1, Math.round((to - from) * (r0 + r1) / 2 / 37.5)), step = (to - from) / (n * 2);
        fans.tier({ r0, h0, r1, h1, from, to, rows, fill: s.fill ?? 0.65, detail, clear: (a, t, y, r) => {
          const i = (a - from) / step, near = Math.round(i), gap = Math.abs(i - near) * step * r;
          if (near > 0 && near < n * 2 && gap < 1.45) return true;
          if ((a - from) * r < 0.7 || (to - a) * r < 0.7) return true;
          if (rows >= 14 && t > 0.27 && t < 0.45) {
            const m = Math.floor(i), am = from + (m + 0.5) * step;
            if (m % 2 === 0 && m + 1 < n * 2 && Math.abs(a - am) * r < 2.0) return true;
          }
          return false;
        } });
      } else crowd.push({ mat, tex: pair });
      aisles(from, to, r0, h0, r1, h1, rows, (to - from) * (r0 + r1) / 2 / 37.5);
      /* the wall under the front row, or the band between two tiers */
      if (k && s.band) {
        const tex = s.band === "led" ? kit.ribbonTexture(labels.title || "WORLD CRICKET CHAMPS") : glassTexture(kit);
        tex.repeat.set(1, 1);
        const band = scaleUV(arcWall(r0 - 0.05, base, h0, from, to, seg), -Math.max(1, Math.round((to - from) * r0 / (s.band === "led" ? 60 : 30))));
        const m = new THREE.MeshStandardMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: s.band === "led" ? 0.55 : 0.25, roughness: 0.4, side: THREE.DoubleSide });
        group.add(new THREE.Mesh(band, m));
        if (s.band === "glass") glow.push({ mat: m, day: 0.25, night: 0.9 });
      } else if (h0 - base > 0.15) {
        solid.add(arcWall(r0, base, h0, from, to, seg), k ? facade : (s.wall || "#14223a"));
      }
      /* the concourse between two tiers */
      if (k && r0 - T[k - 1][2] > 0.4) solid.add(lathe([[T[k - 1][2], base], [r0, base]], from, to, seg), "#8c939d");
      outline.push([r0, h0], [r1, h1]);
    });
    const last = T[T.length - 1], rBack = last[2] + 0.6;
    let top = last[3] + 1.3;
    if (s.roof) {
      const R = s.roof, rb = rBack + 1.5, hf = R.h, hb = R.style === "arc" ? R.h - 1 : R.h - 3;
      const pts = R.style === "arc"
        ? [...Array(9)].map((_, i) => { const t = i / 8; return [lerp(R.r, rb, t), lerp(hf, hb, t) + (R.rise ?? 4) * Math.sin(Math.PI * t)]; })
        : [[R.r, hf], [rb, hb]];
      if (R.wave) {
        /* a wavy membrane: the front edge rises into a crest over each bay
           and dips between them, the swell fading towards the back */
        const n = Math.max(48, sectorSegs(seg * 2, from, to)), bays = Math.max(2, Math.round((to - from) * R.r / (R.bay || 22)));
        const pos = [], idx = [], uvs = [], reps = Math.max(1, Math.round((to - from) * R.r / 32));
        for (let i = 0; i <= n; i++) {
          const a = lerp(from, to, i / n), swell = 0.5 - 0.5 * Math.cos((i / n) * bays * Math.PI * 2);
          for (let j = 0; j <= 8; j++) {
            const t = j / 8, r = lerp(R.r, rb, t);
            const y = lerp(hf, hb, t) + (R.rise ?? 3) * Math.sin(Math.PI * t) + R.wave * swell * (1 - t * 0.75);
            pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
            uvs.push((i / n) * reps, t);
          }
        }
        for (let i = 0; i < n; i++) for (let j = 0; j < 8; j++) { const a0 = i * 9 + j, b0 = a0 + 9; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
        group.add(new THREE.Mesh(g, roofMat(R.colour || "#f6f7f8")));
        /* masts at the dips, ties down to the crest */
        for (let k = 0; k <= bays; k++) {
          const a = lerp(from, to, k / bays), r = (R.r + rb) / 2;
          solid.add(new THREE.CylinderGeometry(0.25, 0.35, R.wave + 9, 6).translate(Math.sin(a) * r, hf + (R.wave + 9) / 2, Math.cos(a) * r), "#c9ced6");
        }
      } else if (R.style === "gable") {
        /* a row of pitched roofs, each ridge running back from the field,
           gable ends in a line along the front: a hill-station stand */
        const bays = Math.max(2, Math.round((to - from) * R.r / (R.bay || 12))), gh = R.pitch || 3.2;
        const pos = [], uvs = [];
        const P = (r, a, y) => [Math.sin(a) * r, y, Math.cos(a) * r];
        const quad = (A, B, C, Dd) => { pos.push(...A, ...B, ...C, ...A, ...C, ...Dd); uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); };
        for (let k = 0; k < bays; k++) {
          const a0 = lerp(from, to, k / bays), a1 = lerp(from, to, (k + 1) / bays), am = (a0 + a1) / 2;
          const FL = P(R.r, a0, hf), FR = P(R.r, a1, hf), FT = P(R.r - 0.6, am, hf + gh), BL = P(rb, a0, hb), BR = P(rb, a1, hb), BT = P(rb, am, hb + gh);
          quad(FL, FT, BT, BL); quad(FT, FR, BR, BT);
          const tri = new THREE.BufferGeometry();
          tri.setAttribute("position", new THREE.Float32BufferAttribute([...P(R.r + 0.05, a1, hf), ...P(R.r + 0.05, a0, hf), ...P(R.r - 0.55, am, hf + gh)], 3));
          tri.computeVertexNormals();
          solid.add(tri, R.gableColour || "#f1ece2");
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2)); g.computeVertexNormals();
        group.add(new THREE.Mesh(g, roofMat(R.colour || "#a8322a")));
        solid.add(arcWall(R.r, hf - 1.2, hf + 0.05, from, to, seg), R.gableColour || "#f1ece2");    /* fascia */
      } else {
        group.add(new THREE.Mesh(scaleUV(lathe(pts, from, to, seg), Math.max(1, Math.round((to - from) * R.r / 32))), roofMat(R.colour || "#eef1f5")));
        solid.add(arcWall(R.r, hf - 1.6, hf + 0.2, from, to, seg), "#d9dee5");                 /* fascia */
      }
      /* a tented roof: a row of white peaks along the stand, each on its mast */
      if (R.tents) {
        const n = Math.max(2, Math.round((to - from) * (R.r + rb) / 2 / 15)), rm = (R.r + rb) / 2;
        for (let i = 0; i < n; i++) {
          const a = lerp(from, to, (i + 0.5) / n);
          group.add(new THREE.Mesh(new THREE.ConeGeometry(7.2, R.tents, 4, 1, true).rotateY(Math.PI / 4 - a).translate(Math.sin(a) * rm, (hf + hb) / 2 + R.tents / 2 - 0.2, Math.cos(a) * rm), roofMat(R.colour || "#ffffff")));
          solid.add(new THREE.CylinderGeometry(0.15, 0.15, 4, 5).translate(Math.sin(a) * rm, (hf + hb) / 2 + R.tents + 1.6, Math.cos(a) * rm), "#a7afba");
        }
      }
      /* columns behind the top row hold the roof up */
      const n = Math.max(2, Math.round((to - from) * rBack / 16));
      for (let i = 0; i <= n; i++) {
        const a = lerp(from, to, i / n);
        solid.add(new THREE.CylinderGeometry(0.4, 0.4, hb - top + 0.5, 6).translate(Math.sin(a) * (rBack - 0.4), (hb + top) / 2, Math.cos(a) * (rBack - 0.4)), "#a7afba");
      }
      top = hb;
    }
    /* back wall, and the two ends of the stand */
    if (s.arches) {
      /* an arched brick facade round the outside */
      const tex = archTexture(kit, s.arches);
      group.add(new THREE.Mesh(scaleUV(arcWall(rBack, 0, last[3] + 1.3, from, to, seg), Math.max(1, Math.round((to - from) * rBack / 40))), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide })));
    } else {
      const H = last[3] + 1.3;
      group.add(new THREE.Mesh(scaleUV(arcWall(rBack, 0, H, from, to, seg), Math.max(1, Math.round((to - from) * rBack / 16)), Math.max(1, Math.round(H / 10))), backMat(s.back || "#7a808a")));
    }
    const shape = new THREE.Shape([new THREE.Vector2(T[0][0], 0), ...outline.map(([r, y]) => new THREE.Vector2(r, y)), new THREE.Vector2(rBack, top), new THREE.Vector2(rBack, 0)]);
    for (const a of [from, to]) solid.add(new THREE.ShapeGeometry(shape).rotateY(a - Math.PI / 2), facade);
  }

  function bank(b) {
    const from = b.from * D, to = b.to * D;
    const pair = bankTex(b.fill ?? 0.4, b.dry);
    const mat = new THREE.MeshStandardMaterial({ map: pair[0], roughness: 0.95, side: THREE.DoubleSide });
    group.add(new THREE.Mesh(scaleUV(lathe([[WALL_R + 0.1, 0.2], [b.r1, b.h1]], from, to, seg), Math.max(1, Math.round((to - from) * (WALL_R + b.r1) / 2 / 40))), mat));
    crowd.push({ mat, tex: pair });
    const grass = b.dry ? "#6f7a3e" : "#3f7d36";
    solid.add(lathe([[b.r1, b.h1], [b.r1 + 6, b.h1], [b.r1 + 6 + b.h1 * 1.6, 0]], from, to, seg), grass);
  }

  function pavilion(p) {
    const a = p.a * D, F = p.floors || 2, W = p.w || 36, DP = p.depth || 14, FH = 4.2, H = F * FH, RH = p.roofH || 5;
    const place = new THREE.Matrix4().makeRotationY(a + Math.PI).setPosition(Math.sin(a) * p.r, 0, Math.cos(a) * p.r);
    const m = new THREE.Matrix4(), e = new THREE.Euler();
    const put = (geo, colour, x, y, z, rx = 0, ry = 0, rz = 0) => { geo.applyMatrix4(m.makeRotationFromEuler(e.set(rx, ry, rz)).setPosition(x, y, z)); geo.applyMatrix4(place); solid.add(geo, colour); };
    const box = (w, h, d, colour, x, y, z) => put(new THREE.BoxGeometry(w, h, d), colour, x, y + h / 2, z);
    box(W + 0.6, 0.9, DP + 0.6, "#8a8178", 0, 0, -DP / 2);
    box(W, H, DP, p.wall, 0, 0, -DP / 2);
    for (let f = 0; f < F; f++) {
      for (let x = -W / 2 + 2.6; x <= W / 2 - 2.4; x += 3.4) {
        const g = new THREE.BoxGeometry(1.8, 2.5, 0.2);
        g.applyMatrix4(m.makeRotationFromEuler(e.set(0, 0, 0)).setPosition(x, f * FH + 1.0 + 1.25, 0.05)); g.applyMatrix4(place);
        lit.add(g, "#2c3440");
      }
      if (f) { box(W, 0.3, 2.8, p.trim, 0, f * FH - 0.3, 1.4); box(W, 1.0, 0.1, p.trim, 0, f * FH, 2.75); }
    }
    for (let x = -W / 2 + 0.3; x <= W / 2; x += W / Math.round(W / 5)) box(0.35, F > 1 ? FH - 0.3 : FH, 0.35, p.trim, x, 0, 2.6);
    if (F === 1) box(W, 0.3, 3, p.roof, 0, FH, 1.5);                                       /* verandah */
    /* pitched roof: two slopes and the gable ends */
    const hd = DP / 2 + 1.2, slope = Math.hypot(hd, RH), tilt = Math.atan2(RH, hd);
    put(new THREE.BoxGeometry(W + 2, 0.35, slope), p.roof, 0, H + RH / 2, -DP / 2 + hd / 2, tilt);
    put(new THREE.BoxGeometry(W + 2, 0.35, slope), p.roof, 0, H + RH / 2, -DP / 2 - hd / 2, -tilt);
    for (const x of [-W / 2, W / 2]) put(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-DP / 2, 0), new THREE.Vector2(DP / 2, 0), new THREE.Vector2(0, RH)])), p.wall, x, H, -DP / 2, 0, Math.PI / 2);
    /* gables: steep little roofs facing the field along the front slope, hill style */
    if (p.gables) {
      const gw = Math.min(7, W / p.gables - 1.2), gh = RH * 1.15, gd = hd + 0.6, L = Math.hypot(gw / 2 + 0.5, gh), ang = Math.atan2(gh, gw / 2 + 0.5);
      for (let i = 0; i < p.gables; i++) {
        const x = lerp(-W / 2 + W / p.gables / 2, W / 2 - W / p.gables / 2, p.gables > 1 ? i / (p.gables - 1) : 0.5);
        const tri = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-gw / 2, 0), new THREE.Vector2(gw / 2, 0), new THREE.Vector2(0, gh)]), { depth: gd, bevelEnabled: false });
        put(tri, p.wall, x, H, 1.2 - gd);
        put(new THREE.BoxGeometry(L, 0.3, gd + 0.5), p.roof, x - (gw / 2 + 0.5) / 2, H + gh / 2, 1.2 - gd / 2 + 0.25, 0, 0, ang);
        put(new THREE.BoxGeometry(L, 0.3, gd + 0.5), p.roof, x + (gw / 2 + 0.5) / 2, H + gh / 2, 1.2 - gd / 2 + 0.25, 0, 0, -ang);
        /* a round window in the gable, lit after dark */
        const win = new THREE.CircleGeometry(gw * 0.13, 16);
        win.applyMatrix4(m.makeRotationFromEuler(e.set(0, 0, 0)).setPosition(x, H + gh * 0.38, 1.25)); win.applyMatrix4(place);
        lit.add(win, "#2c3440");
      }
    }
    if (p.clock) {
      const cz = -1.5;
      box(5, 6, 5, p.wall, 0, H + RH - 2, cz - 2.5);
      put(new THREE.ConeGeometry(4, 4, 4), p.roof, 0, H + RH + 6, cz - 2.5, 0, Math.PI / 4);
      put(new THREE.CircleGeometry(1.5, 20), "#ffffff", 0, H + RH + 1.3, cz + 0.06);
      box(0.15, 1.1, 0.05, "#1d1f24", 0, H + RH + 1.3, cz + 0.1);
      put(new THREE.BoxGeometry(0.8, 0.15, 0.05), "#1d1f24", 0.35, H + RH + 1.3, cz + 0.1);
    }
  }

  /* A skyline: offices with windows and glass towers, with parapets, plant
     on the roofs, setbacks and masts on the tall ones. kind "houses": low
     houses with pitched roofs instead. Textured geometry goes into two
     merged meshes (office, glass); roofs and the rest into solid. */
  let facades = null;
  function city(c) {
    const rnd = rng(c.seed || 3), office = [], glassy = [];
    const tints = ["#d9dbdf", "#cfc6b8", "#e6e1d6", "#b9c1ca", "#efe9dd", "#c4ccd4", "#d8c3a8"];
    const houseTints = ["#efe6d4", "#e9dcc4", "#f4f1ea", "#dfe6e9", "#ead7c0", "#cfd8c8"];
    const roofTints = ["#9a3f2c", "#7d3324", "#5b6168", "#45505a", "#a65a3a"];
    const tinted = (g, colour) => {
      const t = new THREE.Color(colour), n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([t.r, t.g, t.b], i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(col, 3));
      return g;
    };
    /* a box with its windows tiled to scale, placed and turned */
    const block = (w, h, d, y0, place, list, colour) => {
      const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
      /* side faces: u along the face, v up it; caps left blank */
      const uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const nx = nrm.getX(i), nz = nrm.getZ(i), along = Math.abs(nx) > 0.5 ? pos.getZ(i) : pos.getX(i);
        if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, 0.02, 0.02); else uv.setXY(i, (along + 100) / 32 * (nx < 0 || nz < 0 ? -1 : 1), (pos.getY(i) + h / 2 + y0) / 28);
      }
      g.translate(0, y0 + h / 2 - 1, 0).applyMatrix4(place);
      list.push(tinted(g, colour));
    };
    const m = new THREE.Matrix4();
    for (let k = 0; k < c.n; k++) {
      const a = lerp(c.from, c.to, rnd()) * D, rr = lerp(c.r0, c.r1, rnd()), turn = a + (rnd() - 0.5) * 0.4;
      const gx = Math.sin(a) * rr, gz = Math.cos(a) * rr, gy = groundAt(gx, gz);
      m.makeRotationY(turn).setPosition(gx, gy > 0 ? gy - 1.2 : 0, gz);
      const box = (w, h, d, y, colour) => solid.add(new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2 - 1, 0).applyMatrix4(m), colour);
      /* Lancashire mill-town streets: long rows of joined two-storey brick
         houses under slate, chimney stacks along the ridge; most rows run
         round the ground, some lead away from it */
      if (c.kind === "terraces") {
        const len = 24 + rnd() * 42, d = 9, h = 6.4, rh = 2.4;
        m.makeRotationY(rnd() < 0.65 ? a : a + Math.PI / 2).setPosition(gx, gy > 0 ? gy - 1.2 : 0, gz);
        block(len, h, d, 0, m, office, BRICKS[(rnd() * BRICKS.length) | 0]);
        const tri = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.4, 0), new THREE.Vector2(d / 2 + 0.4, 0), new THREE.Vector2(0, rh)]);
        solid.add(new THREE.ExtrudeGeometry(tri, { depth: len + 0.4, bevelEnabled: false }).translate(0, h - 1, -(len + 0.4) / 2).rotateY(Math.PI / 2).applyMatrix4(m), rnd() < 0.8 ? "#4b5158" : "#5a5f63");
        for (let x = -len / 2 + 2.6; x < len / 2 - 1; x += 5.2) solid.add(new THREE.BoxGeometry(0.9, 1.6, 1.4).translate(x, h + rh - 1.5, 0).applyMatrix4(m), "#7a4030");
        continue;
      }
      if (c.kind === "houses") {
        const w = 7 + rnd() * 6, d = 7 + rnd() * 4, h = rnd() < 0.6 ? 3.6 : 6.6, rh = 2.2 + rnd() * 1.4;
        block(w, h, d, 0, m, office, houseTints[(rnd() * houseTints.length) | 0]);
        const tri = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.5, 0), new THREE.Vector2(d / 2 + 0.5, 0), new THREE.Vector2(0, rh)]);
        solid.add(new THREE.ExtrudeGeometry(tri, { depth: w + 0.8, bevelEnabled: false }).translate(0, h - 1, -(w + 0.8) / 2).rotateY(Math.PI / 2).applyMatrix4(m), roofTints[(rnd() * roofTints.length) | 0]);
        continue;
      }
      const w = 12 + rnd() * 20, d = 12 + rnd() * 16, h = c.hMin + Math.pow(rnd(), 1.6) * (c.hMax - c.hMin);
      const isGlass = h > 45 && rnd() < 0.55, list = isGlass ? glassy : office;
      const tint = isGlass ? ["#ffffff", "#e6eef5", "#dfe7df", "#f2ece2"][(rnd() * 4) | 0] : tints[(rnd() * tints.length) | 0];
      block(w, h, d, 0, m, list, tint);
      let top = h;
      /* a setback tower on some of the tall ones */
      if (h > 60 && rnd() < 0.5) { const h2 = h * (0.2 + rnd() * 0.25); block(w * 0.62, h2, d * 0.62, h, m, list, tint); top = h + h2; box(w * 0.66, 1, d * 0.66, top, "#8a9099"); }
      else box(w + 0.5, 1.1, d + 0.5, h, isGlass ? "#7d8792" : "#a9a49a");                 /* parapet */
      if (!isGlass || rnd() < 0.5) box(w * (0.2 + rnd() * 0.2), 2.6, d * 0.25, top, "#8d939a");   /* plant on the roof */
      if (top > 90 && rnd() < 0.6) {
        solid.add(new THREE.CylinderGeometry(0.25, 0.4, 14, 5).translate(0, top + 6, 0).applyMatrix4(m), "#9aa1a8");
        beacons.push(new THREE.Vector3(0, top + 13.5, 0).applyMatrix4(m));
      } else if (top > 70) beacons.push(new THREE.Vector3(w * 0.4, top + 1.2, d * 0.4).applyMatrix4(m), new THREE.Vector3(-w * 0.4, top + 1.2, -d * 0.4).applyMatrix4(m));
    }
    if (!facades) facades = facadeTextures(kit);
    for (const [list, [day, night], rough, metal] of [[office, facades.office, 0.85, 0], [glassy, facades.glass, 0.3, 0.35]]) {
      if (!list.length) continue;
      for (const t of [day, night]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      const mat = new THREE.MeshStandardMaterial({ map: day, vertexColors: true, emissive: "#ffffff", emissiveMap: night, emissiveIntensity: 0, roughness: rough, metalness: metal });
      group.add(new THREE.Mesh(mergeGeometries(list), mat));
      list.forEach((g) => g.dispose());
      glow.push({ mat, day: 0, night: 0.9 });
    }
  }

  /* big screens and scoreboards, on legs; faces swap for review messages */
  const faces = [];
  function screen(s) {
    const tex = s.score
      ? kit.screenTexture(labels.board || [["WORLD CRICKET CHAMPS", 70, "#ffffff", 0.22], ["0 / 0", 150, "#ffffff", 0.52], ["OVERS 0.0", 46, "#ffffff", 0.93]])
      : kit.screenTexture([["WORLD CRICKET CHAMPS", 64, "#ffffff", 0.28], [labels.title || "CWC27", 92, "#f2c230", 0.55], ["LIVE", 46, "#ffffff", 0.93]]);
    const frame = new THREE.Group();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshStandardMaterial({ map: tex, emissive: "#ffffff", emissiveMap: tex, emissiveIntensity: 0.7, roughness: 0.4 }));
    face.position.z = 0.8;
    faces.push({ face, home: tex, shown: null });
    frame.add(new THREE.Mesh(new THREE.BoxGeometry(s.w + 2, s.h + 2, 1.5), darkMat), face);
    /* legs: false for a screen that sits on a roof edge */
    const legH = s.legs === false ? 0 : s.y - s.h / 2 - 1;
    if (legH > 0.5) for (const x of [-s.w * 0.3, s.w * 0.3]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1, legH, 1), steel);
      leg.position.set(x, -s.h / 2 - 1 - legH / 2, -0.4);
      frame.add(leg);
    }
    const a = s.a * D;
    frame.position.set(Math.sin(a) * s.r, s.y, Math.cos(a) * s.r);
    frame.lookAt(0, s.y, 0);
    group.add(frame);
  }

  /* the sea or a lake, flat to the horizon */
  let waterTex = null;
  function water(w) {
    if (!waterTex) waterTex = kit.canvasTexture(512, 512, (ctx, W, H) => {
      ctx.fillStyle = "#eeeeee"; ctx.fillRect(0, 0, W, H);
      const rnd = rng(9);
      for (let i = 0; i < 900; i++) {
        const x = rnd() * W, y = rnd() * H, len = 8 + rnd() * 40, light = rnd() < 0.5;
        ctx.fillStyle = light ? "rgba(255,255,255,0.55)" : "rgba(0,20,40,0.16)";
        ctx.fillRect(x, y, len, 1.5);
      }
    }, [1, 1]);
    const mat = new THREE.MeshStandardMaterial({ color: w.colour || "#2f6f96", map: waterTex, roughness: 0.15, metalness: 0.3, side: THREE.DoubleSide });
    const from = w.from * D, to = w.to * D;
    group.add(new THREE.Mesh(scaleUV(lathe([[w.r0, 0.12], [w.r1, 0.12]], from, to, 96), Math.max(1, Math.round((to - from) * w.r0 / 25)), Math.round((w.r1 - w.r0) / 25)), mat));
    /* a sandy or stony shore along the near edge */
    if (w.shore !== false) solid.add(lathe([[w.r0 - 12, 0.06], [w.r0 + 1.5, 0.14]], from, to, 96), w.shore || "#d8c8a2");
  }

  /* a landmark beyond the stands: a church spire, a lighthouse, a minaret,
     a clock tower. { a, r, w, h, colour, shape: square | round,
     cap: spire | dome | lamp | clock | flat, capColour, band } */
  function tower(t) {
    const a = t.a * D, x = Math.sin(a) * t.r, z = Math.cos(a) * t.r, w = t.w || 6, h = t.h;
    const round = t.shape === "round", capC = t.capColour || "#5b6770";
    solid.add((round ? new THREE.CylinderGeometry(w * 0.42, w * 0.5, h, 14) : new THREE.BoxGeometry(w, h, w)).translate(x, h / 2, z), t.colour || "#d8cfbd");
    if (t.band) solid.add(new THREE.CylinderGeometry(w * 0.47, w * 0.48, h * 0.18, 14).translate(x, h * 0.55, z), t.band);
    if (t.cap === "spire") solid.add(new THREE.ConeGeometry(w * (round ? 0.5 : 0.72), w * 2.6, round ? 12 : 4).rotateY(round ? 0 : Math.PI / 4).translate(x, h + w * 1.3, z), capC);
    else if (t.cap === "dome") solid.add(new THREE.SphereGeometry(w * 0.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, h, z), capC);
    else if (t.cap === "lamp") {
      const glass = new THREE.MeshStandardMaterial({ color: "#fff3c4", emissive: "#ffd36b", emissiveIntensity: 0.3, roughness: 0.2 });
      group.add(new THREE.Mesh(new THREE.CylinderGeometry(w * 0.3, w * 0.3, w * 0.5, 10).translate(x, h + w * 0.25, z), glass));
      glow.push({ mat: glass, day: 0.3, night: 1.6 });
      solid.add(new THREE.ConeGeometry(w * 0.4, w * 0.45, 10).translate(x, h + w * 0.72, z), capC);
    } else if (t.cap === "clock") {
      solid.add(new THREE.ConeGeometry(w * 0.75, w * 0.9, 4).rotateY(Math.PI / 4).translate(x, h + w * 0.45, z), capC);
      const fr = t.r - w / 2 - 0.06;
      solid.add(new THREE.CircleGeometry(w * 0.3, 20).rotateY(a + Math.PI).translate(Math.sin(a) * fr, h - w * 0.55, Math.cos(a) * fr), "#ffffff");
    }
  }

  /* a media centre: a white pod up on two legs, a dark band of glass along its front */
  function pod(p) {
    const a = p.a * D, x = Math.sin(a) * p.r, z = Math.cos(a) * p.r, w = p.w;
    solid.add(new THREE.SphereGeometry(1, 24, 14).scale(w / 2, w * 0.16, w * 0.2).rotateY(a).translate(x, p.y, z), p.colour || "#f2f4f6");
    solid.add(new THREE.SphereGeometry(1, 24, 6).scale(w / 2 * 0.96, w * 0.045, w * 0.205).rotateY(a).translate(x, p.y + w * 0.02, z), "#1c2430");
    for (const s of [-0.28, 0.28]) {
      const lx = x + Math.cos(a) * s * w, lz = z - Math.sin(a) * s * w;
      solid.add(new THREE.CylinderGeometry(1.1, 1.4, p.y, 10).translate(lx, p.y / 2, lz), "#c9ced6");
    }
  }

  /* an old fort wall with round bastions at its ends */
  function rampart(p) {
    const from = p.from * D, to = p.to * D, wd = p.width || 7, c = p.colour || "#8a7d66";
    const stone = new THREE.MeshStandardMaterial({ map: stoneTex, color: c, roughness: 0.95, side: THREE.DoubleSide });
    const reps = Math.max(1, Math.round((to - from) * p.r / 16));
    /* the two faces in stone, the walk along the top plain */
    group.add(new THREE.Mesh(scaleUV(lathe([[p.r, 0], [p.r + 0.4, p.h]], from, to, seg), reps, p.h / 8), stone));
    group.add(new THREE.Mesh(scaleUV(lathe([[p.r + wd + 0.4, 0], [p.r + wd, p.h]], from, to, seg), reps, p.h / 8), stone));
    solid.add(lathe([[p.r + 0.4, p.h], [p.r + wd, p.h]], from, to, seg), new THREE.Color(c).multiplyScalar(0.8));
    for (const a of [from, to]) {
      const x = Math.sin(a) * (p.r + wd / 2), z = Math.cos(a) * (p.r + wd / 2);
      group.add(new THREE.Mesh(scaleUV(new THREE.CylinderGeometry(9, 10, p.h + 1.5, 16, 1, true), 4, (p.h + 1.5) / 8).translate(x, (p.h + 1.5) / 2, z), stone));
      solid.add(new THREE.CircleGeometry(9, 16).rotateX(-Math.PI / 2).translate(x, p.h + 1.5, z), new THREE.Color(c).multiplyScalar(0.8));
      /* a little sentry turret on each bastion */
      solid.add(new THREE.CylinderGeometry(1.6, 1.8, 4, 10).translate(x, p.h + 3.5, z), c);
      solid.add(new THREE.ConeGeometry(2.1, 2.4, 10).translate(x, p.h + 6.7, z), "#8a4a35");
    }
    /* battlements along the outer edge */
    const n = Math.round((to - from) * p.r / 1.25);
    for (let i = 0; i < n; i += 2) {
      const a = lerp(from, to, (i + 0.5) / n);
      solid.add(new THREE.BoxGeometry(1.25, 1.3, 0.9).rotateY(a).translate(Math.sin(a) * (p.r + 0.7), p.h + 0.65, Math.cos(a) * (p.r + 0.7)), c);
    }
  }

  /* terrain first, so trees and houses beyond the stands can stand on it */
  const terrain = [];
  const groundAt = (x, z) => { let y = 0; for (const t of terrain) y = Math.max(y, t.userData.groundAt(x, z)); return y; };
  const isTerrain = (p) => p.type === "mountain" || p.type === "hills" || p.type === "massif";
  for (const part of [...design.parts.filter(isTerrain), ...design.parts.filter((p) => !isTerrain(p))]) {
    if (part.type === "stand") stand(part);
    else if (part.type === "bank") bank(part);
    else if (part.type === "pavilion") pavilion(part);
    else if (part.type === "trees") trees({ ...part }, group, groundAt);
    else if (part.type === "city") city(part);
    else if (part.type === "screen") screen(part);
    else if (part.type === "water") water(part);
    else if (part.type === "tower") tower(part);
    else if (part.type === "pod") pod(part);
    else if (part.type === "rampart") rampart(part);
    else if (part.type === "massif") { const m = massif(part, kit); terrain.push(m); group.add(m); }
    else if (part.type === "mountain") {
      const H = part.h, peaks = part.peaks || [];
      const hill = ridge({ ...part, from: (part.a - part.width / 2) * D, to: (part.a + part.width / 2) * D, depth: part.depth || 220, peak: H, rough: part.rough ?? (part.table ? 0.3 : 1), heightAt: (t) => {
        const at = Math.abs(t);
        let v = part.table ? (at < 0.55 ? 1 : Math.max(0, 1 - Math.pow((at - 0.55) / 0.45, 0.8))) : Math.max(0, 1 - at) ** 1.3;
        /* jagged: a saw of sharp peaks under the outline */
        if (part.jagged) v = Math.max(0, 1 - at) ** 0.55 * (0.85 + 0.15 * Math.sin(t * 5.3 + 1));
        for (const p of peaks) v = Math.max(v, p.h * Math.max(0, 1 - Math.abs(t - p.t) / p.w) ** 1.4);
        /* keep the outline smooth: any wiggle here is copied all the way down the face as a stripe; the noise in ridge() adds the detail */
        return H * Math.max(0, v);
      } });
      terrain.push(hill); group.add(hill);
    } else if (part.type === "hills") {
      const k = part.seed || 1, H = part.h, c = new THREE.Color(part.colour);
      const from = (part.from ?? 0) * D, to = (part.to ?? 360) * D;
      const shape = part.jagged
        ? (t, a) => H * (0.6 + 0.25 * Math.sin(a * 2.2 + k) + 0.15 * Math.sin(a * 5.1 + 2 * k))
        : (t, a) => H * (0.55 + 0.25 * Math.sin(3 * a + k) + 0.15 * Math.sin(7 * a + 2 * k) + 0.08 * Math.sin(17 * a + k));
      /* a partial range fades out at both ends */
      const ends = part.from == null ? () => 1 : (t) => Math.min(1, (1 - Math.abs(t)) * 4);
      const hill = ridge({ ...part, from, to, depth: part.depth || 160, peak: H, seed: k, heightAt: (t, a) => shape(t, a) * ends(t),
        low: c.clone().multiplyScalar(0.8), high: c.clone().lerp(new THREE.Color("#ffffff"), 0.12), rock: part.rock || c.clone().lerp(new THREE.Color("#7a7068"), 0.6), rocky: part.jagged ? 0.8 : 0.35 });
      terrain.push(hill); group.add(hill);
    }
  }

  /* sight screens: free-standing white boards at both ends */
  const screenMat = new THREE.MeshStandardMaterial({ color: "#f4f6f8", emissive: "#c9ced6", roughness: 0.85, side: THREE.DoubleSide });
  for (const end of [0, Math.PI]) {
    const half = 13 / 89.6;
    group.add(new THREE.Mesh(arcWall(89.6, 0, 10, end - half, end + half, 96), screenMat));
    solid.add(arcWall(90.0, 0, 10.3, end - half - 0.004, end + half + 0.004, 96), "#3a4250");
  }

  /* spidercam cable masts */
  for (const sp of design.spider || []) {
    const a = sp.a * D;
    solid.add(new THREE.CylinderGeometry(0.35, 0.8, sp.h, 6).translate(Math.sin(a) * sp.r, sp.h / 2, Math.cos(a) * sp.r), "#8c939d");
  }

  /* floodlights */
  /* a club ground may have none ({ type: "none" }): no masts, no beams */
  const L = design.lights || { type: "none" }, big = L.type === "towers";
  const lamp = kit.lampTexture();
  const headMat = new THREE.MeshStandardMaterial({ map: lamp, emissive: "#ffffff", emissiveMap: lamp, emissiveIntensity: 0.8, roughness: 0.4, side: THREE.DoubleSide });
  const [hw, hh] = big ? [18, 11] : [10, 6];
  const heads = [];
  /* ring: no towers, a band of lamps all round the roof's front edge */
  if (L.type === "ring") {
    lamp.wrapS = lamp.wrapT = THREE.RepeatWrapping;
    group.add(new THREE.Mesh(scaleUV(arcWall(L.r, L.h - 1.6, L.h + 1.6, 0, Math.PI * 2, seg), -Math.round(Math.PI * 2 * L.r / 7)), headMat));
    for (const deg of [45, 135, 225, 315]) heads.push(new THREE.Vector3(Math.sin(deg * D) * (L.r - 2), L.h, Math.cos(deg * D) * (L.r - 2)));
  }
  for (const deg of L.type === "ring" ? [] : L.angles || []) {
    const a = deg * D, tower = new THREE.Group();
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(big ? 0.9 : 0.4, big ? 2.2 : 0.9, L.h, 8), steel);
    mast.position.y = L.h / 2;
    const head = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, 1.2), [darkMat, darkMat, darkMat, darkMat, headMat, darkMat]);
    head.position.y = L.h + hh / 2 - 1;
    head.rotation.x = 0.5;
    tower.add(mast, head);
    tower.position.set(Math.sin(a) * L.r, 0, Math.cos(a) * L.r);
    tower.lookAt(0, 0, 0);
    group.add(tower);
    heads.push(new THREE.Vector3(Math.sin(a) * (L.r - 2), L.h + 2, Math.cos(a) * (L.r - 2)));
  }
  /* the beams: at most four, spread round the ground */
  const lampHeads = heads.length <= 4 ? heads : [0, 1, 2, 3].map((k) => heads[Math.round((k * heads.length) / 4)]);

  const merged = solid.mesh();
  if (merged) group.add(merged);
  if (stairs.length) { group.add(new THREE.Mesh(mergeGeometries(stairs), stepMat)); stairs.forEach((g) => g.dispose()); }
  const winMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: "#ffcf8a", emissiveIntensity: 0 });
  const wins = lit.mesh(winMat);
  if (wins) { group.add(wins); glow.push({ mat: winMat, day: 0, night: 1.2 }); }
  if (beacons.length) {
    const red = new THREE.MeshStandardMaterial({ color: "#7a1010", emissive: "#ff2a1a", emissiveIntensity: 0.3 });
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.9, 8, 6), red, beacons.length);
    beacons.forEach((v, i) => dots.setMatrixAt(i, new THREE.Matrix4().setPosition(v)));
    dots.frustumCulled = false;
    group.add(dots);
    glow.push({ mat: red, day: 0.3, night: 2.5 });
  }

  group.add(fans.finish());
  /* crowd motion, as in the arena */
  let excitement = 0, flip = 0, shown = false;
  function update(time, dt) {
    fans.update(time, dt);
    excitement = fans.excitement;
    flip += dt * (0.9 + excitement * 7);
    const bob = Math.floor(flip) % 2 === 1 && (excitement > 0.05 || Math.floor(time * 0.37) % 5 === 0);
    if (bob !== shown) {
      for (const c of crowd) c.mat.map = c.tex[bob ? 1 : 0];
      shown = bob;
    }
  }
  /* team: 0 or 1, whose fans get up (crowd.js); none, everyone */
  const cheer = (amount = 1, team = null) => fans.cheer(amount, team);
  function setScreens(message) {
    for (const f of faces) {
      if (f.shown) { f.shown.dispose(); f.shown = null; }
      const tex = message ? kit.screenTexture(message.lines, message.bg, message.band) : f.home;
      if (message) f.shown = tex;
      f.face.material.map = tex; f.face.material.emissiveMap = tex; f.face.material.needsUpdate = true;
    }
  }
  /* night: 0 by day, 1 under the lights */
  function setNight(k) { for (const g of glow) g.mat.emissiveIntensity = lerp(g.day, g.night, k); }
  return { group, update, cheer, headMat, lampHeads, allHeads: heads, setScreens, setNight, crowd: fans };
}
