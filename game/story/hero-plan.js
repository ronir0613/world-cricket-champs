/* ==========================================================================
   Story Mode, hero-only play: whose ball is it?

   isHeroBall(inn, hero, userTeam)  the hero is on strike (his side batting),
                                    or bowling this over (his side fielding)
   heroOverPlan({ overs, perBowler, spin, superOver })
       the over indexes (0-based) the hero bowls in an innings: a seamer opens
       and comes back at the death, a spinner works through the middle, a
       short match gives him the last overs. Never two overs in a row.
   ========================================================================== */
export function isHeroBall(inn, hero, userTeam = 0) {
  if (!inn || inn.done) return false;
  if (inn.bat === userTeam) return !!inn.batters[inn.striker] && inn.batters[inn.striker].name === hero;
  return !!inn.bowler && inn.bowler.name === hero;
}

export function heroOverPlan({ overs, perBowler, spin = false, superOver = false }) {
  if (superOver) return [0];
  const n = Math.max(1, Math.round(overs));
  const a = Math.max(0, Math.min(perBowler, Math.ceil(n / 2)));
  let plan;
  if (a <= 2) plan = Array.from({ length: a }, (_, k) => n - 1 - 2 * k);
  else if (spin) {
    const s0 = Math.max(0, Math.floor(n / 2) - a + 1);
    plan = Array.from({ length: a }, (_, k) => s0 + 2 * k);
  } else {
    const open = Math.ceil(a / 2);
    plan = [...Array.from({ length: open }, (_, k) => 2 * k), ...Array.from({ length: a - open }, (_, k) => n - 1 - 2 * k)];
  }
  return plan.filter((o) => o >= 0 && o < n).sort((x, y) => x - y);
}
