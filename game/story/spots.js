/* ==========================================================================
   Where Story Mode scenes happen at a ground: a centre on the ground and the
   way the camera looks (towards the stands behind the people). Shared by the
   3D stage (story-stage.js) and the visual-novel backdrops (story-ui.js).
   ========================================================================== */
export const SPOTS = {
  boundary: { at: [-59, 0, 12], face: [-1, 0, 0.12] },
  dugout: { at: [-63.5, 0, 4], face: [-1, 0, -0.05] },
  nets: { at: [57, 0, 22], face: [1, 0, 0.25] },
  middle: { at: [4.2, 0, 13], face: [0.2, 0, 1] }
};

/* a backdrop's camera for a spot: standing a few metres back, eye height,
   looking past the people to the stands */
export function backdropView(spot) {
  const s = SPOTS[spot] || SPOTS.boundary;
  const len = Math.hypot(s.face[0], s.face[2]);
  const f = [s.face[0] / len, 0, s.face[2] / len];
  return {
    from: [s.at[0] - f[0] * 7, 1.7, s.at[2] - f[2] * 7],
    to: [s.at[0] + f[0] * 60, 7, s.at[2] + f[2] * 60]
  };
}
