/* ==========================================================================
   How well a CPU batter times a ball (game/practice-match.js cpuBat, and the
   balance tests). Plain maths, no graphics.

   cpuTimingSpread({ delivery, atx, meter, level }) -> seconds: the standard
   deviation of the CPU's press against this ball. atx is the line as the
   batter sees it (off side negative), meter the bowler's release (0 perfect,
   null for a CPU bowler).

   The CPU is only as good as the bowling lets it be: a ball on a length, on
   or just outside off, a yorker, a slower ball or a perfect release all make
   it harder to time; a half-volley, a full toss or a wide long-hop make it
   easier. Good bowling is what takes wickets.
   ========================================================================== */

/* the CPU's timing error (s) against an ordinary ball, by difficulty */
export const AI_SIGMA = { Club: 0.06, Domestic: 0.045, International: 0.034 };

export function cpuTimingSpread({ delivery: d, atx = 0, meter = null, level = "Domestic" }) {
  const z = d.bounce ? d.bounce.z : null;
  const short = z != null && z > (d.spin ? 4.6 : 6.6);
  const yorker = z == null || z < 1.2;
  const corridor = atx < 0.06 && atx > -0.3;              /* on off stump or just outside */
  const goodLength = z != null && z > (d.spin ? 2.6 : 3.5) && z < (d.spin ? 4.6 : 6.6);
  let hard = 1;
  if (yorker) hard = 1.6;
  else if (goodLength && corridor) hard = d.spin ? 1.3 : 1.4;
  else if (goodLength) hard = 1.2;
  else if ((z > 1.4 && z < (d.spin ? 2.4 : 2.6)) || (short && atx < -0.3)) hard = 0.75;   /* half-volley, or short and wide */
  if (d.style === "Slower ball") hard *= 1.3;
  else if (/cutter/.test(d.style || "")) hard *= 1.15;
  if (meter != null && Math.abs(meter) < 0.2) hard *= 1.1;   /* a perfect release: a little extra off the pitch */
  return (AI_SIGMA[level] || AI_SIGMA.Domestic) * hard;
}
