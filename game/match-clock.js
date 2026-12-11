/* ==========================================================================
   Match clock: the time of day during a match, following the real playing
   schedule. A T20 innings takes about 85 minutes with a 20 minute break; an
   ODI innings about 3.5 hours with a 45 minute break. A shortened match is
   stretched to the same day (each ball stands for fullOvers / overs real
   balls), so a 20-over "ODI" starting at 14:00 still ends near 21:45.
   Pure functions, no DOM: safe to import in Node.
   ========================================================================== */

export const SCHEDULE = {
  T20: { fullOvers: 20, inningsHours: 85 / 60, breakHours: 20 / 60 },
  ODI: { fullOvers: 50, inningsHours: 3.5, breakHours: 45 / 60 }
};

/* { format, startHour, fullOvers, overs } -> { timeAt(inningsIndex, legalBalls), endHour } */
export function matchClock({ format = "T20", startHour = 14, fullOvers, overs } = {}) {
  const plan = SCHEDULE[format] || SCHEDULE.T20;
  const full = fullOvers || plan.fullOvers;
  const played = overs || full;
  /* real hours one legal ball takes, then stretched for a shortened match */
  const hoursPerBall = (plan.inningsHours / (full * 6)) * (full / played);
  const ballsPerInnings = played * 6;
  function timeAt(inningsIndex = 0, legalBalls = 0) {
    const innings = Math.max(0, Math.min(1, inningsIndex | 0));
    const balls = Math.max(0, Math.min(ballsPerInnings, legalBalls));
    return startHour + innings * (plan.inningsHours + plan.breakHours) + balls * hoursPerBall;
  }
  return { timeAt, endHour: timeAt(1, ballsPerInnings), hoursPerBall };
}

/* Matches the lighting blend in world.js. */
export function periodOf(hours) {
  const h = ((hours % 24) + 24) % 24;
  if (h >= 5 && h < 11.5) return "morning";
  if (h >= 11.5 && h < 16.5) return "afternoon";
  if (h >= 16.5 && h < 19) return "evening";
  return "night";
}

/* 16.7 -> "16:42" (24-hour, wraps past midnight). */
export function formatClock(hours) {
  let minutes = Math.round(hours * 60) % 1440;
  if (minutes < 0) minutes += 1440;
  const hh = Math.floor(minutes / 60), mm = minutes % 60;
  return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
}

/* A Test day: three two-hour sessions from 10:30, lunch (40 min) after the
   first and tea (20 min) after the second, stumps about 17:30. A shorter day
   (oversPerDay below 90) is stretched over the same hours.
   testClock({ oversPerDay, startHour }) -> { timeAt(dayBall), sessionName(i), BREAKS } */
export const TEST_DAY = { sessionHours: 2, lunchHours: 40 / 60, teaHours: 20 / 60 };
export function testClock({ oversPerDay = 90, startHour = 10.5 } = {}) {
  const perSession = Math.max(1, Math.round(oversPerDay / 3)) * 6;
  const hoursPerBall = TEST_DAY.sessionHours / perSession;
  function timeAt(dayBall = 0) {
    const b = Math.max(0, Math.min(oversPerDay * 6, dayBall));
    const s = Math.min(2, Math.floor(b / perSession));
    return startHour + b * hoursPerBall + (s >= 1 ? TEST_DAY.lunchHours : 0) + (s >= 2 ? TEST_DAY.teaHours : 0);
  }
  return { timeAt, perSession, endHour: timeAt(oversPerDay * 6), sessionName: (i) => ["Morning", "Afternoon", "Evening"][Math.max(0, Math.min(2, i - 1))] };
}
