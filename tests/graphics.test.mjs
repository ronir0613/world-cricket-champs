import test from "node:test";
import assert from "node:assert/strict";
import { deviceLevel, graphicsFor, watchFrames } from "../game/graphics.js";

const env = (memory, cores, coarse, w = 1280, h = 800) => ({
  navigator: { deviceMemory: memory, hardwareConcurrency: cores },
  matchMedia: () => ({ matches: coarse }), innerWidth: w, innerHeight: h
});

test("device level: budget phones start on Low, phones on Medium, desktops on High", () => {
  assert.equal(deviceLevel(env(3, 8, true, 800, 360)), "low");
  assert.equal(deviceLevel(env(8, 4, true, 800, 360)), "low");
  assert.equal(deviceLevel(env(8, 8, true, 800, 360)), "medium");
  assert.equal(deviceLevel(env(8, 8, false)), "high");
});

test("a chosen level wins over auto", () => {
  const low = graphicsFor({ graphics: "low" });
  assert.equal(low.level, "low");
  assert.equal(low.shadows, false);
  assert.equal(low.antialias, false);
  assert.equal(low.auto, false);
});

test("a slow auto match drops the resolution once", () => {
  const ratios = [];
  const renderer = { setPixelRatio: (r) => ratios.push(r) };
  const watch = watchFrames(renderer, { auto: true, level: "high" }, { frames: 10 });
  for (let i = 0; i < 30; i++) watch.tick(1 / 20);
  assert.deepEqual(ratios, [1]);
  const fast = [];
  const ok = watchFrames({ setPixelRatio: (r) => fast.push(r) }, { auto: true, level: "high" }, { frames: 10 });
  for (let i = 0; i < 30; i++) ok.tick(1 / 60);
  assert.deepEqual(fast, []);
});

test("five levels, each a step up from the last", async () => {
  const { GRAPHICS, ORDER } = await import("../game/graphics.js");
  assert.deepEqual(ORDER, ["verylow", "low", "medium", "high", "veryhigh"]);
  for (let i = 1; i < ORDER.length; i++) {
    const [a, b] = [GRAPHICS[ORDER[i - 1]], GRAPHICS[ORDER[i]]];
    assert.ok(b.pixelRatio >= a.pixelRatio && b.shadowSize >= a.shadowSize && b.segments >= a.segments, ORDER[i]);
  }
  /* sky reflections only from Medium up */
  assert.deepEqual(ORDER.filter((k) => GRAPHICS[k].reflections), ["medium", "high", "veryhigh"]);
  assert.equal(graphicsFor({ graphics: "verylow" }).shadows, false);
});

test("auto never starts on the extreme levels, and Very low does not step down", () => {
  for (const e of [env(2, 2, true, 800, 360), env(16, 16, false, 2560, 1440)]) assert.ok(["low", "medium", "high"].includes(deviceLevel(e)));
  const ratios = [];
  const watch = watchFrames({ setPixelRatio: (r) => ratios.push(r) }, { auto: true, level: "verylow" }, { frames: 10 });
  for (let i = 0; i < 30; i++) watch.tick(1 / 10);
  assert.deepEqual(ratios, []);
});
