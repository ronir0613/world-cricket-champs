/* ==========================================================================
   When the player pressed: shared by the nets and the match.

   makePressClock(clock, offsetMs) -> pressTime(eventTimeStamp?) -> game seconds
   clock: { game (s at the last frame), frameReal (performance.now() then) }.
   The event's own timeStamp is used, so a tap counts from when the finger
   landed, not from when a busy phone got round to handling it. offsetMs():
   the player's calibration (Settings > Controls > Shot timing): positive
   means "I press late", taken off every press.

   TOUCH_WINDOWS: touch screens get timing windows this much wider (a thumb
   on glass is less exact than a key or a pad button).
   ========================================================================== */
export const TOUCH_WINDOWS = 1.2;

/* oldest event we trust (ms): anything older is a stale or synthetic stamp */
const MAX_AGE = 250;

export function makePressClock(clock, offsetMs = () => 0) {
  return (timeStamp) => {
    const now = performance.now();
    const at = Number.isFinite(timeStamp) && timeStamp > 0 && timeStamp <= now && now - timeStamp < MAX_AGE ? timeStamp : now;
    const offset = Number(offsetMs()) || 0;
    return clock.game + (at - clock.frameReal - offset) / 1000;
  };
}

/* the calibration from the saved settings, clamped to a sane range (ms) */
export function timingOffset(settings) {
  const v = Number(settings && settings.timingOffset);
  return Number.isFinite(v) ? Math.max(-150, Math.min(150, v)) : 0;
}
