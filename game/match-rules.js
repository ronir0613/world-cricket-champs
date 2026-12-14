/* ==========================================================================
   Rules and scorecard for a limited-overs match (T20 or ODI, any length).
   No graphics: the 3D match feeds it one ball at a time, and
   game/match-sim.js feeds it simulated balls.

   createMatch({ overs, wickets, teams: [{ name, code, players, bowl }, ...],
                 first, format })
     first:  index of the team that bats first.
     format: "T20" | "ODI" (default: ODI above 20 overs, else T20).
     players: names in batting order. bowl: [[name, "pace" | "spin"], ...],
              the bowlers in the order they take overs.
   match.ball(event) with
     { runs: runs completed by running (or byes / leg byes run),
       boundary: 0 | 4 | 6 (4 with a bye / leg bye extra = four byes),
       extra: null | "wide" | "noball" | "bye" | "legbye",
       wicket: null | { how, index (batter index), fielder } }
     how: "bowled" | "caught" | "lbw" | "stumped" | "run out" | "hit wicket"
   returns { overEnd, inningsEnd, matchEnd, mark } and keeps the card in
   match.innings.

   Bowlers: each may bowl overs/5 overs (T20 4, ODI 10, scaled for shorter
   matches, at least 1), never two overs in a row. The next over goes to the
   next eligible name in team.bowl; match.setBowler(name) picks one instead
   before the over's first ball. On a free hit only a run out stands.

   Test matches: createMatch({ format: "Test", days: 5, oversPerDay: 90, ... })
     Two innings a side, no limit on an innings or on a bowler, no free hits.
     The match has days * oversPerDay overs; if they run out first it is a
     draw. After the first two innings a side that leads by the follow-on
     margin (200 for five days, 150 for three or four, 100 for two, 75 for
     one) may make the other bat again: it does so by default, and
     match.setFollowOn(false) before the third innings' first ball bats
     again instead. match.declare() ends the batting side's innings. A side
     that bats twice and stays behind loses by an innings. A new ball is due
     every newBallAfter overs (80, scaled to a shorter day):
     match.takeNewBall() before an over. match.testInfo() has the day,
     session, the balls left and the lead.
   ========================================================================== */

export const FORMATS = {
  T20: { overs: 20, powerplay: [[6, 2]], after: 5 },
  ODI: { overs: 50, powerplay: [[10, 2], [40, 4]], after: 5 },
  /* no fielding circle in a Test */
  Test: { overs: 90, powerplay: [], after: 9 }
};

/* the lead that lets a side make the other follow on (Law 14.1) */
export function followOnMargin(days = 5) { return days >= 5 ? 200 : days >= 3 ? 150 : days === 2 ? 100 : 75; }
/* a new ball after 80 overs of a 90-over day, scaled for a shorter day */
export function newBallOvers(oversPerDay = 90) { return Math.max(10, Math.round((80 * oversPerDay) / 90)); }

export function formatFor(overs) { return overs > 20 ? "ODI" : "T20"; }

/* the most fielders allowed outside the 30-yard circle in an over (0-based
   overIndex). Powerplays scale with a shortened match: a 10-over T20 has
   overs 1–3 as its powerplay. */
export function maxOutside(format, overIndex, fullOvers) {
  const f = FORMATS[format] || FORMATS.T20;
  if (format === "Test") return f.after;
  const total = fullOvers || f.overs;
  for (const [end, limit] of f.powerplay) {
    const scaled = Math.max(1, Math.round((end * total) / f.overs));
    if (overIndex < scaled) return limit;
  }
  return f.after;
}

/* which part of the innings an over is in: "powerplay", "middle" or "death" */
export function phaseOf(format, overIndex, fullOvers) {
  if (format === "Test") return "middle";
  const f = FORMATS[format] || FORMATS.T20;
  const total = fullOvers || f.overs;
  const pp = Math.max(1, Math.round((f.powerplay[0][0] * total) / f.overs));
  const death = total - Math.max(1, Math.round(((format === "ODI" ? 10 : 5) * total) / f.overs));
  if (overIndex < pp) return "powerplay";
  if (overIndex >= death) return "death";
  return "middle";
}

export function bowlerLimit(overs) { return Math.max(1, Math.ceil(overs / 5)); }

/* ---- rates ---- */
export const runRate = (runs, balls) => (balls ? (runs * 6) / balls : 0);
export const requiredRate = (need, ballsLeft) => (ballsLeft > 0 ? (need * 6) / ballsLeft : Infinity);
export const oversText = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
/* net run rate from tournament totals { runsFor, ballsFor, runsAgainst, ballsAgainst } */
export function netRunRate(t) {
  if (!t.ballsFor || !t.ballsAgainst) return 0;
  return runRate(t.runsFor, t.ballsFor) - runRate(t.runsAgainst, t.ballsAgainst);
}

/* a dismissal as a scorecard reads it: "c Smith b Starc", "lbw b Bumrah" */
export function dismissalText(d) {
  if (!d) return "not out";
  switch (d.how) {
    case "bowled": return `b ${d.bowler}`;
    case "caught": return d.fielder && d.fielder !== d.bowler ? `c ${d.fielder} b ${d.bowler}` : `c & b ${d.bowler}`;
    case "lbw": return `lbw b ${d.bowler}`;
    case "stumped": return `st ${d.fielder || "keeper"} b ${d.bowler}`;
    case "hit wicket": return `hit wicket b ${d.bowler}`;
    case "run out": return d.fielder ? `run out (${d.fielder})` : "run out";
    default: return d.how;
  }
}

const BOWLER_WICKETS = new Set(["bowled", "caught", "lbw", "stumped", "hit wicket"]);

/* superOver: a tie is settled by super overs (one over, two wickets a side;
   the side that batted second bats first; tied again, another one). On by
   default for T20s; for ODIs, pass it for knockouts. */
export function createMatch({ overs = 2, wickets = 3, teams, first = 0, format, superOver, days, oversPerDay, newBallAfter, followOn }) {
  format = format || formatFor(overs);
  const test = format === "Test";
  if (test) superOver = false;
  if (superOver == null) superOver = format === "T20";
  const innings = [];
  let current = null, result = null;
  /* a Test: the whole match's overs, the day and the follow-on */
  const DAYS = test ? Math.max(1, days || 5) : 0;
  const PER_DAY = test ? Math.max(1, oversPerDay || overs || 90) : 0;
  if (test) overs = PER_DAY;
  const dayBalls = PER_DAY * 6;
  const matchBalls = test ? DAYS * dayBalls : Infinity;
  const followOnBy = test ? (followOn != null ? followOn : followOnMargin(DAYS)) : 0;
  const newBallAt = test ? (newBallAfter || newBallOvers(PER_DAY)) : 0;
  let followOnOffer = null;
  const maxBalls = test ? Infinity : overs * 6;
  const perBowler = test ? Infinity : bowlerLimit(overs);
  const limitFor = (inn) => (inn.super ? 1 : perBowler);
  const totalBalls = () => innings.reduce((s, inn) => s + (inn.super ? 0 : inn.legal), 0);
  /* a side's runs over all its innings */
  const totalFor = (team) => innings.filter((inn) => inn.bat === team && !inn.super).reduce((s, inn) => s + inn.runs, 0);

  function startInnings(bat, sup = 0) {
    const team = teams[bat];
    const prev = innings[innings.length - 1];
    current = {
      super: sup, maxBalls: sup ? 6 : maxBalls, wicketCap: sup ? 2 : wickets,
      bat, bowl: 1 - bat, runs: 0, wkts: 0, legal: 0, extras: 0, fours: 0, sixes: 0,
      extrasBy: { wides: 0, noballs: 0, byes: 0, legbyes: 0 },
      batters: team.players.map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null, dismissal: null })),
      striker: 0, nonStriker: 1, next: 2,
      bowling: [], bowler: null, overBowlers: [],
      overs: [[]], freeHit: false, fow: [], partnership: { runs: 0, balls: 0 },
      /* the second innings of a pair chases the first (a Test: only the fourth, set below) */
      target: !test && innings.length % 2 === 1 ? prev.runs + 1 : null,
      /* a Test: the legal ball of this innings the ball in use was new at */
      ballFrom: 0, newBalls: 0, declared: false, followOn: false,
      done: false
    };
    innings.push(current);
    assignBowler(current, autoBowler(current));
    return current;
  }

  /* the fielding side's bowling list, then the rest of its XI from the tail
     up as part-timers (keeper last) */
  function bowlList(inn) {
    const team = teams[inn.bowl];
    const list = team.bowl && team.bowl.length ? team.bowl.map(([n, k]) => [n, k || "pace"]) : [];
    const named = new Set(list.map(([n]) => n));
    const rest = [...team.players].reverse().filter((n) => !named.has(n) && n !== team.keeper);
    return { main: list, extra: rest.map((n) => [n, "pace"]) };
  }
  const bowlerRec = (inn, name) => inn.bowling.find((x) => x.name === name);
  const oversBy = (inn, name) => { const b = bowlerRec(inn, name); return b ? b.overs : 0; };
  const lastOverBy = (inn) => inn.overBowlers[inn.overs.length - 2] || null;
  function canBowl(inn, name) {
    if (name === lastOverBy(inn)) return "bowled the last over";
    if (oversBy(inn, name) >= limitFor(inn)) return `has bowled ${limitFor(inn)} over${limitFor(inn) === 1 ? "" : "s"}`;
    if (!teams[inn.bowl].players.includes(name)) return "is not in the XI";
    return null;
  }
  function autoBowler(inn) {
    const { main, extra } = bowlList(inn);
    const start = main.length ? (inn.overs.length - 1) % main.length : 0;
    for (let i = 0; i < main.length; i++) {
      const pick = main[(start + i) % main.length];
      if (!canBowl(inn, pick[0])) return pick;
    }
    for (const pick of extra) if (!canBowl(inn, pick[0])) return pick;
    /* nobody is eligible (a tiny XI): relax the rules */
    const all = [...main, ...extra];
    return all.find(([n]) => n !== lastOverBy(inn)) || all[0] || [teams[inn.bowl].players.at(-1), "pace"];
  }
  function assignBowler(inn, [name, kind]) {
    let b = bowlerRec(inn, name);
    if (!b) {
      b = { name, kind, balls: 0, overs: 0, runs: 0, wkts: 0, maidens: 0, wides: 0, noballs: 0, dots: 0, overRuns: 0 };
      inn.bowling.push(b);
    }
    inn.bowler = b;
    inn.overBowlers[inn.overs.length - 1] = name;
  }

  /* the user's choice of bowler for the over about to start */
  function setBowler(name) {
    const inn = current;
    if (!inn) return { ok: false, reason: "no innings in progress" };
    if (inn.overs[inn.overs.length - 1].length) return { ok: false, reason: "the over has started" };
    const why = canBowl(inn, name);
    if (why) return { ok: false, reason: `${name} ${why}` };
    const { main } = bowlList(inn);
    const listed = main.find(([n]) => n === name);
    const known = bowlerRec(inn, name);
    const unused = inn.bowler && inn.bowler.balls === 0 && inn.bowler.overs === 0 && inn.bowler.runs === 0;
    if (unused && inn.bowler.name !== name) inn.bowling.splice(inn.bowling.indexOf(inn.bowler), 1);
    assignBowler(inn, [name, listed ? listed[1] : known ? known.kind : "pace"]);
    return { ok: true };
  }
  /* the batting side's choice of who goes in: two names swap places in the
     order. Only men who have not faced a ball: the openers before the first
     ball, or the batter just in after a wicket and anyone still to come */
  function swapBatters(a, b) {
    const inn = current;
    if (!inn || inn.done || a === b) return false;
    const fresh = (i) => i >= 0 && i < inn.batters.length && !inn.batters[i].balls && !inn.batters[i].out &&
      (i >= inn.next || i === inn.striker || i === inn.nonStriker);
    if (!fresh(a) || !fresh(b)) return false;
    [inn.batters[a], inn.batters[b]] = [inn.batters[b], inn.batters[a]];
    return true;
  }
  function eligibleBowlers() {
    const inn = current;
    if (!inn) return [];
    const { main, extra } = bowlList(inn);
    return [...main, ...extra].map(([name, kind]) => ({ name, kind, overs: oversBy(inn, name), left: limitFor(inn) - oversBy(inn, name), ok: !canBowl(inn, name), reason: canBowl(inn, name) }));
  }

  startInnings(first);
  const allOutFor = (teamIndex, inn = current) => Math.min(inn && inn.wicketCap != null ? inn.wicketCap : wickets, teams[teamIndex].players.length - 1);

  function ball({ runs = 0, boundary = 0, extra = null, wicket = null }) {
    const inn = current;
    if (!inn || inn.done) return { overEnd: false, inningsEnd: true, matchEnd: !!result };
    const striker = inn.batters[inn.striker];
    const bowler = inn.bowler;
    const bat = boundary || runs;
    const over = inn.overs[inn.overs.length - 1];
    const wasFreeHit = inn.freeHit;
    let mark, total;
    if (extra === "wide") {
      total = 1 + bat;
      inn.extras += total; inn.extrasBy.wides += total;
      bowler.runs += total; bowler.overRuns += total; bowler.wides += 1;
      mark = bat ? `${total}wd` : "wd";
    } else if (extra === "noball") {
      total = 1 + bat;
      inn.extras += 1; inn.extrasBy.noballs += 1;
      striker.runs += bat; striker.balls += 1;
      bowler.runs += total; bowler.overRuns += total; bowler.noballs += 1;
      mark = bat ? `${bat}nb` : "nb";
    } else if (extra === "bye" || extra === "legbye") {
      total = bat;
      inn.extras += bat; inn.extrasBy[extra === "bye" ? "byes" : "legbyes"] += bat;
      inn.legal += 1; bowler.balls += 1; striker.balls += 1;
      if (!bat) bowler.dots += 1;
      mark = `${bat}${extra === "bye" ? "b" : "lb"}`;
    } else {
      total = bat;
      inn.legal += 1; bowler.balls += 1;
      bowler.runs += bat; bowler.overRuns += bat;
      striker.runs += bat; striker.balls += 1;
      if (!bat) bowler.dots += 1;
      mark = String(bat);
    }
    inn.runs += total;
    inn.partnership.runs += total;
    if (extra !== "wide") inn.partnership.balls += 1;
    const batterBoundary = !extra || extra === "noball";
    if (batterBoundary && boundary === 4) { striker.fours += 1; inn.fours += 1; }
    if (batterBoundary && boundary === 6) { striker.sixes += 1; inn.sixes += 1; }
    inn.freeHit = !test && (extra === "noball" || (inn.freeHit && extra === "wide"));

    /* odd runs run: the batters have changed ends */
    if (!boundary && runs % 2 === 1) [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];

    /* on a free hit or a no ball only a run out stands; a stumping off a wide does */
    const stands = wicket && ((!wasFreeHit && extra !== "noball") || wicket.how === "run out") &&
      !(extra === "wide" && !["run out", "stumped", "hit wicket"].includes(wicket.how));
    if (stands) {
      const out = inn.batters[wicket.index];
      const credited = BOWLER_WICKETS.has(wicket.how);
      out.dismissal = { how: wicket.how, fielder: wicket.fielder || null, bowler: credited ? bowler.name : null };
      out.out = wicket.how + (wicket.fielder ? ` (${wicket.fielder})` : "");
      inn.wkts += 1;
      if (credited) bowler.wkts += 1;
      inn.fow.push({ runs: inn.runs, wkts: inn.wkts, balls: inn.legal, batter: out.name });
      inn.partnership = { runs: 0, balls: 0 };
      mark = "W";
      if (inn.wkts < allOutFor(inn.bat, inn) && inn.next < inn.batters.length) {
        /* the new batter takes the end the dismissed one was at */
        if (inn.striker === wicket.index) inn.striker = inn.next; else inn.nonStriker = inn.next;
        inn.next += 1;
      }
    }
    over.push(mark);

    let overEnd = false;
    const legalBall = extra !== "wide" && extra !== "noball";
    if (legalBall && inn.legal % 6 === 0) {
      overEnd = true;
      bowler.overs += 1;
      if (bowler.overRuns === 0) bowler.maidens += 1;
      bowler.overRuns = 0;
      [inn.striker, inn.nonStriker] = [inn.nonStriker, inn.striker];
    }
    const chased = inn.target != null && inn.runs >= inn.target;
    /* a Test: the match's overs have all been bowled */
    const timeUp = test && totalBalls() >= matchBalls;
    const inningsEnd = inn.legal >= inn.maxBalls || inn.wkts >= allOutFor(inn.bat, inn) || chased || timeUp;
    if (overEnd && !inningsEnd) { inn.overs.push([]); assignBowler(inn, autoBowler(inn)); }
    if (inningsEnd) {
      if (!overEnd && bowler.balls % 6) bowler.overRuns = 0;
      endInnings(inn);
    }
    return { overEnd: overEnd && !inningsEnd, inningsEnd, matchEnd: !!result, mark, dayEnd: test && !result && overEnd && Math.floor(totalBalls() / dayBalls) > Math.floor((totalBalls() - 6) / dayBalls) };
  }

  function endInnings(inn) {
    inn.done = true;
    if (test) { nextTestInnings(inn); return; }
    if (innings.length % 2 === 1) startInnings(inn.bowl, inn.super);
    else {
      result = decide();
      /* level: a super over, the side that batted second batting first */
      if (result.by === "tie" && superOver) { result = null; startInnings(inn.bat, inn.super + 1); }
      else current = null;
    }
  }

  /* ---- Test match: who bats next, and the result ---- */
  function nextTestInnings(inn) {
    const n = innings.length;
    const timeUp = totalBalls() >= matchBalls;
    const name = (t) => teams[t].name;
    if (n === 4) {
      const chasing = inn.bat, other = 1 - chasing;
      const mine = totalFor(chasing), theirs = totalFor(other);
      if (mine > theirs) {
        const left = allOutFor(chasing, inn) - inn.wkts;
        result = { winner: chasing, by: "wickets", margin: left, text: `${name(chasing)} won by ${left} wicket${left === 1 ? "" : "s"}` };
      } else if (inn.wkts >= allOutFor(chasing, inn) && mine === theirs) result = { winner: null, by: "tie", margin: 0, text: "Match tied" };
      else if (inn.wkts >= allOutFor(chasing, inn)) {
        const by = theirs - mine;
        result = { winner: other, by: "runs", margin: by, text: `${name(other)} won by ${by} run${by === 1 ? "" : "s"}` };
      } else result = drawn();
      current = null;
      return;
    }
    if (n === 3) {
      /* the side that has batted twice is still behind: beaten by an innings */
      const twice = inn.bat, once = 1 - twice;
      const behind = totalFor(once) - totalFor(twice);
      if (behind > 0 && !inn.declared) {
        result = { winner: once, by: "innings", margin: behind, text: `${name(once)} won by an innings and ${behind} run${behind === 1 ? "" : "s"}` };
        current = null;
        return;
      }
      if (timeUp) { result = drawn(); current = null; return; }
      startInnings(once);
      current.target = Math.max(1, totalFor(twice) - totalFor(once) + 1);
      return;
    }
    if (timeUp) { result = drawn(); current = null; return; }
    if (n === 1) { startInnings(inn.bowl); return; }
    /* n === 2: the follow-on, or the first side bats again */
    const [a, b] = innings;
    const lead = a.runs - b.runs;
    if (lead >= followOnBy) {
      followOnOffer = { team: a.bat, lead, enforced: true };
      startInnings(b.bat);
      current.followOn = true;
    } else startInnings(a.bat);
  }
  const drawn = () => ({ winner: null, by: "draw", margin: 0, text: "Match drawn" });

  /* the side ahead after the first innings: make the other follow on, or bat again */
  function setFollowOn(enforce) {
    if (!followOnOffer || innings.length !== 3 || !current || current.legal || current.overs[0].length) return { ok: false, reason: "the third innings has started" };
    const [a, b] = innings;
    innings.pop();
    startInnings(enforce ? b.bat : a.bat);
    current.followOn = !!enforce;
    followOnOffer.enforced = !!enforce;
    return { ok: true };
  }
  /* the batting side closes its innings (a Test) */
  function declare() {
    const inn = current;
    if (!test || !inn || inn.done) return { ok: false, reason: "only in a Test innings" };
    inn.declared = true;
    const bowler = inn.bowler;
    if (bowler && bowler.balls % 6) bowler.overRuns = 0;
    endInnings(inn);
    return { ok: true, inningsEnd: true, matchEnd: !!result };
  }
  /* a new ball: due every newBallAt overs, taken before an over starts */
  function newBallDue(inn = current) { return !!(test && inn && inn.legal - inn.ballFrom >= newBallAt * 6); }
  function takeNewBall() {
    const inn = current;
    if (!newBallDue(inn) || inn.overs[inn.overs.length - 1].length) return false;
    inn.ballFrom = inn.legal;
    inn.newBalls += 1;
    return true;
  }
  /* where a Test stands: the day, the session, the time left and the lead */
  function testInfo() {
    if (!test) return null;
    const used = totalBalls();
    const day = Math.min(DAYS, Math.floor(used / dayBalls) + 1);
    const dayBall = used - (day - 1) * dayBalls;
    const s1 = Math.round(PER_DAY / 3) * 6, s2 = Math.round((2 * PER_DAY) / 3) * 6;
    const inn = current;
    const bat = inn ? inn.bat : null;
    return {
      days: DAYS, oversPerDay: PER_DAY, day, dayBall, ballsPerDay: dayBalls,
      session: dayBall < s1 ? 1 : dayBall < s2 ? 2 : 3, sessionBreaks: [s1, s2],
      ballsLeftDay: dayBalls - dayBall, ballsLeftMatch: Math.max(0, matchBalls - used), matchBalls, used,
      lead: bat == null ? 0 : totalFor(bat) - totalFor(1 - bat),
      ballAge: inn ? inn.legal - inn.ballFrom : 0, newBallAfter: newBallAt, followOnMargin: followOnBy, followOnOffer
    };
  }

  function decide() {
    const [a, b] = innings.slice(-2);
    const chasing = teams[b.bat];
    if (b.super) {
      if (b.runs === a.runs) return { winner: null, by: "tie", margin: 0, text: "Super over tied" };
      const w = b.runs > a.runs ? b.bat : a.bat;
      return { winner: w, by: "super over", margin: Math.abs(a.runs - b.runs), superOvers: b.super, text: `${teams[w].name} won the super over` };
    }
    if (b.runs > a.runs) {
      const left = allOutFor(b.bat, b) - b.wkts;
      const balls = b.maxBalls - b.legal;
      return { winner: b.bat, by: "wickets", margin: left, ballsLeft: balls,
        text: `${chasing.name} won by ${left} wicket${left === 1 ? "" : "s"}` };
    }
    if (b.runs < a.runs) {
      const by = a.runs - b.runs;
      return { winner: a.bat, by: "runs", margin: by, text: `${teams[a.bat].name} won by ${by} run${by === 1 ? "" : "s"}` };
    }
    return { winner: null, by: "tie", margin: 0, text: "Match tied" };
  }

  /* NRR contribution for a team from this match: an all-out side counts its
     full quota of overs (the standard rule) */
  function nrrTotals(teamIndex) {
    const t = { runsFor: 0, ballsFor: 0, runsAgainst: 0, ballsAgainst: 0 };
    for (const inn of innings) {
      if (inn.super) continue;                    /* super overs don't count towards NRR */
      const balls = inn.wkts >= allOutFor(inn.bat, inn) ? maxBalls : inn.legal;
      if (inn.bat === teamIndex) { t.runsFor += inn.runs; t.ballsFor += balls; }
      else { t.runsAgainst += inn.runs; t.ballsAgainst += balls; }
    }
    return t;
  }

  return {
    overs, wickets, teams, innings, ball, format, perBowler, maxBalls, superOver, test,
    days: DAYS, oversPerDay: PER_DAY,
    /* balls in this innings: the match's, or 6 in a super over (a Test: as
       many as the match has left) */
    ballsIn(inn = current) {
      if (test) return (inn ? inn.legal : 0) + Math.max(0, matchBalls - totalBalls());
      return inn ? inn.maxBalls : maxBalls;
    },
    setBowler, eligibleBowlers, swapBatters, nrrTotals,
    declare, setFollowOn, newBallDue, takeNewBall, testInfo, totalFor, totalBalls,
    get followOnOffer() { return followOnOffer; },
    get current() { return current; },
    get result() { return result; },
    oversText(inn) { return oversText(inn.legal); },
    /* fielders allowed outside the circle for the current (or given) over */
    maxOutside(overIndex) {
      /* a super over takes the field rules of the last over of the match */
      if (overIndex == null && current && current.super) return maxOutside(format, overs - 1, overs);
      const i = overIndex != null ? overIndex : current ? current.overs.length - 1 : 0;
      return maxOutside(format, i, overs);
    },
    phase(overIndex) {
      if (overIndex == null && current && current.super) return "death";
      const i = overIndex != null ? overIndex : current ? current.overs.length - 1 : 0;
      return phaseOf(format, i, overs);
    },
    rates(inn = current) {
      if (!inn) return { crr: 0, rrr: null, need: null, ballsLeft: 0 };
      const ballsLeft = (test ? inn.legal + Math.max(0, matchBalls - totalBalls()) : inn.maxBalls) - inn.legal;
      const need = inn.target != null ? inn.target - inn.runs : null;
      return { crr: runRate(inn.runs, inn.legal), rrr: need != null ? requiredRate(need, ballsLeft) : null, need, ballsLeft };
    },
    needText(inn) {
      if (!inn || inn.target == null) return "";
      if (test) {
        const need = inn.target - inn.runs;
        return need > 0 ? `Need ${need} to win` : "";
      }
      const need = inn.target - inn.runs, left = inn.maxBalls - inn.legal;
      return need > 0 ? `Need ${need} off ${left} ball${left === 1 ? "" : "s"}` : "";
    }
  };
}
