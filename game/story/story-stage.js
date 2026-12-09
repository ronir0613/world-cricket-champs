/* ==========================================================================
   Story Mode's 3D scenes: the cast stands together at a spot of a ground
   (by the boundary, in front of the dugout, out in the middle), the camera
   cuts between them, the one speaking moves his mouth (rig.js jaw bone) and
   the line runs as a subtitle. Choices pause the scene for the player.

   const stage = await createStage(host, { venue, hour, spot, people, reduceMotion })
     people: [{ id, name, short, role ("bowler" | "fielder"), kit (rig palette),
                look (rig setLook) }]
   await stage.play(lines, { resolve, onChoice })
     lines: [{ who, text, shot } | { choice: { prompt, options } }]
       who "caption" shows a place card over a wide shot
     resolve(text) -> string    (story-state textOf)
     onChoice(option)           the player's pick; its reply lines play next
   stage.destroy()
   ========================================================================== */
import * as THREE from "three";
import { buildWorld } from "../world.js?v=36";
import { loadRig } from "../rig.js?v=9";
import { SPOTS as SPOT_TABLE } from "./spots.js?v=1";

const QUALITY = { pixelRatio: 1, shadows: true, shadowSize: 1024, segments: 96 };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const TONES = { calm: "Calm", balanced: "Balanced", fiery: "Fiery" };
/* where the scene happens: a centre and the way the camera looks (towards
   the stands behind them) */
/* where the scene happens: game/story/spots.js */
const SPOTS = Object.fromEntries(Object.entries(SPOT_TABLE).map(([k, v]) => [k, { at: V3(...v.at), face: V3(...v.face) }]));

export async function createStage(host, { venue = "", hour = 15, spot = "boundary", people = [], boards = null, reduceMotion = false } = {}) {
  const box = document.createElement("div");
  box.className = "st-root";
  box.innerHTML = `
    <canvas class="st-canvas" aria-hidden="true"></canvas>
    <div class="st-bar st-bar-top"></div><div class="st-bar st-bar-bottom"></div>
    <div class="st-place" hidden><p class="st-place-kicker">Story Mode</p><h2 class="st-place-title"></h2></div>
    <div class="st-sub" aria-live="polite" hidden><b class="st-who"></b><p class="st-text"></p><span class="st-next" aria-hidden="true">Enter</span></div>
    <div class="st-choice" role="dialog" aria-modal="false" aria-labelledby="stPrompt" hidden>
      <p class="st-prompt" id="stPrompt"></p>
      <div class="st-options"></div>
    </div>
    <button type="button" class="st-skip">Skip scene <kbd>Esc</kbd></button>`;
  host.appendChild(box);
  const q = (s) => box.querySelector(s);
  const canvas = q(".st-canvas");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const world = buildWorld(renderer, QUALITY, venue ? { venue, title: "LANCASHIRE CRICKET", boards } : {});
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 1500);
  const where = SPOTS[spot] || SPOTS.boundary;
  const C = where.at.clone();
  const F = where.face.clone().normalize();             /* from the camera side towards the people */
  const R = V3(-F.z, 0, F.x);                            /* the camera's right */
  /* the sun's shadows fall where the people are */
  world.sun.target.position.copy(C);
  world.sun.shadow.camera.left = -6; world.sun.shadow.camera.right = 6; world.sun.shadow.camera.top = 6; world.sun.shadow.camera.bottom = -6;
  world.sun.shadow.camera.updateProjectionMatrix();
  world.setTimeOfDay(hour);

  /* ---------- the people ---------- */
  const rig = await loadRig();
  const cast = new Map();
  const n = people.length;
  const made = await Promise.all(people.map((p) => rig.createPlayer(p.role || "bowler", { kit: p.kit, lod: 0 })));
  people.forEach((p, i) => {
    const player = made[i];
    if (p.look) player.setLook({ cap: false, ...p.look });
    /* a shallow arc, open to the camera */
    const lat = (i - (n - 1) / 2) * (n > 3 ? 1.0 : 1.15);
    const pos = C.clone().addScaledVector(R, lat).addScaledVector(F, Math.abs(lat) * 0.32 - 0.2);
    player.root.position.copy(pos);
    world.scene.add(player.root);
    const action = player.play(p.clip || "field_idle", { fade: 0 });
    action.time = Math.random() * 3;
    cast.set(p.id, { ...p, player, pos, yaw: 0, want: 0 });
  });
  const centroid = C.clone().addScaledVector(F, 0.1);
  for (const c of cast.values()) { c.yaw = c.want = yawTo(c.pos, centroid.clone().addScaledVector(F, -1.6)); c.player.root.rotation.y = c.yaw; }

  function yawTo(from, to) { return Math.atan2(to.x - from.x, to.z - from.z); }
  const tmp = new THREE.Vector3();
  function head(c) {
    const b = c.player.bones.head;
    if (b) { c.player.root.updateMatrixWorld(true); return b.getWorldPosition(tmp.clone()).add(V3(0, 0.08, 0)); }
    return c.pos.clone().add(V3(0, 1.68, 0));
  }
  const fwdOf = (c) => V3(Math.sin(c.yaw), 0, Math.cos(c.yaw));
  /* everyone turns to the one talking; he turns to whoever he is talking to */
  function face(speaker, listener) {
    for (const c of cast.values()) {
      const to = c === speaker ? (listener ? listener.pos : centroid.clone().addScaledVector(F, -2)) : speaker.pos;
      c.want = yawTo(c.pos, to);
    }
  }

  /* ---------- camera shots ---------- */
  const cam = { from: V3(), to: V3(), fov: 34, drift: V3(), t0: 0, len: 4 };
  function shot(kind, speaker, listener) {
    const s = speaker, l = listener || [...cast.values()].find((c) => c !== s) || s;
    const hs = head(s), hl = head(l);
    let from, to, fov;
    if (kind === "close") {
      const f = V3(Math.sin(s.want), 0, Math.cos(s.want));
      const side = V3(-f.z, 0, f.x);
      from = hs.clone().addScaledVector(f, 1.55).addScaledVector(side, 0.32).add(V3(0, -0.04, 0));
      to = hs.clone().add(V3(0, -0.06, 0));
      fov = 30;
    } else if (kind === "ots") {
      const f = V3(Math.sin(l.want), 0, Math.cos(l.want));
      const side = V3(-f.z, 0, f.x);
      from = hl.clone().addScaledVector(f, -0.8).addScaledVector(side, 0.42).add(V3(0, 0.06, 0));
      to = hs.clone().add(V3(0, -0.08, 0));
      fov = 32;
    } else if (kind === "two") {
      const mid = hs.clone().add(hl).multiplyScalar(0.5);
      const span = hs.distanceTo(hl);
      from = mid.clone().addScaledVector(F, -(2.6 + span * 0.9)).addScaledVector(R, 0.4).add(V3(0, -0.15, 0));
      to = mid.clone().add(V3(0, -0.2, 0));
      fov = 34;
    } else {
      from = C.clone().addScaledVector(F, -7.5).addScaledVector(R, 1.6).add(V3(0, 2.3, 0));
      to = C.clone().add(V3(0, 1.1, 0));
      fov = 38;
    }
    cam.from.copy(from); cam.to.copy(to); cam.fov = fov;
    cam.drift.copy(R).multiplyScalar(kind === "wide" ? 0.6 : 0.12);
    cam.t0 = clock; cam.len = 6;
  }

  /* ---------- the loop ---------- */
  let clock = 0, last = performance.now(), running = true, raf = 0;
  const resize = () => {
    const w = box.clientWidth || innerWidth, h = box.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(box);
  resize();
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    for (const c of cast.values()) {
      let d = c.want - c.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      c.yaw += d * Math.min(1, dt * 4);
      c.player.root.rotation.y = c.yaw;
      c.player.update(dt);
    }
    const k = reduceMotion ? 0 : Math.min(1, (clock - cam.t0) / cam.len);
    camera.position.copy(cam.from).addScaledVector(cam.drift, k);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(cam.to);
    world.update(clock, dt);
    renderer.render(world.scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  /* ---------- input: next line, choices, skip ---------- */
  let advance = null, skipping = false, choosing = null;
  const next = () => { if (advance) advance(); };
  const onKey = (e) => {
    /* the scene owns the keyboard: nothing reaches the menus underneath */
    e.stopImmediatePropagation();
    if (choosing) {
      const i = "123".indexOf(e.key);
      if (i >= 0) { e.preventDefault(); choosing(i); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); skipping = true; next(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); next(); }
  };
  document.addEventListener("keydown", onKey, true);
  canvas.addEventListener("click", next);
  q(".st-sub").addEventListener("click", next);
  q(".st-skip").addEventListener("click", () => { skipping = true; next(); });

  const wait = (ms) => new Promise((resolve) => {
    if (skipping) { resolve(); return; }
    let done = false;
    const finish = () => { if (done) return; done = true; advance = null; clearTimeout(t); resolve(); };
    const t = setTimeout(finish, ms);
    setTimeout(() => { if (!done) advance = finish; }, 300);
  });

  async function sayLine(line, resolve, lastSpeaker) {
    if (line.who === "caption") {
      shot("wide", [...cast.values()][0]);
      q(".st-sub").hidden = true;
      q(".st-place-title").textContent = resolve(line.text);
      q(".st-place").hidden = false;
      await wait(3600);
      q(".st-place").hidden = true;
      return lastSpeaker;
    }
    const s = cast.get(line.who);
    if (!s) return lastSpeaker;
    const listener = s.id === "jake" ? (lastSpeaker && lastSpeaker !== s ? lastSpeaker : [...cast.values()].find((c) => c.id !== "jake")) : cast.get("jake") || lastSpeaker;
    face(s, listener);
    const text = resolve(line.text);
    shot(line.shot || "two", s, listener);
    q(".st-who").textContent = s.short || s.name;
    q(".st-text").textContent = text;
    q(".st-sub").hidden = false;
    const words = text.split(/\s+/).length;
    s.player.setTalking(true);
    const talk = setTimeout(() => s.player.setTalking(false), Math.min(7000, 450 + words * 260));
    await wait(Math.max(2200, 1300 + words * 330));
    clearTimeout(talk);
    s.player.setTalking(false);
    return s;
  }

  function ask(choice) {
    const jake = cast.get("jake");
    if (jake) { face(jake, [...cast.values()].find((c) => c.id !== "jake")); shot("close", jake); }
    q(".st-sub").hidden = true;
    q(".st-prompt").textContent = choice.prompt || "Your reply";
    q(".st-options").innerHTML = choice.options.map((o, i) => `
      <button type="button" class="st-option st-tone-${o.tone}" data-i="${i}">
        <span class="st-option-key" aria-hidden="true">${i + 1}</span>
        <span class="st-option-tone">${TONES[o.tone] || o.tone}</span>
        <span class="st-option-text">${escapeHtml(o.text)}</span>
      </button>`).join("");
    q(".st-choice").hidden = false;
    const first = q(".st-option");
    if (first) first.focus();
    /* an Enter still held from skipping lines must not pick the focused reply */
    const opened = performance.now();
    return new Promise((resolve) => {
      choosing = (i) => {
        if (!choice.options[i] || performance.now() - opened < 700) return;
        choosing = null;
        q(".st-choice").hidden = true;
        resolve(choice.options[i]);
      };
      q(".st-options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) choosing(+b.dataset.i); };
    });
  }

  async function play(lines, { resolve = (t) => String(t || ""), onChoice = () => {} } = {}) {
    let lastSpeaker = null;
    shot("wide", [...cast.values()][0]);
    await new Promise((r) => setTimeout(r, reduceMotion ? 200 : 900));
    for (const line of lines) {
      if (!running) return;
      if (line.choice) {
        /* a skip runs on to the next choice: choices are never made for you */
        skipping = false;
        const option = await ask(line.choice);
        onChoice(option);
        for (const reply of option.reply || []) { if (!running) return; lastSpeaker = await sayLine(reply, resolve, lastSpeaker); }
        continue;
      }
      lastSpeaker = await sayLine(line, resolve, lastSpeaker);
    }
    q(".st-sub").hidden = true;
  }

  function destroy() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    observer.disconnect();
    document.removeEventListener("keydown", onKey, true);
    world.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) [].concat(obj.material).forEach((m) => { if (m.map && !m.map.isCanvasTexture) m.map.dispose(); m.dispose(); });
    });
    renderer.dispose();
    box.remove();
  }

  return { play, destroy, get cast() { return cast; } };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
