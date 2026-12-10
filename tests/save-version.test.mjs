import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { SAVE_VERSION, migrateSaves } = createRequire(import.meta.url)("../save-version.js");
const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test("an unversioned save is stamped with the current version", () => {
  const s = store({ "world-cricket-champs-career": "{}" });
  assert.equal(migrateSaves(s), SAVE_VERSION);
  assert.equal(s.getItem("world-cricket-champs-save-version"), String(SAVE_VERSION));
  assert.equal(s.getItem("world-cricket-champs-career"), "{}");
});

test("a save from a newer build is left alone", () => {
  const s = store({ "world-cricket-champs-save-version": String(SAVE_VERSION + 1) });
  assert.equal(migrateSaves(s), SAVE_VERSION + 1);
  assert.equal(s.getItem("world-cricket-champs-save-version"), String(SAVE_VERSION + 1));
});
