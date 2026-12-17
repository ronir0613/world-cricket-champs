/* ==========================================================================
   Career Mode phone object: the Mint "Modern Smartphone" (CC0, see
   assets/props/SOURCES-phone.txt) on a small three.js canvas, with a live
   lock screen drawn on a canvas texture. It sits on the hub, sways a
   little, and buzzes when something new arrives. Clicking it is handled by
   the page; this module only draws.

   If WebGL or the model fails, mount() resolves to null and the page keeps
   its flat phone button, so nothing depends on 3D.
   ========================================================================== */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const MODEL_URL = "assets/props/phone.glb";
let modelPromise = null;
function loadModel() {
  if (!modelPromise) modelPromise = new GLTFLoader().loadAsync(MODEL_URL).then((g) => g.scene);
  return modelPromise;
}

export async function mountPhone(canvas, { reduced = false } = {}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
  catch (_) { return null; }
  let source;
  try { source = await loadModel(); } catch (_) { renderer.dispose(); return null; }

  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x1a2338, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(2, 3, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.2); rim.position.set(-3, 1, -2); scene.add(rim);

  /* the model: centre it, stand it up, face its screen to the camera */
  const phone = source.clone(true);
  const box = new THREE.Box3().setFromObject(phone);
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  phone.position.sub(centre);
  const holder = new THREE.Group();
  holder.add(phone);
  holder.rotation.y = Math.PI; /* the Mint model's screen faces -Z */
  const pivot = new THREE.Group();
  pivot.add(holder);
  scene.add(pivot);

  /* lock screen: a canvas texture laid just above the glass */
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 360; screenCanvas.height = 740;
  const texture = new THREE.CanvasTexture(screenCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(size.x * 0.86, size.y * 0.92),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
  );
  glass.position.set(0, 0, size.z / 2 + 0.004);
  pivot.add(glass);

  const fit = size.y * 1.12;
  camera.position.set(0, 0, fit / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
  camera.lookAt(0, 0, 0);

  function resize() {
    const w = canvas.clientWidth || 160, h = canvas.clientHeight || 220;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();

  function drawScreen({ time = "", date = "", count = 0, lines = [] } = {}) {
    const c = screenCanvas.getContext("2d"), W = screenCanvas.width, H = screenCanvas.height;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#14284d"); g.addColorStop(1, "#070d1a");
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = "#eef2f8"; c.textAlign = "center";
    c.font = "600 26px Barlow, sans-serif"; c.fillText(date, W / 2, 120);
    c.font = "700 96px 'Barlow Condensed', sans-serif"; c.fillText(time, W / 2, 220);
    let y = 300;
    lines.slice(0, 3).forEach((line) => {
      c.fillStyle = "rgba(255,255,255,.12)"; c.fillRect(24, y, W - 48, 92);
      c.fillStyle = "#2bb673"; c.fillRect(24, y, 6, 92);
      c.textAlign = "left"; c.fillStyle = "#9aa8bf"; c.font = "600 20px Barlow, sans-serif";
      c.fillText(line.from.slice(0, 26), 44, y + 34);
      c.fillStyle = "#eef2f8"; c.font = "600 22px Barlow, sans-serif";
      c.fillText(line.text.length > 26 ? `${line.text.slice(0, 25)}…` : line.text, 44, y + 68);
      y += 106;
    });
    if (!lines.length) { c.textAlign = "center"; c.fillStyle = "#9aa8bf"; c.font = "500 22px Barlow, sans-serif"; c.fillText("No new notifications", W / 2, 340); }
    if (count) {
      c.textAlign = "center"; c.fillStyle = "#e8b64c"; c.font = "700 24px Barlow, sans-serif";
      c.fillText(`${count} unread`, W / 2, H - 60);
    }
    texture.needsUpdate = true;
  }

  let raf = 0, buzzUntil = 0, running = true;
  const clock = new THREE.Clock();
  function frame() {
    if (!running) return;
    const t = clock.getElapsedTime();
    pivot.rotation.y = reduced ? -0.28 : -0.28 + Math.sin(t * 0.6) * 0.12;
    pivot.rotation.x = reduced ? 0.06 : 0.06 + Math.sin(t * 0.45) * 0.03;
    const now = performance.now();
    pivot.position.x = now < buzzUntil ? Math.sin(now * 0.09) * 0.012 : 0;
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  frame();
  const ro = new ResizeObserver(resize); ro.observe(canvas);

  return {
    update: drawScreen,
    buzz() { if (!reduced) buzzUntil = performance.now() + 700; },
    pause() { running = false; cancelAnimationFrame(raf); },
    resume() { if (!running) { running = true; frame(); } },
    dispose() { running = false; cancelAnimationFrame(raf); ro.disconnect(); texture.dispose(); renderer.dispose(); }
  };
}
