/* ==========================================================================
   The squad rig: one character model for every role, one skeleton for every clip.

   assets/players/rig/character.glb holds the skeleton plus outfit pieces
   (body, helmet, cap, umpire_hat, bat_pads, keeper_pads, bat_gloves,
   keeper_gloves), each at LOD0/1/2. A player is the body plus its role's
   pieces, merged into one SkinnedMesh per LOD, so each player is one draw call.
   All pieces sample one 32x16 palette; a team kit is a repainted palette.

   Clips live in anim_<group>.glb packs and bind by bone name, so every clip
   plays on every player. Props (bat, ball, stumps, bails) are separate models.
   Built by tools/blender/build_all.py.
   ========================================================================== */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const RIG = new URL("../assets/players/rig/", import.meta.url).href;
const PROPS = new URL("../assets/props/", import.meta.url).href;
/* the models are meshopt-compressed (tools/compress-models.mjs) */
export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/* bumped whenever tools/blender/build_all.py writes new models, so no device keeps an old copy */
export const ASSET_V = "?v=18";

export const KITS = {
  blue: { shirt: "#1f5fbf", trousers: "#1b2a55", helmet: "#1b3266", cap: "#14213d", trim: "#f2b705", badge: "#f2b705", grip: "#c8102e" },
  green: { shirt: "#0f7a3d", trousers: "#0b3d22", helmet: "#10512d", cap: "#0b3d22", trim: "#f2c200", badge: "#f2c200", grip: "#111111" },
  whites: { shirt: "#f4f2ea", trousers: "#f4f2ea", helmet: "#22305a", cap: "#1c2541", trim: "#1c2541", badge: "#d4af37", grip: "#2a4d9b" },
  umpire: { shirt: "#f4f2ea", sleeve: "#f4f2ea", trousers: "#2b2f36", hat: "#f2efe6", trim: "#f4f2ea", panel: "#f4f2ea", sponsor: "#f4f2ea" }
};

let shared = null;
const palettes = new Map();

/* Load the character, the animation packs and the props once. */
export function loadRig(groups = ["batting", "bowling", "fielding", "umpire"]) {
  if (shared) return shared;
  shared = (async () => {
    const [manifest, charBuf, ...packs] = await Promise.all([
      fetch(RIG + "clips.json" + ASSET_V).then((r) => r.json()),
      fetch(RIG + "character.glb" + ASSET_V).then((r) => r.arrayBuffer()),
      ...groups.map((g) => loader.loadAsync(RIG + `anim_${g}.glb` + ASSET_V))
    ]);
    const clips = {};
    for (const pack of packs) for (const clip of pack.animations) clips[clip.name] = clip;
    const [bat, ball, stumps, bails] = await Promise.all(["bat", "ball", "stumps", "bails"].map((n) => loader.loadAsync(PROPS + n + ".glb" + ASSET_V)));
    const props = { bat: bat.scene, ball: ball.scene, stumps: stumps.scene, bails: bails.scene };
    for (const prop of Object.values(props)) prop.traverse((o) => { if (o.isMesh) finishMaterial(o.material, manifest); });
    return { manifest, charBuf, clips, props, createPlayer, kitTexture: (kit) => paletteTexture(manifest, kit) };
  })();
  return shared;
}

/* One canvas texture per kit, shared by every player in that kit. */
function paletteTexture(manifest, kit) {
  const key = JSON.stringify(kit);
  if (palettes.has(key)) return palettes.get(key);
  const { size, cell, columns, regions } = manifest.palette;
  const base = { skin: "#b98563", white: "#f1f1ec", steel: "#9aa3ad", shoe: "#efefea", sole: "#2b2b2b", wood: "#e2c48f",
    dark: "#1a1410", strap: "#c3c7cc", hair: "#17110c", sticker: "#c8102e", sleeve: kit.skin || "#b98563", hat: "#f2efe6",
    kglove: "#f1f1ec", kweb: "#2b2b2b", kpad: "#f1f1ec", ball: "#b3121f", seam: "#f3e9d2", stump: "#efe6cf", bail: "#efe6cf", logo: "#c8102e",
    gold: "#b8913f", lens: "#1c2326", leather: "#4a2c1c" };
  /* the shirt's second tone (shoulders, sleeves, flanks) sits between the shirt and
     the trousers; the sponsor's band is white on a coloured shirt, the cap colour on whites */
  const shirt = new THREE.Color(kit.shirt || "#1f5fbf");
  const derived = {
    panel: shirt.getHSL({}).l > 0.7 ? "#" + shirt.getHexString() : "#" + shirt.clone().lerp(new THREE.Color(kit.trousers || kit.shirt || "#1b2a55"), 0.5).getHexString(),
    sponsor: shirt.getHSL({}).l > 0.7 ? (kit.helmet || "#1c2541") : "#f4f4f0"
  };
  const colors = { ...base, ...derived, ...kit };
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = size;
  const ctx = canvas.getContext("2d");
  const rows = size[1] / cell;
  regions.forEach((region, i) => {
    ctx.fillStyle = colors[region] || "#ff00ff";
    /* glTF textures are not flipped: row 0 of the palette is the bottom of the image */
    ctx.fillRect((i % columns) * cell, (rows - 1 - Math.floor(i / columns)) * cell, cell, cell);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  palettes.set(key, tex);
  return tex;
}

/* Surface finish per palette region, laid out like the palette: [roughness, metalness], drawn into
   green and blue (three's roughnessMap / metalnessMap channels). The players, bat and ball all share
   the palette's layout, so one map serves every piece. Glossy parts only read as glossy where there
   is something to reflect: world.js skyReflections (Medium graphics and up).
     helmet shell  glossy plastic        steel grille  painted metal
     skin          a slight shine        bat (wood)    satin, a lacquered face
     pads, gloves  matte PU / leather    shirt, trousers, cap  matte cloth
     ball          polished leather      stumps, bails varnished wood */
const FINISH = {
  helmet: [0.2, 0], steel: [0.32, 0.65], dark: [0.45, 0], strap: [0.6, 0],
  skin: [0.55, 0], sleeve: [0.55, 0], hair: [0.6, 0],
  shirt: [0.82, 0], panel: [0.82, 0], sponsor: [0.78, 0], trim: [0.8, 0], badge: [0.6, 0], logo: [0.55, 0],
  trousers: [0.86, 0], cap: [0.9, 0], hat: [0.92, 0],
  white: [0.7, 0], kpad: [0.7, 0], kglove: [0.66, 0], kweb: [0.6, 0],
  shoe: [0.5, 0], sole: [0.85, 0],
  wood: [0.42, 0], grip: [0.78, 0], sticker: [0.38, 0],
  ball: [0.34, 0], seam: [0.75, 0], stump: [0.4, 0], bail: [0.4, 0],
  /* accessories (sunglasses, watches, bracelet): brushed gold, smoked lenses, worn leather */
  gold: [0.38, 0.8], lens: [0.25, 0], leather: [0.7, 0]
};
let finishTex = null;
function finishTexture(manifest) {
  if (finishTex) return finishTex;
  const { size, cell, columns, regions } = manifest.palette;
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = size;
  const ctx = canvas.getContext("2d");
  const rows = size[1] / cell;
  regions.forEach((region, i) => {
    const [rough, metal] = FINISH[region] || [0.72, 0];
    ctx.fillStyle = `rgb(0, ${Math.round(rough * 255)}, ${Math.round(metal * 255)})`;
    ctx.fillRect((i % columns) * cell, (rows - 1 - Math.floor(i / columns)) * cell, cell, cell);
  });
  finishTex = new THREE.CanvasTexture(canvas);
  finishTex.magFilter = finishTex.minFilter = THREE.NearestFilter;
  finishTex.generateMipmaps = false;
  finishTex.flipY = false;
  return finishTex;
}

/* Give a palette-mapped prop material the per-part finish (the GLBs carry one flat roughness). */
function finishMaterial(material, manifest) {
  const finish = finishTexture(manifest);
  material.roughness = 1;
  material.metalness = 1;
  material.roughnessMap = finish;
  material.metalnessMap = finish;
  material.needsUpdate = true;
}

/* The sky reflection, picked up as each piece is drawn. A scene that has one sets
   scene.userData.reflections = { map, intensity } (world.js skyReflections); a scene
   without (the squad photos, Very low and Low graphics) draws the pieces as before.
   Each renderer keeps its own map, so a player never borrows another canvas's texture. */
export function reflectSky(mesh) {
  mesh.onBeforeRender = (renderer, scene, camera, geometry, material) => {
    const r = scene.userData.reflections;
    const map = r ? r.map : null;
    if (material.envMap !== map) {
      /* switching reflections on or off changes the shader; swapping one map for another does not */
      if (!material.envMap !== !map) material.needsUpdate = true;
      material.envMap = map;
    }
    if (r) material.envMapIntensity = r.intensity;
  };
}
export function reflectSkyAll(object) { object.traverse((o) => { if (o.isMesh) reflectSky(o); }); }

/* role: batter | bowler | fielder | keeper | umpire */
async function createPlayer(role, { kit = KITS.blue, lod = 0 } = {}) {
  const rig = await shared;
  const gltf = await loader.parseAsync(rig.charBuf.slice(0), RIG);
  const root = gltf.scene;
  /* Players only ever turn about the vertical. The game writes root.rotation.y
     everywhere, so the Euler order must be yaw-first: in three's default XYZ
     order, putting a quaternion back (a replay, a review, a skipped replay)
     turns a yaw past 90 degrees into x = 180, z = 180, and every later
     "rotation.y = ..." then faced the player the opposite way for good (the
     bowler and non-striker facing the camera, the batter facing the keeper).
     game/practice-match.js keepUpright() checks this every frame. */
  root.rotation.order = "YXZ";
  const pieces = rig.manifest.outfits[role];
  const byName = {};
  root.traverse((o) => { if (o.isSkinnedMesh) byName[o.name] = o; });
  const finish = finishTexture(rig.manifest);
  /* DoubleSide, as the model is authored: the helmet shell, cap peak, collar and cuffs are single
     surfaces, and drawn one-sided you saw straight through the helmet's inside from the front */
  const material = new THREE.MeshStandardMaterial({ map: paletteTexture(rig.manifest, kit), roughness: 1, metalness: 1, roughnessMap: finish, metalnessMap: finish, side: THREE.DoubleSide });
  /* baked shading: tools/blender/build_all.py bakes ambient occlusion into each piece's
     vertex colours (armpits, collar, pad straps, inside the helmet). It darkens the palette
     colour, and dims the sky's reflection too, so the inside of the helmet does not mirror
     the sky. A character built with NO_AO=1 has none and is drawn flat as before. */
  if (Object.values(byName).every((m) => m.geometry.attributes.color)) {
    material.vertexColors = true;
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <aomap_fragment>",
        "#include <aomap_fragment>\n#if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )\n\treflectedLight.indirectSpecular *= vColor.r;\n#endif");
    };
  }
  const lods = [];
  for (let i = 0; i < 3; i++) {
    const parts = pieces.map((p) => byName[`${p}_LOD${i}`]);
    const first = parts[0];
    const geo = mergeGeometries(parts.map((m) => m.geometry), false);
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.name = `${role}_LOD${i}`;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    first.parent.add(mesh);
    mesh.bind(first.skeleton, first.bindMatrix);
    mesh.visible = i === lod;
    reflectSky(mesh);
    lods.push(mesh);
  }
  /* accessories: the cap, a hairstyle and a beard, each its own small mesh on the
     same skeleton, shown or hidden per player (setLook). A fielder wears his cap
     by default; anything under a helmet, cap or hat keeps to the close crop
     (or stays bald). */
  const acc = {};
  for (const name of rig.manifest.accessories || []) {
    if (!byName[`${name}_LOD0`]) continue;
    acc[name] = [0, 1, 2].map((i) => {
      const src = byName[`${name}_LOD${i}`];
      const m = new THREE.SkinnedMesh(src.geometry, material);
      m.name = `${name}_LOD${i}`;
      m.castShadow = true;
      m.frustumCulled = false;
      src.parent.add(m);
      m.bind(src.skeleton, src.bindMatrix);
      m.visible = false;
      reflectSky(m);
      return m;
    });
  }
  for (const m of Object.values(byName)) m.parent.remove(m);
  let lodNow = lod;
  const look = { cap: role === "fielder", hat: "cap", hair: "crop", beard: null, hairColor: null, face: null,
    glasses: null, watch: null, wrist: null };
  const headgear = () => role === "batter" || role === "keeper" || role === "umpire" || (role === "fielder" && look.cap);
  /* the Mint accessories (tools/blender/import_accessories.py): a fielder's hat in place of the cap,
     sunglasses, a watch on the left wrist and a sweatband or bracelet on the right. Never on a batter
     or keeper (helmet and gloves) and never on the bowler while he bowls: the same man wears his
     extras again when he is back in the field, on a fielder model */
  const HATS = { cap: "cap", mint: "cap_mint", bucket: "hat_bucket", panama: "hat_panama" };
  const extras = role !== "batter" && role !== "keeper" && role !== "bowler";
  const bareHead = extras, bareWrists = extras;
  function showLook() {
    const hair = look.hair === "bald" ? null : headgear() || !acc[`hair_${look.hair}`] ? "hair_crop" : `hair_${look.hair}`;
    const hat = role === "fielder" && look.cap ? (acc[HATS[look.hat]] ? HATS[look.hat] : "cap") : null;
    const on = new Set([hair, look.beard ? `beard_${look.beard}` : null, hat,
      bareHead && look.glasses ? `glasses_${look.glasses}` : null,
      bareWrists && look.watch ? `watch_${look.watch}` : null,
      bareWrists && look.wrist === "band" ? "wristband_R" : bareWrists && look.wrist === "bracelet" ? "bracelet_gold" : null]);
    for (const [name, meshes] of Object.entries(acc)) meshes.forEach((m, k) => { m.visible = on.has(name) && k === lodNow; });
  }
  showLook();
  let kitNow = kit;
  const applyPalette = () => { material.map = paletteTexture(rig.manifest, look.hairColor ? { ...kitNow, hair: look.hairColor } : kitNow); material.needsUpdate = true; };

  const bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  root.updateMatrixWorld(true);

  /* bat: the prop's rest placement matches the bat bone's bind pose */
  let bat = null;
  if (role === "batter") {
    bat = rig.props.bat.clone();
    reflectSkyAll(bat);
    const boneInv = bones.bat.matrixWorld.clone().invert();
    bat.updateMatrixWorld(true);
    const holder = new THREE.Group();
    holder.matrixAutoUpdate = false;
    holder.matrix.copy(boneInv);
    holder.add(bat);
    bones.bat.add(holder);
  }
  const ball = rig.props.ball.clone();
  reflectSkyAll(ball);
  ball.visible = false;
  bones.prop_R.add(ball);

  const mixer = new THREE.AnimationMixer(root);
  /* the head's shape (setLook face): the clips key every bone's scale, so it
     is laid on after each mixer step, however the mixer is driven */
  const headBone = bones.head || null;
  const headRest = headBone ? headBone.scale.clone() : null;
  /* the mouth: the jaw bone (lower lip, chin, jaw line, beard) hinges open about
     its own X axis. setMouth(0..1) holds it; setTalking(true) runs a speech
     rhythm (syllables in phrases, short pauses) until switched off */
  const jaw = bones.jaw || null;
  const jawRest = jaw ? jaw.quaternion.clone() : null;
  const JAW_OPEN = -0.21;                 /* radians at full open (about 12 degrees) */
  const mouth = { held: 0, talking: false, t: Math.random() * 10, now: 0, seed: Math.random() * 6.283 };
  const _qJaw = new THREE.Quaternion(), _xAxis = new THREE.Vector3(1, 0, 0);
  function speech(t, s) {
    const syll = Math.max(0, Math.sin(t * 25.1 + s)) ** 0.7;                         /* ~4 syllables a second */
    const stress = 0.55 + 0.45 * Math.sin(t * 7.3 + s * 2.1);
    const phrase = Math.sin(t * 1.9 + s * 0.7) + 0.6 * Math.sin(t * 0.83 + s);     /* pauses between phrases */
    return syll * stress * THREE.MathUtils.smoothstep(phrase, -0.9, -0.4);
  }
  function poseJaw(dt) {
    if (!jaw) return;
    mouth.t += dt;
    const want = mouth.talking ? speech(mouth.t, mouth.seed) : mouth.held;
    /* the jaw eases towards its target, a little faster opening than closing */
    const rate = want > mouth.now ? 28 : 16;
    mouth.now += (want - mouth.now) * Math.min(1, dt * rate);
    jaw.quaternion.copy(jawRest).multiply(_qJaw.setFromAxisAngle(_xAxis, JAW_OPEN * mouth.now));
  }
  /* where he looks: setLookAt(point, weight) each frame turns the neck and
     head (on top of whatever the clip does) towards a point in the world,
     usually the ball. Called with nothing, or not called in a frame, the turn
     eases back to the clip's own head. The face points along +Z in the rest
     pose (root at the origin, unturned); that is measured once per bone. */
  const gaze = { at: new THREE.Vector3(), want: 0, w: 0, fresh: false, saved: [] };
  const GAZE = [[bones.neck, 0.35, 0.55], [headBone, 1, 0.95]].filter(([b]) => b)
    .map(([bone, share, max]) => {
      const q = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
      return { bone, share, max, fwd: new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize() };
    });
  const _gp = new THREE.Vector3(), _gf = new THREE.Vector3(), _gq = new THREE.Quaternion(), _gi = new THREE.Quaternion();
  function poseGaze(dt) {
    let want = gaze.fresh ? gaze.want : 0;
    /* a target behind him is let go, not chased round over the shoulder (the
       head twisted backwards while he walked away from the ball) */
    if (want > 0) {
      const base = GAZE[0].bone;           /* its forward is in its own space, as the clip poses it */
      base.updateWorldMatrix(true, false);
      _gf.copy(GAZE[0].fwd).transformDirection(base.matrixWorld);
      _gp.setFromMatrixPosition(base.matrixWorld);
      _gp.subVectors(gaze.at, _gp).normalize();
      const off = Math.acos(THREE.MathUtils.clamp(_gf.dot(_gp), -1, 1));
      want *= 1 - THREE.MathUtils.smoothstep(off, 1.4, 1.9);
    }
    gaze.fresh = false;
    if (dt > 0) gaze.w += (want - gaze.w) * Math.min(1, dt * 7);
    if (gaze.w < 0.01) return;
    for (const g of GAZE) {
      const b = g.bone;
      b.parent.updateWorldMatrix(true, false);
      _gp.copy(gaze.at);
      b.parent.worldToLocal(_gp).sub(b.position).normalize();
      _gf.copy(g.fwd).applyQuaternion(b.quaternion);
      _gq.setFromUnitVectors(_gf, _gp);
      /* each bone turns at most `max` radians, and only its share of the way */
      const ang = 2 * Math.acos(Math.min(1, Math.abs(_gq.w)));
      const k = Math.min(1, ang > 1e-4 ? g.max / ang : 1) * g.share * gaze.w;
      _gi.identity().slerp(_gq, k);
      b.quaternion.premultiply(_gi);
    }
  }
  /* The bat in the hands through a blend. Each clip keeps the hands on the
     handle, but a cross-fade blends the bat (a bone of its own) and the arm
     joints separately, so they part company: fading from a high finish to the
     bat resting by his side the bat floated up to 40 cm off the hand. While two
     clips blend, the bat is put back on the hand that holds it in both, with
     the grip it has in the stance (every clip keeps to that grip), and the
     correction fades with the blend so neither end pops. */
  let gripRel = null;                              /* hand -> bat, per hand, from the stance */
  const _bm = new THREE.Matrix4(), _bp = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bs = new THREE.Vector3();
  function holdOf(a) { const i = rig.manifest.clips[a.getClip().name]; return i && i.hold; }
  function keepBatInHand() {
    if (!bones.bat || !rig.clips.stance) return;
    const live = mixer._actions.filter((a) => mixer._isActiveAction(a) && a.getEffectiveWeight() > 1e-3);
    if (live.length !== 2) return;
    const h0 = holdOf(live[0]), h1 = holdOf(live[1]);
    const has = (h, S) => h === "both" || h === S;
    const S = has(h0, "R") && has(h1, "R") ? "R" : has(h0, "L") && has(h1, "L") ? "L" : null;
    if (!S || !gripRel) return;
    const w0 = live[0].getEffectiveWeight(), w1 = live[1].getEffectiveWeight();
    const k = Math.min(1, 14 * (w0 / (w0 + w1)) * (w1 / (w0 + w1)));
    if (k < 1e-3) return;
    root.updateMatrixWorld(true);
    _bm.copy(bones.bat.parent.matrixWorld).invert().multiply(bones["hand_" + S].matrixWorld).multiply(gripRel[S]);
    _bm.decompose(_bp, _bq, _bs);
    bones.bat.position.lerp(_bp, k);
    bones.bat.quaternion.slerp(_bq, k);
  }
  const step = mixer.update.bind(mixer);
  mixer.update = (dt) => {
    /* the clips may not key every bone every frame: undo last frame's gaze first */
    for (const [i, g] of GAZE.entries()) if (gaze.saved[i]) g.bone.quaternion.copy(gaze.saved[i]);
    step(dt);
    if (bat) keepBatInHand();
    if (headBone && look.face) headBone.scale.set(headRest.x * look.face.w, headRest.y * look.face.h, headRest.z * look.face.d);
    poseJaw(dt);
    GAZE.forEach((g, i) => { (gaze.saved[i] ||= new THREE.Quaternion()).copy(g.bone.quaternion); });
    poseGaze(dt);
    return mixer;
  };
  let current = null;
  function play(name, { fade = 0.2, loop } = {}) {
    const clip = rig.clips[name];
    if (!clip) throw new Error("unknown clip " + name);
    const info = rig.manifest.clips[name];
    const action = mixer.clipAction(clip);
    const looping = loop ?? info.loop;
    action.reset();
    action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = !looping;
    const fadeFrom = current && current !== action && fade > 0 ? current : null;
    /* only two clips ever count: the new one and the one it fades from. Any
       other still running (a clamped one-shot, a fade cut short, a clip
       another controller started on the same player) is stopped; before,
       they kept their full weight and the pose became a blend of five clips
       (the bowler stood off his feet, turned 70° away) */
    /* over a copy: stop() reorders mixer._actions (the stopped one is swapped
       to the end of the active ones), so walking the live list skipped the
       action swapped into its place. That one kept full weight and was blended
       in: the bowler's run-up and delivery took a share of whatever he did
       last ball (standing, walking back), so they changed from ball to ball
       and the release point moved by up to 0.7 m. Any action still scheduled
       counts too: one held with timeScale 0 is not "running" but still blends */
    for (const a of [...mixer._actions]) if (a !== action && a !== fadeFrom && (a.isScheduled() || a.isRunning() || a.enabled && a.getEffectiveWeight() > 0)) a.stop();
    if (fadeFrom) action.crossFadeFrom(fadeFrom, fade, false);
    action.play();
    current = action;
    return action;
  }
  /* the stance grip, measured once: each hand's place on the bat */
  if (bat && rig.clips.stance) {
    const a = mixer.clipAction(rig.clips.stance);
    a.reset().play(); step(0); root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4();
    gripRel = {};
    for (const S of ["L", "R"]) gripRel[S] = inv.copy(bones["hand_" + S].matrixWorld).invert().multiply(bones.bat.matrixWorld).clone();
    a.stop();
  }
  return {
    role, root, bones, mixer, play, bat, ball, lods,
    get action() { return current; },
    setLod(i) { lodNow = i; lods.forEach((m, k) => { m.visible = k === i; }); showLook(); },
    setKit(k) { kitNow = k; applyPalette(); },
    /* { hair: crop|buzz|quiff|swept|parted|curly|afro|hightop|long|bun|shoulder|bob|longfall (story cast)|bald,
         beard: null|goatee|full|moustache, cap: bool (fielders), hat: cap|mint|bucket|panama (the cap's style), hairColor,
         glasses: null|aviator|square, watch: null|digital|leather, wrist: null|band|bracelet,
         face: { w, h, d } head-shape scales near 1 } */
    setLook(next = {}) {
      const colour = look.hairColor;
      Object.assign(look, next);
      showLook();
      if (look.hairColor !== colour) applyPalette();
      if (headBone) {
        const f = look.face || { w: 1, h: 1, d: 1 };
        headBone.scale.set(headRest.x * f.w, headRest.y * f.h, headRest.z * f.d);
      }
    },
    get look() { return { ...look }; },
    /* mouth open 0..1 (held until changed), or a running speech rhythm */
    setMouth(open) { mouth.held = Math.max(0, Math.min(1, open)); },
    setTalking(on) { mouth.talking = !!on; },
    /* look at a world point this frame (weight 0..1); skip a frame and he looks away */
    setLookAt(point, weight = 1) {
      if (!point) { gaze.fresh = false; return; }
      gaze.at.set(point.x, point.y ?? 1.5, point.z);
      gaze.want = weight;
      gaze.fresh = true;
    },
    get talking() { return mouth.talking; },
    update(dt) { mixer.update(dt); }
  };
}
