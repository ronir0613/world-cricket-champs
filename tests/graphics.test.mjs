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
