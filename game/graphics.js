/* Graphics levels for the 3D screens (matches, nets).
   Settings > Display > Graphics picks Auto or one of five levels.
   Auto starts from what the device says about itself, and steps down for
   next time if a match runs slowly (watchFrames).

   pixelRatio  the most screen pixels per CSS pixel (capped by the device's own)
   shadows     the sun / floodlight key casts shadows; shadowSize is its map
   segments    how round the stadium's circles are
   reflections players, bat and ball reflect the sky (world.js skyReflections)
   envSize     the size of that reflection map's cube faces
   crowd       3D fans in the stands: 0 painted only, 1 simple in the front tier, 2 detailed in the front tier, 3 every tier (crowd.js)
   beams       floodlight beams and glare round the lamp heads under lights (world.js) */

export const GRAPHICS = {
  verylow: { label: "Very low", pixelRatio: 0.75, antialias: false, shadows: false, shadowSize: 512, segments: 32, reflections: false, envSize: 0, crowd: 0, beams: false },
  low: { label: "Low", pixelRatio: 1, antialias: false, shadows: false, shadowSize: 512, segments: 40, reflections: false, envSize: 0, crowd: 0, beams: false },
  medium: { label: "Medium", pixelRatio: 1.5, antialias: true, shadows: true, shadowSize: 1024, segments: 56, reflections: true, envSize: 32, crowd: 1, beams: true },
  high: { label: "High", pixelRatio: 2, antialias: true, shadows: true, shadowSize: 2048, segments: 96, reflections: true, envSize: 64, crowd: 2, beams: true },
  veryhigh: { label: "Very high", pixelRatio: 3, antialias: true, shadows: true, shadowSize: 4096, segments: 128, reflections: true, envSize: 128, crowd: 3, beams: true }
};
export const ORDER = ["verylow", "low", "medium", "high", "veryhigh"];
const LEARNED_KEY = "wcc-graphics-auto";

/* the device's own starting level, before any frame has been timed.
   Auto never starts on Very low or Very high: those are chosen by hand. */
export function deviceLevel(env = globalThis) {
  const nav = env.navigator || {};
  const memory = nav.deviceMemory || 8;
  const cores = nav.hardwareConcurrency || 8;
  const coarse = env.matchMedia ? env.matchMedia("(pointer: coarse)").matches : false;
  const short = Math.min(env.innerWidth || 1280, env.innerHeight || 800) < 600;
  if (memory <= 3 || cores <= 4) return "low";
  if (coarse || short) return "medium";
  return "high";
}

function learned() {
  try { return localStorage.getItem(LEARNED_KEY); } catch (_) { return null; }
}

/* settings.graphics: "auto" (default) | one of ORDER */
export function graphicsLevel(settings = {}) {
  if (GRAPHICS[settings.graphics]) return settings.graphics;
  const start = deviceLevel();
  const slow = learned();
  /* auto never goes above what a slow match taught it */
  return GRAPHICS[slow] && ORDER.indexOf(slow) < ORDER.indexOf(start) ? slow : start;
}

export function graphicsFor(settings = {}) {
  const level = graphicsLevel(settings);
  const g = GRAPHICS[level];
  const dpr = globalThis.devicePixelRatio || 1;
  return { ...g, level, auto: !GRAPHICS[settings.graphics], pixelRatio: Math.min(dpr, g.pixelRatio) };
}

/* Time the frames of a running scene. On Auto, if the first few seconds of
   play average under 28 fps, drop the resolution now and start a level lower
   next time. Call tick(dt) every frame; frames over a quarter second (a
   hidden tab, a pause) are not counted. */
export function watchFrames(renderer, quality, { minFps = 28, frames = 240 } = {}) {
  let n = 0, total = 0, done = !quality.auto || ORDER.indexOf(quality.level) <= 0;
  return {
    tick(dt) {
      if (done || !(dt > 0) || dt > 0.25) return;
      n++; total += dt;
      if (n < frames) return;
      done = true;
      const fps = n / total;
      if (fps >= minFps) return;
      renderer.setPixelRatio(1);
      const lower = ORDER[Math.max(0, ORDER.indexOf(quality.level) - 1)];
      try { localStorage.setItem(LEARNED_KEY, lower); } catch (_) { /* not remembered */ }
    }
  };
}
