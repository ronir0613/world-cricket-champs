/* ==========================================================================
   The 3D crowd: seated fans in the stands, drawn as instanced meshes.

   Each stand tier is a sloped ring (world.js arena, grounds.js stands), so
   one routine seats fans along its rows, leaving the aisles, tunnel mouths
   and sight screens clear. Fans are grouped into wedges of about 15 degrees,
   one instanced mesh each, so the wedges behind the camera are skipped.

   Each team has supporters' blocks: sections where nearly everyone wears
   the team's shirt, flags wave and painted banners hang over the front.

   They move in the vertex shader, from a few numbers per fan (no bones, no
   baked clips): a slight sway at rest, bobbing and standing with arms up
   when the crowd is excited (world cheer()), and now and then a Mexican wave
   round the ground when play is quiet.

   Graphics levels (game/graphics.js quality.crowd):
     0  Very low, Low   the painted crowd only
     1  Medium          simple fans in the front tier
     2  High            detailed fans in the front tier (the far tiers, where a fan
                        would be a few pixels tall, keep the painted crowd)
     3  Very high       detailed fans everywhere
   ========================================================================== */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

const SHIRTS = ["#e6e9ef", "#1f5fbf", "#2f6fd6", "#f2c230", "#f08a3c", "#d43c3c", "#3aa35b", "#1d1f24", "#7a1f3d", "#ffffff", "#15945e", "#8a5cc2"];
const SKIN = ["#e0b48f", "#c99a76", "#a8774f", "#7d5236", "#5e3d27"];
const HAIR = ["#15100c", "#1c1510", "#2b1d14", "#3d2a1c", "#5a4330", "#8a8378", "#c9c2b4"];
/* shirts and caps a little greyer than the kits, so the stands are not a wall of primary colours */
function soften(hex, k = 0.75) {
  const c = new THREE.Color(hex), hsl = c.getHSL({});
  return "#" + c.setHSL(hsl.h, hsl.s * k, hsl.l * 0.96 + 0.01).getHexString();
}
const SHOULDER_Y = 0.6;           /* metres above the hips, where the arms turn */
const WEDGE = Math.PI / 12;       /* 15 degrees */
const TAU = Math.PI * 2;

/* One seated fan, facing +z, origin at the hips on the seat. aPart says which
   part each vertex is: 0 legs, 1 torso, 2 head, 3 and 4 the arms.
   Kept light, as there are tens of thousands: indexed, and without the faces
   no one sees from the field (the torso's back and underside, the arms' ends). */
const PX = 0, NX = 1, PY = 2, NY = 3, PZ = 4, NZ = 5;           /* BoxGeometry's face groups */
function slab(w, h, d, faces) {
  const g = new THREE.BoxGeometry(w, h, d);
  const index = [];
  for (const f of faces) { const gr = g.groups[f]; for (let i = gr.start; i < gr.start + gr.count; i++) index.push(g.index.getX(i)); }
  g.setIndex(index);
  g.clearGroups();
  return g;
}
function ball(r, detail) {
  /* a smooth low-poly head: shared vertices, normals out from the centre */
  let g = detail ? new THREE.IcosahedronGeometry(r, 0) : new THREE.OctahedronGeometry(r, 0);
  g.deleteAttribute("uv");
  g.setAttribute("normal", g.attributes.position.clone());
  g = mergeVertices(g);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(n, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
function part(geo, id) {
  if (geo.attributes.uv) geo.deleteAttribute("uv");
  geo.setAttribute("aPart", new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(id), 1));
  return geo;
}
function arm(x) {
  /* hanging from the shoulder, a little forward towards the lap; all four long sides,
     as raised overhead its back faces the field */
  return slab(0.09, 0.5, 0.09, [PX, NX, PZ, NZ]).translate(0, -0.25, 0).rotateX(-0.35).translate(x, SHOULDER_Y, 0.0);
}
function torso() {
  /* broad at the shoulders, narrower at the waist */
  const g = slab(0.42, 0.6, 0.24, [PX, NX, PY, PZ]);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0) pos.setX(i, pos.getX(i) * 0.8);
  g.computeVertexNormals();
  return g.translate(0, 0.33, -0.02);
}
const HEAD_Y = 0.8;
function fanGeometry(detail) {
  const parts = [
    part(torso(), 1),
    part(ball(0.135, detail).translate(0, HEAD_Y, 0), 2),
    part(arm(0.245), 3),
    part(arm(-0.245), 4)
  ];
  if (detail) {
    parts.push(part(slab(0.36, 0.14, 0.42, [PX, NX, PY, PZ]).translate(0, 0.04, 0.18), 0));
    parts.push(part(slab(0.32, 0.45, 0.12, [PX, NX, PZ]).translate(0, -0.2, 0.36), 0));
  }
  return mergeGeometries(parts, false);
}

/* how far a fan rises (lift) and how high his arms go (raise): the same for
   his flag, so it goes up with him */
const MOTION = `
  /* aMood: x phase, y stands and bobs (0/1), z raises his arms (0/1), w his angle round the ground.
     aTeam: the side he supports (0 or 1), or -1 for a neutral, who cheers anything good;
     a supporter only gets up for his own team's moments */
  float ex = aTeam < -0.5 ? uExcite : ( aTeam < 0.5 ? uTeamEx.x : uTeamEx.y );
  float ph = aMood.x;
  float wd = abs(mod(aMood.w - uWave + 3.14159, 6.28318) - 3.14159);
  float wave = uWave < -5.0 ? 0.0 : smoothstep(0.32, 0.0, wd);
  float bounce = abs(sin(uTime * 7.0 + ph * 6.2831));
  float lift = aMood.y * ex * (0.1 + 0.2 * bounce) + wave * 0.34 + 0.012 * sin(uTime * 1.3 + ph * 20.0);
  float raise = clamp(aMood.z * ex * (0.8 + 0.2 * sin(uTime * 9.0 + ph * 9.0)) + wave, 0.0, 1.0);
`;
const HEAD = `attribute float aPart;
attribute vec3 aShirt;
attribute vec4 aMood;
attribute float aTeam;
uniform float uTime;
uniform float uExcite;
uniform vec2 uTeamEx;
uniform float uWave;
varying vec3 vCrowd;
`;

function crowdMaterial(uniforms) {
  const material = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = HEAD + `attribute vec3 aSkin;
attribute vec3 aHair;
` + shader.vertexShader
      .replace("#include <beginnormal_vertex>", MOTION + `
  float armA = aPart > 2.5 ? -2.5 * raise : 0.0;
  float ca = cos(armA), sa = sin(armA);
  vec3 objectNormal = vec3( normal );
  if ( aPart > 2.5 ) objectNormal = vec3( objectNormal.x, ca * objectNormal.y - sa * objectNormal.z, sa * objectNormal.y + ca * objectNormal.z );
`)
      .replace("#include <begin_vertex>", `
  vec3 transformed = vec3( position );
  if ( aPart > 2.5 ) {
    vec3 p = transformed - vec3( 0.0, ${SHOULDER_Y.toFixed(2)}, 0.0 );
    transformed = vec3( p.x, ca * p.y - sa * p.z, sa * p.y + ca * p.z ) + vec3( 0.0, ${SHOULDER_Y.toFixed(2)}, 0.0 );
  }
  if ( aPart > 0.5 ) transformed.y += lift;
  /* the top of the head is his hair, or his cap */
  vec3 head = position.y > ${(0.8 + 0.04).toFixed(2)} ? aHair : aSkin;
  vCrowd = aPart < 0.5 ? vec3( 0.06, 0.065, 0.08 ) : ( aPart < 2.5 && aPart > 1.5 ) ? head : aShirt;
`);
    shader.fragmentShader = "varying vec3 vCrowd;\n" + shader.fragmentShader
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse * vCrowd, opacity );");
  };
  return material;
}

/* A flag on a pole, held in his right hand, flying out to his right.
   aPart 0 the pole, 1 the cloth. */
const POLE_X = 0.3;
function flagGeometry() {
  const pole = part(slab(0.03, 1.7, 0.03, [PX, NX, PZ, NZ]).translate(POLE_X, 1.15, 0.15), 0);
  const cloth = new THREE.PlaneGeometry(0.8, 0.5, 6, 1).translate(POLE_X + 0.4, 1.72, 0.15);
  return mergeGeometries([pole, part(cloth, 1)], false);
}
function flagMaterial(uniforms) {
  const material = new THREE.MeshLambertMaterial({ color: "#ffffff", side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = HEAD + shader.vertexShader
      .replace("#include <begin_vertex>", MOTION + `
  vec3 transformed = vec3( position );
  /* the cloth ripples, harder when the crowd is up */
  float u = clamp(( position.x - ${POLE_X.toFixed(2)} ) / 0.8, 0.0, 1.0);
  if ( aPart > 0.5 ) transformed.z += u * ( 0.07 + 0.16 * ex ) * sin( uTime * ( 5.0 + 4.0 * ex ) - u * 5.0 + ph * 6.2831 );
  /* and on a big moment the whole flag is swung from side to side */
  float sw = ( 0.15 * wave + 0.55 * ex ) * sin( uTime * 3.2 + ph * 6.2831 );
  vec3 d = transformed - vec3( ${POLE_X.toFixed(2)}, 0.3, 0.15 );
  transformed = vec3( cos( sw ) * d.x - sin( sw ) * d.y, sin( sw ) * d.x + cos( sw ) * d.y, d.z ) + vec3( ${POLE_X.toFixed(2)}, 0.3, 0.15 );
  transformed.y += lift + 0.25 * raise;
  vCrowd = aPart < 0.5 ? vec3( 0.35, 0.33, 0.3 ) : aShirt;
`);
    shader.fragmentShader = "varying vec3 vCrowd;\n" + shader.fragmentShader
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse * vCrowd, opacity );");
  };
  return material;
}

/* Hand-painted banners hung over the front of a stand: one row of the atlas each */
const BANNER_ROW = 96;
function bannerTexture(designs) {
  const canvas = document.createElement("canvas");
  canvas.width = 512; canvas.height = BANNER_ROW * designs.length;
  const ctx = canvas.getContext("2d");
  designs.forEach(({ bg, fg, text }, i) => {
    const y = i * BANNER_ROW;
    ctx.fillStyle = bg; ctx.fillRect(0, y, 512, BANNER_ROW);
    ctx.strokeStyle = fg; ctx.lineWidth = 5; ctx.strokeRect(7, y + 7, 498, BANNER_ROW - 14);
    ctx.save();
    ctx.translate(256, y + BANNER_ROW / 2 + 3); ctx.rotate((i % 3 - 1) * 0.015);
    ctx.fillStyle = fg; ctx.font = "bold 52px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 0, 470);
    ctx.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function ink(hex) { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.45 ? "#14171c" : "#ffffff"; }

/* quality.crowd -> which tiers get fans, and which get the detailed fan */
export function crowdPlan(level, tier) {
  if (!level) return null;
  if (level === 1) return tier === 0 ? "simple" : null;
  if (level === 2) return tier === 0 ? "full" : null;
  return "full";
}

export function createCrowd(quality, { teamColors = [], teamNames = [], seed = 7 } = {}) {
  let x = seed;
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const pick = (l) => l[(rnd() * l.length) | 0];
  const uniforms = { uTime: { value: 0 }, uExcite: { value: 0 }, uTeamEx: { value: new THREE.Vector2() }, uWave: { value: -10 } };
  const material = crowdMaterial(uniforms);
  const geos = { full: null, simple: null };
  const wedges = new Map();          /* "detail|wedge" -> fan list */
  const team = teamColors.filter(Boolean).map((t) => soften(t));
  const shirts = SHIRTS.map((t) => soften(t));
  const vivid = teamColors.filter(Boolean);
  let count = 0;
  const flags = [], banners = [];

  /* Supporters' blocks: two sections of each stand ring for each team, where
     nearly everyone wears his team's shirt and the flags and banners are.
     Kept off the ends, behind the sight screens. */
  const blocks = team.length < 2 ? [] : [[0.95, 0], [2.25, 1], [4.05, 0], [5.35, 1]].map(([a, k]) => ({ a: a + (rnd() - 0.5) * 0.3, half: 0.17, team: k }));
  const blockAt = (a) => blocks.find((b) => Math.abs(((a - b.a + Math.PI * 3) % TAU) - Math.PI) < b.half);
  const names = teamNames.filter(Boolean).map((n) => String(n).toUpperCase());
  const slogans = (k) => names[k] ? [`${names[k]} ARMY`, `COME ON ${names[k]}!`, `WE ARE ${names[k]}`, `${names[k]} FOR THE CUP`] : ["WHAT A SHOT!", "SIX PLEASE!", "WE LOVE CRICKET", "HELLO MUM!"];

  function seat(detail, a, r, y) {
    const key = detail + "|" + Math.floor((((a % TAU) + TAU) % TAU) / WEDGE);
    if (!wedges.has(key)) wedges.set(key, []);
    /* in a supporters' block nearly all in his team's shirt; elsewhere a quarter */
    const block = blockAt(a);
    let side = -1, shirt;
    if (block && rnd() < 0.85) { side = block.team; shirt = team[side]; }
    else if (team.length && rnd() < 0.25) { side = (rnd() * team.length) | 0; shirt = team[side]; }
    else shirt = pick(shirts);
    /* the teams' fans are keener: more of them get up and throw their arms up */
    const keen = side >= 0;
    /* about one in six wears a cap: his team's colour, or white */
    const hair = rnd() < 0.17 ? (team.length && rnd() < 0.6 ? pick(team) : "#e9e9e4") : pick(HAIR);
    const fan = { a, r, y, shirt, hair, skin: pick(SKIN), s: 0.92 + rnd() * 0.16, side, mood: [rnd(), rnd() < (keen ? 0.85 : 0.6) ? 1 : 0, rnd() < (keen ? 0.55 : 0.3) ? 1 : 0, (((a % TAU) + TAU) % TAU)] };
    /* a few wave flags: lots in the blocks, the odd one elsewhere; a flag-waver always gets up */
    if (vivid.length && rnd() < (block ? 0.07 : 0.012)) {
      fan.mood[1] = 1; fan.mood[2] = 0;
      const fside = side >= 0 ? side : (rnd() * vivid.length) | 0;
      fan.side = fside;
      flags.push({ ...fan, color: vivid[fside] || vivid[0] });
    }
    wedges.get(key).push(fan);
    count++;
  }

  /* One tier: rows from (r0, h0) at the front to (r1, h1) at the back, over
     angles from..to. clear(a, t, y) returns true where no one sits (aisles,
     tunnel mouths, sight screens); t is 0 at the front row, 1 at the back. */
  function tier({ r0, h0, r1, h1, from = 0, to = TAU, rows, fill = 0.65, detail = "simple", clear = null, pitch = 0.52 }) {
    const span = to - from;
    /* two banners over the front of the tier in each block it reaches */
    if (h0 > 1.4) for (const b of blocks) for (const side of [-1, 1]) {
      const w = 5 + rnd() * 2, a = b.a + side * (w / 2 + 1.2 + rnd()) / r0;
      const inside = (((a - from) % TAU) + TAU) % TAU;
      if (inside > 0.05 && inside < span - 0.05 && !(clear && clear(a, 0, h0, r0))) banners.push({ a, r: r0 - 0.14, top: h0 + 0.1, w, h: Math.min(1.1, h0 - 0.3), team: b.team });
    }
    for (let j = 0; j < rows; j++) {
      const t = (j + 0.5) / rows;
      const r = r0 + (r1 - r0) * t, y = h0 + (h1 - h0) * t + 0.42;
      const n = Math.max(1, Math.floor((span * r) / pitch));
      for (let i = 0; i < n; i++) {
        const a = from + ((i + 0.5) / n) * span;
        if (rnd() > fill) continue;
        if (clear && clear(a, t, y, r)) continue;
        /* a little jitter, so the rows are not ruled lines */
        seat(detail, a + ((rnd() - 0.5) * 0.12) / r, r, y);
      }
    }
  }

  const group = new THREE.Group();
  group.name = "crowd";
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  /* build the wedges' meshes once every tier is in */
  function finish() {
    for (const [key, fans] of wedges) {
      const detail = key.split("|")[0];
      const geo = (geos[detail] ||= fanGeometry(detail === "full")).clone();
      const side = new Float32Array(fans.length);
      const shirt = new Float32Array(fans.length * 3), skin = new Float32Array(fans.length * 3), hair = new Float32Array(fans.length * 3), mood = new Float32Array(fans.length * 4);
      const mesh = new THREE.InstancedMesh(geo, material, fans.length);
      fans.forEach((f, i) => {
        p.set(Math.sin(f.a) * f.r, f.y, Math.cos(f.a) * f.r);
        q.setFromAxisAngle(up, f.a + Math.PI);            /* facing the middle */
        mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(f.s)));
        c.set(f.shirt).toArray(shirt, i * 3);
        c.set(f.skin).toArray(skin, i * 3);
        c.set(f.hair).toArray(hair, i * 3);
        side[i] = f.side;
        mood.set(f.mood, i * 4);
      });
      geo.setAttribute("aShirt", new THREE.InstancedBufferAttribute(shirt, 3));
      geo.setAttribute("aSkin", new THREE.InstancedBufferAttribute(skin, 3));
      geo.setAttribute("aHair", new THREE.InstancedBufferAttribute(hair, 3));
      geo.setAttribute("aTeam", new THREE.InstancedBufferAttribute(side, 1));
      geo.setAttribute("aMood", new THREE.InstancedBufferAttribute(mood, 4));
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius += 1.5;                     /* room for standing and arms up */
      mesh.name = "crowd_" + key;
      group.add(mesh);
    }
    wedges.clear();
    if (flags.length) {
      const geo = flagGeometry();
      const color = new Float32Array(flags.length * 3), mood = new Float32Array(flags.length * 4), fside = new Float32Array(flags.length);
      const mesh = new THREE.InstancedMesh(geo, flagMaterial(uniforms), flags.length);
      flags.forEach((f, i) => {
        p.set(Math.sin(f.a) * f.r, f.y, Math.cos(f.a) * f.r);
        q.setFromAxisAngle(up, f.a + Math.PI);
        mesh.setMatrixAt(i, m.compose(p, q, s.setScalar(f.s)));
        c.set(f.color).toArray(color, i * 3);
        mood.set(f.mood, i * 4);
        fside[i] = f.side;
      });
      geo.setAttribute("aShirt", new THREE.InstancedBufferAttribute(color, 3));
      geo.setAttribute("aMood", new THREE.InstancedBufferAttribute(mood, 4));
      geo.setAttribute("aTeam", new THREE.InstancedBufferAttribute(fside, 1));
      mesh.frustumCulled = false;                             /* scattered all round the ground */
      mesh.name = "crowd_flags";
      group.add(mesh);
    }
    if (banners.length) {
      /* four designs a team: the team's colour with its ink, and the reverse */
      const designs = [];
      for (let k = 0; k < 2; k++) slogans(k).forEach((text, j) => {
        const col = vivid[k] || "#1f5fbf";
        designs.push(j % 2 ? { bg: "#f4f2ea", fg: col, text } : { bg: col, fg: ink(col), text });
      });
      const parts = banners.map((b, i) => {
        const row = b.team * 4 + (i % 4);
        const g = new THREE.PlaneGeometry(b.w, b.h);
        const uv = g.attributes.uv;
        for (let v = 0; v < uv.count; v++) uv.setY(v, 1 - (row + 1 - uv.getY(v)) / designs.length);
        g.rotateY(b.a + Math.PI).translate(Math.sin(b.a) * b.r, b.top - b.h / 2, Math.cos(b.a) * b.r);
        return g;
      });
      const mesh = new THREE.Mesh(mergeGeometries(parts, false), new THREE.MeshLambertMaterial({ map: bannerTexture(designs), side: THREE.DoubleSide }));
      mesh.name = "crowd_banners";
      group.add(mesh);
    }
    return group;
  }

  /* the wave: once round the ground, about 20 s, when play has been quiet a while */
  let wave = null, quiet = 0, nextWave = 60 + rnd() * 60;
  /* api.onWave(seconds) when a wave starts (0 if one is cut short): the match plays its sound */
  const api = { onWave: null };
  const begin = (time) => { wave = { start: time }; if (api.onWave) api.onWave(22); };
  /* How worked up the crowd is: neutrals, and each team's own fans. cheer(amount, team)
     lifts the neutrals and that team's fans (both teams' with no team given); the
     other side's fans stay in their seats. It dies away over about four seconds. */
  const mood = { all: 0, team: [0, 0] };
  function cheer(amount = 1, team = null) {
    mood.all = Math.min(1, mood.all + amount * (team == null ? 1 : 0.85));
    for (let k = 0; k < 2; k++) if (team == null || team === k) mood.team[k] = Math.min(1, mood.team[k] + amount);
  }
  function update(time, dt = 1 / 60) {
    const fade = dt * 0.24;
    mood.all = Math.max(0, mood.all - fade);
    mood.team = mood.team.map((v) => Math.max(0, v - fade));
    const excitement = Math.max(mood.all, ...mood.team);
    uniforms.uTime.value = time;
    uniforms.uExcite.value = mood.all;
    uniforms.uTeamEx.value.set(mood.team[0], mood.team[1]);
    quiet = excitement > 0.05 ? 0 : quiet + dt;
    if (!wave && quiet > nextWave) { begin(time); quiet = 0; nextWave = 90 + rnd() * 120; }
    if (wave) {
      const k = (time - wave.start) / 20;
      uniforms.uWave.value = k * TAU * 1.1;
      if (k > 1.15 || excitement > 0.3) { if (k <= 1.15 && api.onWave) api.onWave(0); wave = null; uniforms.uWave.value = -10; }
    }
  }
  function startWave(time) { begin(time); }

  Object.assign(api, { group, tier, finish, update, startWave, cheer });
  return Object.defineProperties(api, {
    excitement: { get: () => Math.max(mood.all, ...mood.team) },
    count: { get: () => count }, flags: { get: () => flags.length }, banners: { get: () => banners.length }
  });
}
