/* ==========================================================================
   Career Mode backdrops: stills of the game's own ground, rendered once per
   session and cached (venue-preview.js keeps them). Nobody in shot, so the
   player never appears somewhere he hasn't been picked.

     const url = await careerBackdrop("dusk");   // a JPEG data URL, or null
   ========================================================================== */
const VIEWS = {
  dusk: { spot: "boundary", hour: 18.7 },   /* CENTRAL: empty ground at dusk */
  nets: { spot: "nets", hour: 8.5 },        /* training days, calendar */
  middle: { spot: "middle", hour: 15 },     /* match days, my player */
  dugout: { spot: "dugout", hour: 20.5 }    /* inbox, career, under lights */
};
const jobs = new Map();

export function careerBackdrop(kind) {
  const v = VIEWS[kind] || VIEWS.dusk;
  if (!jobs.has(kind)) {
    jobs.set(kind, (async () => {
      const [{ sceneStill }, { backdropView }] = await Promise.all([import("../venue-preview.js"), import("../story/spots.js")]);
      return sceneStill("", { ...backdropView(v.spot), hour: v.hour, width: 1280, height: 720 });
    })().catch(() => { jobs.delete(kind); return null; }));
  }
  return jobs.get(kind);
}
