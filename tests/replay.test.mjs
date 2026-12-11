/* Node tests for game/replay.js: record, show a moment, put the present back. */
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../vendor/three/three.module.min.js";
import { createReplay, uprightYaw } from "../game/replay.js";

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

/* The "facing the camera" bug: a player turned past 90 degrees (the bowler at
   his mark, the non-striker, an umpire) came back from a replay with Euler
   angles x = 180, z = 180 (three's default XYZ order). The game only ever
   writes rotation.y, so from then on every turn it asked for faced him the
   opposite way, for the rest of the match. */
const facing = (obj) => { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(obj.quaternion); return Math.atan2(f.x, f.z); };
const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-3;

test("replay: a player turned round stays turnable by rotation.y after the present is put back", () => {
  for (const order of ["XYZ", "YXZ"]) {               /* a root made anywhere, in either order */
    for (const yaw of [Math.PI, -2.6, 2.0, Math.PI / 2 + 0.01, 0.3, -0.3]) {
      const player = new THREE.Group();
      player.rotation.order = order;
      player.add(new THREE.Bone());
      const tape = createReplay({ seconds: 2, fps: 30 });
      tape.track(player, { bones: true });
      player.rotation.y = yaw;
      tape.record(0); tape.record(0.1);
      tape.begin(); tape.show(0.05); tape.end();
      assert.ok(Math.abs(player.rotation.x) < 1e-6 && Math.abs(player.rotation.z) < 1e-6, `${order} ${yaw}: x ${player.rotation.x} z ${player.rotation.z}`);
      assert.ok(near(facing(player), yaw), `${order} ${yaw}: faces ${facing(player)} after the replay`);
      /* what the match does next: face the striker, face the bowler */
      for (const want of [Math.PI, 0, -Math.PI / 2]) {
        player.rotation.y = want;
        assert.ok(near(facing(player), want), `${order} ${yaw}: asked for ${want}, faces ${facing(player)}`);
      }
    }
  }
});

test("replay: the ball, stumps and bails keep their tumble", () => {
  const bail = new THREE.Object3D();
  const tape = createReplay({ seconds: 2, fps: 30 });
  tape.track(bail);
  bail.rotation.set(1.1, 0.4, -0.7);
  tape.record(0); tape.record(0.1);
  tape.begin(); tape.show(0.05); tape.end();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.1, 0.4, -0.7));
  assert.ok(bail.quaternion.angleTo(q) < 1e-4);
});

test("uprightYaw: folds a flipped XYZ Euler back into a plain yaw", () => {
  const o = new THREE.Object3D();
  o.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);   /* XYZ reads this as (180, 0, 180) */
  assert.ok(Math.abs(Math.abs(o.rotation.x) - Math.PI) < 1e-6);
  assert.equal(uprightYaw(o), true);
  assert.equal(o.rotation.order, "YXZ");
  assert.ok(near(o.rotation.y, Math.PI) && o.rotation.x === 0 && o.rotation.z === 0);
  assert.equal(uprightYaw(o), false);
});
