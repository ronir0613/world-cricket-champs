/* ==========================================================================
   The ground: outfield, pitch, stumps, rope, stands, sight screens, lights
   and the stadium. Everything is built in code, so there are no model files
   to load.
   ========================================================================== */
import * as THREE from "three";
import { PITCH } from "./ball.js?v=5";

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

/* Outfield: mown stripes, light grain. */
function grassTexture() {
  return canvasTexture(1024, 1024, (ctx, w, h) => {
    const stripes = 16;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 ? "#3f8a3a" : "#4a9a42";
      ctx.fillRect(0, (i * h) / stripes, w, h / stripes + 1);
    }
    noise(ctx, w, h, 60000, 0.08);
  });
}

/* Pitch: worn strip with creases painted at both ends. */
/* The strip, by condition: hard (pale, a little sheen), dry (fine cracks),
   dusty (pale, rough footmarks at both ends), dead (flat brown). */
const PITCH_LOOK = {
  hard: { edge: "#c4ae7c", mid: "#d6c497", grain: 0.1, cracks: 0, rough: 0.2, dust: 0 },
  dry: { edge: "#c9b07a", mid: "#dcc690", grain: 0.13, cracks: 90, rough: 0.35, dust: 0.15 },
  dusty: { edge: "#cdb688", mid: "#e2d2a8", grain: 0.16, cracks: 60, rough: 0.8, dust: 0.45 },
  dead: { edge: "#a48a5e", mid: "#b29a6c", grain: 0.08, cracks: 0, rough: 0.15, dust: 0 }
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
        ctx.fillStyle = (c + r) % 7 === 0 ? seatAlt : seat;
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
    group.add(stump);
    stumps.push(stump);
  }
  const bails = [];
  for (const x of [-0.0475, 0.0475]) {
    const bail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.014, 0.014), bailMaterial);
    bail.position.set(x, PITCH.stumpHeight + 0.008, z);
    bail.castShadow = true;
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

  /* lower tier */
  const lowTex = [false, true].map((bob) => seatTexture({ rows: 22, cols: 72, seat: "#1f4f9a", seatAlt: "#2a5fae", fill: 0.72, seed: 11, bob, repeat: [16, 1] }));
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
  const upTex = [false, true].map((bob) => seatTexture({ rows: 30, cols: 72, seat: "#2c3a52", seatAlt: "#f08a3c", fill: 0.6, seed: 23, bob, repeat: [18, 1] }));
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
    excitement = Math.max(0, excitement - dt * 0.35);
    flip += dt * (0.9 + excitement * 7);
    const bob = Math.floor(flip) % 2 === 1 && (excitement > 0.05 || Math.floor(time * 0.37) % 5 === 0);
    if (bob !== shown) {
      lowMat.map = lowTex[bob ? 1 : 0];
      upMat.map = upTex[bob ? 1 : 0];
      shown = bob;
    }
  }
  function cheer(amount = 1) { excitement = Math.min(1, excitement + amount); }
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
  return { group, update, cheer, headMat, lampHeads, setScreens };
}

/* Life around the rope: the two teams' dugouts, TV cameramen on tripods and
   ground staff in hi-vis. Plain low-poly shapes, shared geometry and
   materials, so it costs little. Angles as for the stadium: 0 is +z (the
   bowler's end), PI/2 is +x. */
function boundaryLife(quality, labels = {}) {
  const group = new THREE.Group();
  const mats = new Map();
  const mat = (color, rough = 0.85) => {
    const key = color + rough;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: rough }));
    return mats.get(key);
  };
  const G = {
    leg: new THREE.BoxGeometry(0.14, 0.86, 0.18), thigh: new THREE.BoxGeometry(0.14, 0.16, 0.46),
    shin: new THREE.BoxGeometry(0.13, 0.46, 0.15), torso: new THREE.BoxGeometry(0.42, 0.6, 0.24),
    arm: new THREE.BoxGeometry(0.1, 0.56, 0.12), head: new THREE.SphereGeometry(0.11, 10, 8),
    cap: new THREE.CylinderGeometry(0.12, 0.12, 0.06, 10)
  };
  const SKIN = ["#e0b48f", "#c99a76", "#a8774f", "#7d5236", "#5e3d27"];
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const add = (parent, geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; parent.add(o); return o; };
  /* a figure facing +z in its own space; sitting puts him on a seat 0.45 m high */
  function person({ shirt, trousers = "#2b2f36", sit = false, cap = null }) {
    const p = new THREE.Group();
    const skin = mat(SKIN[(rnd() * SKIN.length) | 0]);
    const top = mat(shirt), low = mat(trousers);
    if (sit) {
      for (const x of [-0.1, 0.1]) { add(p, G.thigh, low, x, 0.5, 0.2); add(p, G.shin, low, x, 0.25, 0.42); }
      add(p, G.torso, top, 0, 0.86, 0);
      for (const x of [-0.27, 0.27]) add(p, G.arm, top, x, 0.84, 0.08, -0.5);
      add(p, G.head, skin, 0, 1.3, 0.02);
      if (cap) add(p, G.cap, mat(cap), 0, 1.4, 0.02);
    } else {
      for (const x of [-0.1, 0.1]) add(p, G.leg, low, x, 0.43, 0);
      add(p, G.torso, top, 0, 1.16, 0);
      for (const x of [-0.27, 0.27]) add(p, G.arm, top, x, 1.12, 0);
      add(p, G.head, skin, 0, 1.6, 0);
      if (cap) add(p, G.cap, mat(cap), 0, 1.7, 0);
    }
    return p;
  }
  /* stand something at angle a, r metres out, facing the middle */
  function place(obj, a, r) {
    obj.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    obj.lookAt(0, 0, 0);
    group.add(obj);
    return obj;
  }

  /* the dugouts: a shelter in the team colour, the squad on the bench */
  const colours = labels.teamColors || ["#1f5fbf", "#f2c230"];
  colours.forEach((colour, i) => {
    const d = new THREE.Group();
    const dark = mat("#20262f", 0.7), panel = mat(colour, 0.6);
    add(d, new THREE.BoxGeometry(6.4, 0.12, 2.6), mat("#5d646e"), 0, 0.06, 0);           /* floor */
    add(d, new THREE.BoxGeometry(6.4, 2.4, 0.15), panel, 0, 1.2, -1.25);                   /* back wall */
    for (const x of [-3.15, 3.15]) add(d, new THREE.BoxGeometry(0.12, 2.4, 2.5), dark, x, 1.2, 0);
    const roof = add(d, new THREE.BoxGeometry(6.6, 0.1, 3.0), panel, 0, 2.45, 0.15);
    roof.rotation.x = -0.08;
    add(d, new THREE.BoxGeometry(5.8, 0.45, 0.5), mat("#3a4250"), 0, 0.22, -0.75);         /* bench */
    for (let k = 0; k < 7; k++) {
      const pl = person({ shirt: colour, trousers: colour, sit: true, cap: rnd() < 0.5 ? colour : null });
      pl.position.set(-2.55 + k * 0.85, 0, -0.75);
      d.add(pl);
    }
    /* a coach standing at the front */
    const coach = person({ shirt: "#1d1f24", trousers: "#1d1f24" });
    coach.position.set(2.2, 0, 1.0);
    d.add(coach);
    place(d, -Math.PI / 2 + (i ? 0.1 : -0.1), 80);
  });

  /* TV cameras: straight down the ground at both ends, square on both sides */
  for (const [a, r] of [[0.07, 77], [Math.PI - 0.07, 77], [Math.PI / 2 - 0.15, 75], [-Math.PI / 2 + 0.33, 76], [Math.PI * 0.75, 75]]) {
    const c = new THREE.Group();
    const metal = mat("#2a2e35", 0.4);
    for (let k = 0; k < 3; k++) {
      const leg = add(c, new THREE.CylinderGeometry(0.02, 0.02, 1.5, 5), metal, Math.sin(k * 2.09) * 0.32, 0.72, Math.cos(k * 2.09) * 0.32);
      leg.rotation.z = Math.sin(k * 2.09) * 0.22; leg.rotation.x = -Math.cos(k * 2.09) * 0.22;
    }
    add(c, new THREE.BoxGeometry(0.28, 0.32, 0.6), mat("#15181d", 0.5), 0, 1.6, 0);          /* camera body */
    const lens = add(c, new THREE.CylinderGeometry(0.09, 0.11, 0.5, 10), mat("#0b0d10", 0.3), 0, 1.6, 0.52);
    lens.rotation.x = Math.PI / 2;
    const op = person({ shirt: "#2d3440", trousers: "#1d1f24", cap: "#1d1f24" });
    op.position.set(0.05, 0, -0.65);
    c.add(op);
    place(c, a, r);
  }

  /* ground staff in hi-vis, sitting on stools at intervals round the rope */
  const stool = new THREE.CylinderGeometry(0.2, 0.2, 0.45, 8);
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.31;
    if (Math.abs(Math.sin(a)) < 0.2) continue;                     /* keep the sight screens clear */
    const st = new THREE.Group();
    add(st, stool, mat("#3a4250"), 0, 0.22, -0.05);
    st.add(person({ shirt: "#d8ef2a", trousers: "#2b2f36", sit: true, cap: rnd() < 0.5 ? "#d8ef2a" : null }));
    place(st, a, 72.5);
  }
  group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return group;
}

/* Time of day. Each look sets the sky, fog, fill, sun and floodlights.
   `sun` is the direction the light comes from (from the sun's target).
   At night the "sun" stands in for the floodlights' combined key, so the
   players still throw a shadow. The afternoon look is the ground as built. */
const LOOKS = {
  morning: {
    top: "#6a9ad2", horizon: "#f1dcc2", below: "#d8d2c8",
    fog: "#e4e1d8", fogNear: 110, fogFar: 560,
    skyFill: "#d6e1f2", groundFill: "#4a5c38", fill: 1.15,
    sun: [44, 20, 18], sunColour: "#ffd9ab", sunIntensity: 4.0,
    exposure: 1.0, heads: 0.8, floods: 0
  },
  afternoon: {
    top: "#4f8fd8", horizon: "#d8e7f5", below: "#c9d7e6",
    fog: "#cfdceb", fogNear: 220, fogFar: 700,
    skyFill: "#dbe9ff", groundFill: "#4a6b3a", fill: 1.15,
    sun: [-28, 46, 12], sunColour: "#fff4e2", sunIntensity: 2.6,
    exposure: 1.0, heads: 0.8, floods: 0
  },
  evening: {
    top: "#40619f", horizon: "#ffbb7a", below: "#d4977a",
    fog: "#e6b48c", fogNear: 150, fogFar: 640,
    skyFill: "#e6dccd", groundFill: "#46553a", fill: 1.1,
    sun: [-50, 15, -14], sunColour: "#ffbf80", sunIntensity: 3.8,
    exposure: 1.0, heads: 2.2, floods: 0.35
  },
  night: {
    top: "#03060f", horizon: "#16213a", below: "#0c1019",
    fog: "#0d1322", fogNear: 260, fogFar: 820,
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

export function buildWorld(renderer, quality, labels = {}) {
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
  const grass = grassTexture();
  grass.wrapS = grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(6, 6);
  const field = new THREE.Mesh(new THREE.CircleGeometry(BOWL.inner + 0.5, quality.segments), new THREE.MeshStandardMaterial({ map: grass, roughness: 0.95 }));
  field.rotation.x = -Math.PI / 2;
  field.receiveShadow = true;
  scene.add(field);

  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 23.12), new THREE.MeshStandardMaterial({ map: pitchTexture(labels.pitch), roughness: labels.pitch === "hard" ? 0.78 : 0.92 }));
  pitch.rotation.x = -Math.PI / 2;
  pitch.position.set(0, 0.01, PITCH.length / 2);
  pitch.receiveShadow = true;
  scene.add(pitch);

  /* Boundary rope */
  const rope = new THREE.Mesh(new THREE.TorusGeometry(PITCH.boundary, 0.12, 6, quality.segments * 2), new THREE.MeshStandardMaterial({ color: "#f4f4f4", roughness: 0.6 }));
  rope.rotation.x = Math.PI / 2;
  rope.position.y = 0.12;
  scene.add(rope);
  scene.add(boundaryLife(quality, labels));
  /* Advertising boards just beyond the rope */
  const boards = new THREE.Mesh(new THREE.CylinderGeometry(PITCH.boundary + 4, PITCH.boundary + 4, 0.9, quality.segments, 1, true),
    new THREE.MeshStandardMaterial({ map: canvasTexture(1024, 64, (ctx, w, h) => {
      const fills = ["#12357a", "#15945e", "#0f1c33", "#e6e9ef"];
      for (let i = 0; i < 16; i++) { ctx.fillStyle = fills[i % fills.length]; ctx.fillRect((i * w) / 16, 0, w / 16, h); }
      ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.font = "bold 30px Arial"; ctx.textBaseline = "middle";
      for (let i = 0; i < 16; i++) if (i % 4 !== 3) ctx.fillText("WORLD CRICKET CHAMPS", (i * w) / 16 + 4, h / 2, w / 16 - 8);
    }, [-4, 1]), side: THREE.BackSide, roughness: 0.7 }));
  boards.position.y = 0.45;
  scene.add(boards);

  const bowl = stadium(quality, labels);
  scene.add(bowl.group);

  const stumpMat = new THREE.MeshStandardMaterial({ color: "#f3efe6", roughness: 0.5 });
  const bailMat = new THREE.MeshStandardMaterial({ color: "#f0d84a", roughness: 0.5 });
  const strikerStumps = makeStumps(0, stumpMat, bailMat);
  const bowlerStumps = makeStumps(PITCH.length, stumpMat, bailMat);
  scene.add(strikerStumps.group, bowlerStumps.group);

  /* Time of day. Nothing changes until the first call, so a ground that
     never calls this looks as built (afternoon). The floodlight beams are
     added on the first call: lights added later make every material
     recompile, so it happens once, before play. */
  let baseExposure = null, floods = null;
  const ca = new THREE.Color(), cb = new THREE.Color(), cc = new THREE.Color();
  const da = new THREE.Vector3(), db = new THREE.Vector3();
  const mixColour = (out, a, b, t) => out.copy(ca.set(a)).lerp(cb.set(b), t);
  const mix = (a, b, t) => a + (b - a) * t;
  function setTimeOfDay(hours) {
    if (baseExposure === null) {
      baseExposure = renderer.toneMappingExposure;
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
    sky.paint(mixColour(new THREE.Color(), a.top, b.top, t), mixColour(new THREE.Color(), a.horizon, b.horizon, t), mixColour(new THREE.Color(), a.below, b.below, t));
    mixColour(scene.fog.color, a.fog, b.fog, t);
    scene.fog.near = mix(a.fogNear, b.fogNear, t);
    scene.fog.far = mix(a.fogFar, b.fogFar, t);
    mixColour(hemi.color, a.skyFill, b.skyFill, t);
    mixColour(hemi.groundColor, a.groundFill, b.groundFill, t);
    hemi.intensity = mix(a.fill, b.fill, t);
    /* sun: blend the directions, keep its distance from the target */
    const dir = da.fromArray(a.sun).normalize().lerp(db.fromArray(b.sun).normalize(), t).normalize();
    sun.position.copy(sun.target.position).addScaledVector(dir, 55.2);
    mixColour(sun.color, a.sunColour, b.sunColour, t);
    sun.intensity = mix(a.sunIntensity, b.sunIntensity, t);
    renderer.toneMappingExposure = baseExposure * mix(a.exposure, b.exposure, t);
    bowl.headMat.emissiveIntensity = mix(a.heads, b.heads, t);
    const beam = mix(a.floods, b.floods, t) * 0.3;
    for (const f of floods) f.intensity = beam;
  }

  /* change the strip's condition (a new match, or a new pitch) */
  function setPitchLook(kind) {
    const old = pitch.material.map;
    pitch.material.map = pitchTexture(kind);
    pitch.material.roughness = kind === "hard" ? 0.78 : 0.92;
    pitch.material.needsUpdate = true;
    if (old) old.dispose();
  }
  return { scene, sun, strikerStumps, bowlerStumps, update: bowl.update, cheer: bowl.cheer, setTimeOfDay, setScreens: bowl.setScreens, setPitchLook };
}

/* The ball, its ground shadow and a short trail. */
export function buildBall(scene) {
  /* Leather with a raised seam and two rows of stitching round the middle. */
  const leather = canvasTexture(256, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#9e0b22"); grad.addColorStop(0.5, "#c8102e"); grad.addColorStop(1, "#9e0b22");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f3e7d0"; ctx.fillRect(0, h / 2 - 3, w, 6);
    ctx.fillStyle = "#7a0818"; ctx.fillRect(0, h / 2 - 1, w, 2);
    ctx.fillStyle = "#fff4dc";
    for (let x = 0; x < w; x += 6) { ctx.fillRect(x, h / 2 - 8, 3, 2); ctx.fillRect(x + 3, h / 2 + 6, 3, 2); }
  });
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(PITCH.ballRadius * 1.45, 24, 16),
    new THREE.MeshStandardMaterial({ map: leather, roughness: 0.32, emissive: "#5a0010", emissiveIntensity: 0.25 })
  );
  ball.rotation.z = 0.35;
  ball.castShadow = true;
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.35, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.16, 24), new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0.85, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;
  const trailCount = 14;
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(trailCount * 3), 3));
  const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55 }));
  trail.frustumCulled = false;
  scene.add(ball, blob, marker, trail);
  const history = [];
  return {
    ball, blob, marker, trail,
    place(p) {
      ball.position.set(p.x, p.y, p.z);
      blob.position.set(p.x, 0.015, p.z);
      const s = Math.max(0.35, 1 - p.y / 12);
      blob.scale.setScalar(s);
      blob.material.opacity = 0.35 * s;
      history.unshift([p.x, p.y, p.z]);
      if (history.length > trailCount) history.pop();
      const array = trailGeometry.attributes.position.array;
      for (let i = 0; i < trailCount; i++) { const h = history[Math.min(i, history.length - 1)]; array[i * 3] = h[0]; array[i * 3 + 1] = h[1]; array[i * 3 + 2] = h[2]; }
      trailGeometry.attributes.position.needsUpdate = true;
    },
    resetTrail() { history.length = 0; },
    show(visible) { ball.visible = blob.visible = trail.visible = visible; }
  };
}
