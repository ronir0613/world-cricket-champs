/* ==========================================================================
   A look at the game's grounds for the Venue guide: a still for each
   venue card, and a live view that slowly circles the ground and can be
   dragged to look around. venue: a CWC27 ground id (grounds.js), or none
   for the WCC Arena.
   ========================================================================== */
import * as THREE from "three";
import { buildWorld } from "./world.js?v=36";
import { GROUNDS } from "./grounds.js?v=25";

const QUALITY = { pixelRatio: 1, shadows: false, shadowSize: 1024, segments: 64 };
const CENTRE = new THREE.Vector3(0, 6, 10);

function makeView(width, height, venue) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const world = buildWorld(renderer, QUALITY, venue ? { venue, title: "CWC27" } : {});
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 1500);
  return { renderer, world, camera };
}

/* angle 0 looks down the pitch from behind the bowler; height in metres */
function place(camera, angle, height, distance) {
  camera.position.set(Math.sin(angle) * distance, height, CENTRE.z + Math.cos(angle) * distance);
  camera.lookAt(CENTRE);
}

function disposeWorld(world) {
  world.scene.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
    for (const m of mats) { for (const key of ["map", "emissiveMap"]) if (m[key]) m[key].dispose(); m.dispose(); }
  });
}
function dispose(view) {
  disposeWorld(view.world);
  view.renderer.dispose();
  view.renderer.forceContextLoss();
}

/* One renderer for all the stills: its shaders compile once and are reused
   from ground to ground. Let go a little after the last still is made. */
let stillRenderer = null, stillIdle = 0, pending = 0;
function stillView(venue) {
  clearTimeout(stillIdle);
  if (!stillRenderer) {
    stillRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    stillRenderer.setPixelRatio(1);
    stillRenderer.setSize(720, 405, false);
    stillRenderer.outputColorSpace = THREE.SRGBColorSpace;
    stillRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  const world = buildWorld(stillRenderer, QUALITY, venue ? { venue, title: "CWC27" } : {});
  return { renderer: stillRenderer, world, camera: new THREE.PerspectiveCamera(42, 720 / 405, 0.5, 1500) };
}
function releaseStillRenderer() {
  clearTimeout(stillIdle);
  stillIdle = setTimeout(() => {
    if (pending || !stillRenderer) return;
    stillRenderer.dispose();
    stillRenderer.forceContextLoss();
    stillRenderer = null;
  }, 4000);
}

/* A JPEG of the ground from high in the corner of the stand. Stills are
   made one at a time (each needs its own ground built) and kept. */
const stills = new Map();
let queue = Promise.resolve();
/* kept between visits (small JPEGs, about 60 KB each); a new version
   prefix when the grounds change, and older ones are cleared */
const STILL_PREFIX = "wcc-ground-still-v12-";
const STILL_KEY = (venue) => STILL_PREFIX + (venue || "arena");
/* never let the stills crowd out the game's saves: a fixed share of storage */
const STILL_BUDGET = 2000000;
function storedStills() {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) { const key = localStorage.key(i); if (key.startsWith(STILL_PREFIX)) n += localStorage.getItem(key).length; }
  return n;
}
let swept = false;
function sweepOldStills() {
  if (swept) return;
  swept = true;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith("wcc-ground-still-") && !key.startsWith(STILL_PREFIX)) localStorage.removeItem(key);
    }
  } catch (_) { /* storage blocked */ }
}
export function stadiumStill(venue = "") {
  if (!stills.has(venue)) {
    /* kept between visits, so the guide opens instantly next time */
    sweepOldStills();
    let kept = null;
    try { kept = localStorage.getItem(STILL_KEY(venue)); } catch (_) { /* storage blocked */ }
    if (kept) { stills.set(venue, Promise.resolve(kept)); return stills.get(venue); }
    pending++;
    const job = queue.then(() => new Promise((resolve) => {
      /* let the page paint between grounds */
      setTimeout(() => {
        const view = stillView(venue);
        /* high outside the ground; a giant bowl sets its own height to see over its roof */
        const [h, d] = (GROUNDS[venue] && GROUNDS[venue].still) || [82, 165];
        place(view.camera, 1.2, h, d);
        view.world.update(3, 0);
        view.renderer.render(view.world.scene, view.camera);
        const url = view.renderer.domElement.toDataURL("image/jpeg", 0.72);
        disposeWorld(view.world);
        if (!--pending) releaseStillRenderer();
        try { if (storedStills() + url.length < STILL_BUDGET) localStorage.setItem(STILL_KEY(venue), url); } catch (_) { /* full or blocked: fine */ }
        resolve(url);
      }, 30);
    }));
    queue = job.catch(() => {});
    stills.set(venue, job);
  }
  return stills.get(venue);
}

/* Live view inside `host`. Returns { destroy }. */
export function mountStadiumView(host, venue, name = "the WCC Arena") {
  const rect = host.getBoundingClientRect();
  const view = makeView(Math.max(320, rect.width), Math.max(200, rect.height), venue);
  const canvas = view.renderer.domElement;
  canvas.className = "venue-3d-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `3D view of ${name}. Drag to look around.`);
  host.appendChild(canvas);

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let angle = 2.5, height = 22, drag = null, idleSince = 0, running = true, last = performance.now(), clock = 0;

  const onDown = (event) => { drag = { x: event.clientX, y: event.clientY, angle, height }; canvas.setPointerCapture(event.pointerId); };
  const onMove = (event) => {
    if (!drag) return;
    angle = drag.angle - (event.clientX - drag.x) * 0.008;
    height = THREE.MathUtils.clamp(drag.height + (event.clientY - drag.y) * 0.15, 4, 60);
  };
  const onUp = () => { drag = null; idleSince = clock; };
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);

  const resize = () => {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    view.renderer.setSize(r.width, r.height, false);
    view.camera.aspect = r.width / r.height;
    view.camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function frame(now) {
    if (!running) return;
    if (!canvas.isConnected) { api.destroy(); return; }   /* page left without cleanup */
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    /* drift round the ground unless the viewer is looking around */
    if (!drag && !reduceMotion && clock - idleSince > 2) angle += dt * 0.08;
    place(view.camera, angle, height, 74);
    view.world.update(clock, dt);
    view.renderer.render(view.world.scene, view.camera);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const api = {
    destroy() {
      if (!running) return;
      running = false;
      observer.disconnect();
      canvas.remove();
      dispose(view);
    }
  };
  return api;
}

/* ---------------------------------------------------------------------------
   Story Mode backdrops: the ground from where a scene happens, at the scene's
   hour, with nobody in it. from / to are world points (metres); the novel
   screen works them out from the story spots. Kept in memory for the session.
   ------------------------------------------------------------------------- */
const sceneStills = new Map();
let sceneRenderer = null;
export function sceneStill(venue = "", { from = [-52, 1.7, 13], to = [-120, 9, 22], hour = 15, title = "", boards = null, width = 1280, height = 720, fov = 46 } = {}) {
  const key = JSON.stringify([venue, from, to, hour, title, boards, width, height, fov]);
  if (!sceneStills.has(key)) {
    const job = queue.then(() => new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          if (!sceneRenderer) {
            sceneRenderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
            sceneRenderer.setPixelRatio(1);
            sceneRenderer.outputColorSpace = THREE.SRGBColorSpace;
            sceneRenderer.toneMapping = THREE.ACESFilmicToneMapping;
          }
          sceneRenderer.setSize(width, height, false);
          const world = buildWorld(sceneRenderer, { ...QUALITY, segments: 96 }, venue ? { venue, title: title || "CWC27", boards } : {});
          world.setTimeOfDay(hour);
          const camera = new THREE.PerspectiveCamera(fov, width / height, 0.3, 1500);
          camera.position.set(...from);
          camera.lookAt(new THREE.Vector3(...to));
          world.update(3, 0);
          sceneRenderer.render(world.scene, camera);
          const url = sceneRenderer.domElement.toDataURL("image/jpeg", 0.86);
          disposeWorld(world);
          resolve(url);
        } catch (err) { reject(err); }
      }, 20);
    }));
    queue = job.catch(() => {});
    sceneStills.set(key, job);
    job.catch(() => sceneStills.delete(key));
  }
  return sceneStills.get(key);
}
