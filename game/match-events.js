/* ==========================================================================
   A tiny event emitter for the match. The session emits what happens; the
   commentary director, cutscenes, field map and CWC27 listen.

   Events (payloads always include { match, innings } for the full state):
     ballStart       { striker, nonStriker, bowler, freeHit }
     firstStrike     { batter }                      a batter's first ball
     contact         { shot, angle, kind, outcome, predictedRuns }
                     outcome: "boundary" | "caught" | "fielded"
     runCalled       { runs }
     dropped         { fielder }        misfield { fielder }
     boundary        { runs, batter }   extra { type, runs }
     wicket          { how, batter, bowler, fielder }
     ballDone        { event }          the ball is scored (match.ball result)
     milestone       { batter, runs }   50, 100, 150 ...
     overEnd         { over, runRate, requiredRate }
     inningsEnd      {}                 matchEnd { result }
     batterIn        { batter, chasing }
     batterWalkIn    { batter }                      the new batter walking out to the middle after a wicket
     fieldChanged    { preset, legGap } bowlerSideChanged { side }
   ========================================================================== */
export function createEvents() {
  const handlers = new Map();
  return {
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(fn);
      return () => handlers.get(name).delete(fn);
    },
    emit(name, payload = {}) {
      for (const fn of [...(handlers.get(name) || []), ...(handlers.get("*") || [])]) {
        try { fn(payload, name); } catch (error) { console.error(`match event ${name}`, error); }
      }
    },
    clear() { handlers.clear(); }
  };
}
