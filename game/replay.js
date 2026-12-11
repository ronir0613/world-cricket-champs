/* ==========================================================================
   Replays: a rolling recording of the last few seconds of the match (every
   tracked object's transform: players' roots and bones, the ball, stumps and
   bails), played back in slow motion for the third umpire and broadcast-style
   replays.

   const tape = createReplay({ seconds: 9, fps: 30 });
   tape.track(object3d, { bones: true })   record it (and its bones); a person, kept upright
   uprightYaw(object3d)                    yaw-only, yaw-first Euler (see below)
   tape.record(t)                          each frame while play is live
   tape.mark(name, t)                      remember a moment (release, impact ...)
   tape.has(t)                             is t still on the tape?
   tape.begin()                            keep the present so end() puts it back
   tape.show(t)                            put everything where it was at t
   tape.end()                              back to the present
   tape.clear()                            forget everything (a new ball)
   ========================================================================== */
/* Keep an object's Euler angles yaw-only and yaw-first (order YXZ), so code
   that writes rotation.y alone turns it the way it means to. Any roll or
   pitch folded in (from a quaternion read back in XYZ order) is dropped: a
   player's root never leans. Returns true if it had to fix something. */
export function uprightYaw(obj) {
  const r = obj.rotation;
  if (r.order === "YXZ" && Math.abs(r.x) < 1e-4 && Math.abs(r.z) < 1e-4) return false;
  r.setFromQuaternion(obj.quaternion, "YXZ");
  r.set(0, r.y, 0, "YXZ");
  return true;
}

export function createReplay({ seconds = 9, fps = 30 } = {}) {
  const tracked = [];          /* { obj, nodes: [Object3D] } */
  let nodes = [];              /* flat list of every recorded node */
  let frames = [];             /* { t, data: Float32Array, vis: Uint8Array } */
  const marks = new Map();
  let present = null;
  const STRIDE = 7;            /* position xyz + quaternion xyzw */

  function rebuild() { nodes = tracked.flatMap((e) => e.nodes); frames = []; }
  function snapshot(t) {
    const data = new Float32Array(nodes.length * STRIDE);
    const vis = new Uint8Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], o = i * STRIDE;
      data[o] = n.position.x; data[o + 1] = n.position.y; data[o + 2] = n.position.z;
      data[o + 3] = n.quaternion.x; data[o + 4] = n.quaternion.y; data[o + 5] = n.quaternion.z; data[o + 6] = n.quaternion.w;
      vis[i] = n.visible ? 1 : 0;
    }
    /* each tracked root's mirror (scale x -1 for a left-hander or a left-arm
       bowler): the models change hands between balls (a new batter, the next
       over's bowler), so a replay must put back the hand that was played */
    const mirror = new Int8Array(tracked.length);
    tracked.forEach((e, i) => { mirror[i] = e.obj.scale.x < 0 ? -1 : 1; });
    return { t, data, vis, mirror };
  }
  function apply(a, b, k) {
    const m = (k < 0.5 ? a : b).mirror;
    if (m && m.length === tracked.length) tracked.forEach((e, i) => { e.obj.scale.x = Math.abs(e.obj.scale.x) * m[i]; });
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], o = i * STRIDE;
      const A = a.data, B = b.data;
      n.position.set(A[o] + (B[o] - A[o]) * k, A[o + 1] + (B[o + 1] - A[o + 1]) * k, A[o + 2] + (B[o + 2] - A[o + 2]) * k);
      /* nlerp, flipping to the short way round */
      let bx = B[o + 3], by = B[o + 4], bz = B[o + 5], bw = B[o + 6];
      if (A[o + 3] * bx + A[o + 4] * by + A[o + 5] * bz + A[o + 6] * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
      n.quaternion.set(A[o + 3] + (bx - A[o + 3]) * k, A[o + 4] + (by - A[o + 4]) * k, A[o + 5] + (bz - A[o + 5]) * k, A[o + 6] + (bw - A[o + 6]) * k).normalize();
      n.visible = !!(k < 0.5 ? a.vis[i] : b.vis[i]);
    }
    /* a tracked root only turns about the vertical: read its quaternion back
       as yaw-first Euler angles. In the default XYZ order a yaw past 90
       degrees came back as x = 180, z = 180, and every later
       "rotation.y = ..." faced the player the wrong way round for good. */
    for (const e of tracked) if (e.upright) uprightYaw(e.obj);
  }

  return {
    /* upright: a person (turns about the vertical only); the ball, stumps
       and bails tumble freely and keep their full rotation. Defaults to on
       for anything tracked with its bones. */
    track(obj, { bones = false, upright = bones } = {}) {
      if (!obj || tracked.some((e) => e.obj === obj)) return;
      const list = [obj];
      if (bones) obj.traverse((o) => { if (o !== obj && o.isBone) list.push(o); });
      tracked.push({ obj, nodes: list, upright });
      rebuild();
    },
    record(t) {
      if (!nodes.length) return;
      const last = frames[frames.length - 1];
      if (last && t - last.t < 1 / fps - 1e-4) return;
      frames.push(snapshot(t));
      while (frames.length && t - frames[0].t > seconds) frames.shift();
    },
    mark(name, t) { marks.set(name, t); },
    markAt(name) { return marks.get(name); },
    get first() { return frames.length ? frames[0].t : null; },
    get last() { return frames.length ? frames[frames.length - 1].t : null; },
    has(t) { return frames.length > 1 && t >= frames[0].t - 1e-6 && t <= frames[frames.length - 1].t + 1e-6; },
    begin() { present = snapshot(-1); },
    show(t) {
      if (frames.length < 2) return;
      if (t <= frames[0].t) { apply(frames[0], frames[0], 0); return; }
      const last = frames[frames.length - 1];
      if (t >= last.t) { apply(last, last, 0); return; }
      let lo = 0, hi = frames.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid; }
      const a = frames[lo], b = frames[hi];
      apply(a, b, (t - a.t) / Math.max(1e-6, b.t - a.t));
    },
    end() { if (present) { apply(present, present, 0); present = null; } },
    clear() { frames = []; marks.clear(); },
    get frames() { return frames.length; },
    get nodes() { return nodes.length; }
  };
}
