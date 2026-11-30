/* Node tests for game/replay.js: record, show a moment, put the present back. */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.min.js";
import { createReplay } from "../game/replay.js";

test("replay: records transforms, shows them in between frames and restores the present", () => {
  const root = new THREE.Group();
  const bone = new THREE.Bone();
  root.add(bone);
  const tape = createReplay({ seconds: 2, fps: 30 });
  tape.track(root, { bones: true });
  assert.equal(tape.nodes, 2);
  for (let i = 0; i <= 90; i++) {
    const t = i / 30;
    root.position.set(t, 0, 0);
    bone.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t);
    tape.record(t);
  }
  assert.ok(tape.first >= 0.99 && tape.first <= 1.01, `${tape.first}`);   /* only the last 2 s kept */
  assert.equal(tape.last, 3);
  tape.begin();
  tape.show(2.01);
  assert.ok(Math.abs(root.position.x - 2.01) < 1e-3);
  assert.ok(bone.quaternion.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2.01)) < 2e-3);
  tape.end();
  assert.equal(root.position.x, 3);
  assert.equal(typeof tape.end, "function");
});
