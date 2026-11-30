/* Simulates 1,000 T20s and 1,000 ODIs between varied teams and prints the
   first-innings distribution, wickets and how often the stronger side wins.
   Run: node tests/sim-distribution.mjs [count] */
import { SQUADS, TEAM_CODES, makeTeam } from "../game/squads.js";
import { simulateMatch, mulberry32 } from "../game/match-sim.js";

const N = +process.argv[2] || 1000;
const stats = (a) => { const m = a.reduce((s, x) => s + x, 0) / a.length; const sd = Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); return { mean: m, sd }; };
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))];
export function run(format, n = N, seed = 7) {
  const rng = mulberry32(seed);
  const first = [], wk1 = [], second = [], wk2 = [], extras = [], sixes = [];
  let strongerWins = 0, decided = 0, chaseWins = 0, ties = 0, allOut1 = 0, partTimers = 0;
  for (let i = 0; i < n; i++) {
    const a = TEAM_CODES[Math.floor(rng() * TEAM_CODES.length)];
    let b; do b = TEAM_CODES[Math.floor(rng() * TEAM_CODES.length)]; while (b === a);
    const { match, result } = simulateMatch({ teams: [makeTeam(a), makeTeam(b)], format, rng });
    const [i1, i2] = match.innings;
    first.push(i1.runs); wk1.push(i1.wkts); second.push(i2.runs); wk2.push(i2.wkts);
    extras.push(i1.extras); sixes.push(i1.sixes);
    if (i1.wkts === 10) allOut1++;
    for (const inn of match.innings) {
      const main = new Set(match.teams[inn.bowl].bowl.map(([n]) => n));
      partTimers += inn.bowling.filter((x) => !main.has(x.name) && x.balls).length;
      for (const x of inn.bowling) if (x.balls > match.perBowler * 6) throw new Error(`${x.name} bowled ${x.balls} balls`);
    }
    if (result.winner == null) { ties++; continue; }
    if (result.winner === i2.bat) chaseWins++;
    const ra = SQUADS[a].rating, rb = SQUADS[b].rating;
    if (ra !== rb) { decided++; if ((result.winner === 0) === (ra > rb)) strongerWins++; }
  }
  const s1 = stats(first), s2 = stats(second);
  return { format, n, first: s1, p10: pct(first, 0.1), p90: pct(first, 0.9), second: s2, wk1: stats(wk1).mean, wk2: stats(wk2).mean,
    allOut1: allOut1 / n, extras: stats(extras).mean, sixes: stats(sixes).mean, strongerWinRate: strongerWins / decided,
    chaseWinRate: chaseWins / (n - ties), ties, partTimerSpells: partTimers / n };
}
if (process.argv[1] && process.argv[1].endsWith("sim-distribution.mjs")) {
  const t0 = Date.now();
  for (const f of ["T20", "ODI"]) {
    const r = run(f);
    console.log(`${f}: 1st inns ${r.first.mean.toFixed(1)} ± ${r.first.sd.toFixed(1)} (10%–90%: ${r.p10}–${r.p90}), wkts ${r.wk1.toFixed(2)}, all out ${(r.allOut1 * 100).toFixed(0)}%, extras ${r.extras.toFixed(1)}, sixes ${r.sixes.toFixed(1)}`);
    console.log(`     2nd inns ${r.second.mean.toFixed(1)} ± ${r.second.sd.toFixed(1)}, wkts ${r.wk2.toFixed(2)}; stronger side wins ${(r.strongerWinRate * 100).toFixed(1)}%, chasing side ${(r.chaseWinRate * 100).toFixed(1)}%, ties ${r.ties}, part-timer spells/match ${r.partTimerSpells.toFixed(2)}`);
  }
  console.log(`${Date.now() - t0} ms`);
}
