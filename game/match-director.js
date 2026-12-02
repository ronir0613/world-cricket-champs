/* ==========================================================================
   Commentary director: listens to the match events (game/match-events.js) and
   decides which recorded clip to play, using the rules in the catalogue that
   tools/commentary.py writes (assets/commentary/catalog.json).

   const director = createDirector({ commentary, rng, matchInfo, events });
     commentary  a createCommentary() instance
     matchInfo   { overs, timeOfDay: "morning"|"afternoon"|"evening"|"night" (or hour),
                   userTeam: team index, knockout }
     events      a createEvents() emitter (or call director.handle(name, payload))
   director.intro()   the intro for the time of day; resolves when it ends
   director.gap()     { busy, remaining, slug, kind, done } - how long the clip
                      playing has left, so a cutscene can hold until it ends
   director.isBusy()  an uninterruptible clip (conversation, player line) is playing

   The rules:
   - ball calls on contact / runs / boundaries / wickets / extras (ballCalls: false
     turns them off). A later call for the same ball replaces an earlier one.
   - lengthy conversations: tied to their moment (a dropped catch, a big six, a
     field change ...), one in a 5 or 10-over game, else about one per 6 overs, at least 5 overs
     apart, never two long conversations back to back, never in the first over,
     the last over of an innings or the last 2 overs of a live chase.
   - rare conversations: about one every 3-4 matches (remembered between matches),
     the weather one only in day matches.
   - pace-of-game lines only at natural gaps (over ends, dead balls), rate limited,
     each clip once a match (twice in long matches).
   - player lines only while that player is involved (Smith batting, Starc or
     Bumrah bowling, Kohli at the crease); a Kohli line is cut when he is out
     and the wicket call plays, then "Kohli goes out".
   - the right match-over clip for how the match went.
   ========================================================================== */

const KOHLI = /kohli/i;
const PLAYER_LINES = [
  { slug: "smith", name: /steve smith/i, role: "bat" },
  { slug: "starc", name: /starc/i, role: "bowl" },
  { slug: "bumrah", name: /bumrah/i, role: "bowl" }
];
const WICKET_CUE = { bowled: "bowled", caught: "catch", catch: "catch", "run out": "runout", runout: "runout", stumped: "catch", lbw: "bowled" };
const MEMORY_KEY = "wcc.commentary.v1";

function browserMemory() {
  let mem = {};
  return {
    get() {
      try { return JSON.parse(localStorage.getItem(MEMORY_KEY)) || mem; } catch { return mem; }
    },
    set(value) {
      mem = value;
      try { localStorage.setItem(MEMORY_KEY, JSON.stringify(value)); } catch { /* private mode: this session only */ }
    }
  };
}
export function memoryStore(initial = {}) {
  let mem = JSON.parse(JSON.stringify(initial));
  return { get: () => mem, set: (v) => { mem = v; } };
}

function timeOfDay(info) {
  if (info.timeOfDay) return info.timeOfDay;
  const h = info.hour;
  if (h == null) return null;
  return h < 12 ? "morning" : h < 16 ? "afternoon" : h < 19 ? "evening" : "night";
}
const nameOf = (b) => (b == null ? "" : typeof b === "string" ? b : b.name || "");

export function createDirector({
  commentary, rng = Math.random, matchInfo = {}, events = null,
  memory = typeof localStorage !== "undefined" ? browserMemory() : memoryStore(), ballCalls = true
} = {}) {
  const chance = (p) => rng() < p;
  const when = timeOfDay(matchInfo);
  const dayMatch = matchInfo.day ?? (when ? when === "morning" || when === "afternoon" : false);
  let oversPer = matchInfo.overs || 20;

  /* ---- what this match has said ---- */
  const used = new Map();              /* slug -> [ball index, ...] */
  const history = [];                  /* { ball, slug, category, reason } */
  let ballIndex = 0;                   /* legal balls bowled in the match */
  let lastLongBall = -Infinity, longCount = 0, longPending = null;
  let lastPaceBall = -Infinity;
  let lastKohliBall = -Infinity;
  let kohliIntro = null;               /* his walk-in line, waiting for him to face */
  let pending = new Set();             /* gap triggers raised mid-ball */
  let ball = null;                     /* this delivery: { shot, said, contact } */
  let innStats = null;                 /* per innings: recent balls, partnership */
  let prevRequired = null;

  /* ---- between matches: rare conversations and variety ---- */
  const saved = { matches: 0, lastRare: 0, rare: {}, lengthy: {}, lastEnd: null, ...(memory.get() || {}) };
  const matchNo = saved.matches + 1;
  saved.matches = matchNo;
  memory.set(saved);
  const since = matchNo - (saved.lastRare || 0);
  const rarePlanned = since >= 4 || (since === 3 && chance(0.5));
  let rareAt = null;                   /* match ball index from which a rare one may play */
  let rareDone = false;

  const info = (slug) => commentary.info(slug) || {};
  const usedCount = (slug) => (used.get(slug) || []).length;

  function record(slug, reason) {
    const cat = info(slug).category;
    if (!used.has(slug)) used.set(slug, []);
    used.get(slug).push(ballIndex);
    history.push({ ball: ballIndex, slug, category: cat, reason });
    if (cat === "lengthy" || cat === "rare") {
      lastLongBall = ballIndex; longPending = null;
      if (cat === "lengthy") { longCount += 1; saved.lengthy[slug] = matchNo; }
      if (cat === "rare") { rareDone = true; saved.lastRare = matchNo; saved.rare[slug] = matchNo; }
      memory.set(saved);
    }
    if (info(slug).tag === "kohli") lastKohliBall = ballIndex;
    if (cat === "pace") lastPaceBall = ballIndex;
  }
  /* play now if nothing is talking, else wait for the gap (never cuts a call) */
  function line(slug, reason, { ttl = 10, now = false, valid } = {}) {
    if (!slug || !commentary.has(slug)) return false;
    /* every Kohli line (bar "Kohli out") is only true while he is in: checked again when it starts */
    if (!valid && info(slug).tag === "kohli") valid = kohliNotOut;
    const opts = { ttl, valid, onStart: (s) => record(s, reason) };
    if (now) return commentary.play(slug, opts);
    commentary.play(slug, { ...opts, wait: true });
    return true;
  }
  function call(slug) {
    if (!ballCalls || !slug) return;
    if (ball) { if (ball.said === slug) return; ball.said = slug; }
    commentary.say(slug);
  }

  /* ---- match state from an event payload ---- */
  let latest = null;                   /* the last state seen, for lines checked when they start */
  function snap(p = {}) {
    const s = snapNow(p);
    if (s.inn) latest = s;
    return s;
  }
  function snapNow(p = {}) {
    const m = p.match || null;
    const inn = (p.innings && typeof p.innings === "object" ? p.innings : null) || (m && m.current) || null;
    if (m && m.overs) oversPer = matchInfo.overs || m.overs;
    const innIndex = m && inn ? Math.max(0, m.innings.indexOf(inn)) : (p.inningsIndex ?? 0);
    const legal = inn ? inn.legal : 0;
    const total = m ? m.innings.reduce((s, i) => s + (i.legal || 0), 0) : ballIndex;
    const ballsLeft = oversPer * 6 - legal;
    const need = inn && inn.target != null ? inn.target - inn.runs : null;
    const rr = legal ? (inn.runs * 6) / legal : 0;
    const rrr = need != null && ballsLeft > 0 ? (need * 6) / ballsLeft : null;
    const at = (i) => (inn && inn.batters && inn.batters[i]) || null;
    return {
      m, inn, innIndex, legal, total, ballsLeft, need, rr, rrr,
      runs: inn ? inn.runs : 0, wkts: inn ? inn.wkts : 0,
      chasing: innIndex === 1 || (inn && inn.target != null),
      striker: at(inn && inn.striker), nonStriker: at(inn && inn.nonStriker),
      bowler: (inn && inn.bowler) || null
    };
  }
  /* true only while Kohli is batting in the latest innings: at the crease and
     not out. A queued line of his is dropped once he is out, and also when
     he is not in this innings at all (his side bowling, or not yet in), which
     the old "not out" check let through */
  function kohliNotOut() {
    if (!latest) return true;            /* no match state seen yet: nothing to check against */
    return !!atCrease(latest, KOHLI);
  }
  const onStrike = (re) => () => !!(latest && latest.striker && !latest.striker.out && re.test(latest.striker.name));
  const atCrease = (s, re) => [s.striker, s.nonStriker].find((b) => b && !b.out && re.test(b.name));

  /* ---- long conversations ---- */
  /* short matches get few: one in a 5 or 10-over game, then about one per 6 overs */
  const budget = () => (oversPer <= 10 ? 1 : Math.max(2, Math.round((oversPer * 2) / 6)));
  const LONG_GAP = 30;                 /* five overs */
  /* a conversation waiting in the queue for its gap (cleared if it expired there) */
  function longQueued() {
    if (longPending && !commentary.queued.includes(longPending) && (commentary.current || {}).slug !== longPending) longPending = null;
    return !!longPending;
  }
  function longAllowed(s) {
    if (longQueued() || commentary.busy) return false;
    if (s.total < 6) return false;                          /* not in the first over */
    if (s.ballsLeft <= 6) return false;                     /* not in the last over of an innings */
    if (s.chasing && s.need > 0 && s.ballsLeft <= 12) return false;   /* last 2 overs of a live chase */
    return s.total - lastLongBall >= LONG_GAP;
  }
  function tryLengthy(slug, s, p, reason) {
    if (!commentary.has(slug) || usedCount(slug) || longCount >= budget() || !longAllowed(s)) return false;
    const lastMatch = saved.lengthy[slug] === matchNo - 1;
    let odds = p * (lastMatch ? 0.4 : 1);
    if (!longCount && s.total > oversPer * 6 * 0.8) odds = Math.min(0.9, odds * 2);   /* running out of match */
    if (!chance(odds)) return false;
    longPending = slug;
    line(slug, reason, { ttl: 12 });
    return true;
  }
  function tryRare(s) {
    if (!rarePlanned || rareDone || rareAt == null || s.total < rareAt || !longAllowed(s)) return false;
    const options = ["rare-time", "rare-weather", "rare-producer", "rare-microphone", "rare-staff"]
      .filter((slug) => commentary.has(slug) && (!info(slug).dayOnly || dayMatch));
    if (!options.length) return false;
    const oldest = Math.min(...options.map((o) => saved.rare[o] || 0));
    const pick = options.filter((o) => (saved.rare[o] || 0) === oldest);
    const slug = pick[Math.floor(rng() * pick.length) % pick.length];
    longPending = slug;
    line(slug, "rare", { ttl: 12 });
    return true;
  }

  /* ---- pace of the game ---- */
  const paceGap = () => 6 * Math.max(2, Math.round(oversPer / 5));
  function paceCandidates(s) {
    const st = innStats || newStats();
    const minBalls = 6 * Math.max(1, Math.min(2, Math.round(oversPer / 5)));
    const out = [];
    if (pending.has("fielding")) out.push(["pace-fielding", "fielding under pressure"]);
    if (s.wkts >= 3 && s.runs < s.wkts * 10) out.push(["pace-collapse", "wickets, low score"]);
    const recent = st.recent.slice(-12);
    const recentRuns = recent.reduce((a, b) => a + b.runs, 0), recentWkts = recent.filter((b) => b.wicket).length;
    const before = s.legal - recent.length > 0 ? ((s.runs - recentRuns) * 6) / (s.legal - recent.length) : 0;
    if (recent.length >= 12 && ((recentWkts >= 2 && before >= 8) || (s.wkts >= 3 && recentWkts === 0 && recentRuns >= 20)))
      out.push(["pace-comeback", "comeback"]);
    if (s.chasing && s.rrr != null && prevRequired != null && s.rrr > prevRequired + 0.4 && s.rrr > s.rr + 1 && s.rrr >= 8)
      out.push(["pace-rrr-rising", "required rate rising"]);
    const domRuns = Math.min(35, Math.max(18, oversPer * 1.6));
    if ([s.striker, s.nonStriker].some((b) => b && !b.out && b.runs >= domRuns && b.balls && (b.runs * 100) / b.balls >= 150))
      out.push(["pace-dominates", "batter dominates"]);
    const part = s.inn && s.inn.partnership;
    const pBalls = part ? part.balls : s.legal - st.partnershipFrom.legal, pRuns = part ? part.runs : s.runs - st.partnershipFrom.runs;
    if (pBalls >= Math.min(24, oversPer * 6 * 0.3) && pRuns >= pBalls * 1.2) out.push(["pace-partnership", "partnership"]);
    if (s.legal >= minBalls && s.rr >= 10.5) out.push(["pace-high-rate", "run rate high"]);
    if (s.legal >= minBalls && s.rr <= 6) out.push(["pace-slow-rate", "run rate slow"]);
    const maxUses = oversPer > 10 ? 2 : 1;
    return out.filter(([slug]) => usedCount(slug) < maxUses && (used.get(slug) || [-Infinity]).every((b) => s.total - b >= 48));
  }
  function tryPace(s, odds, reason) {
    if (commentary.busy || longQueued() || s.total - lastPaceBall < paceGap()) return false;
    const options = paceCandidates(s);
    if (!options.length || !chance(odds)) return false;
    const [slug, why] = options[0];
    if (slug === "pace-fielding") pending.delete("fielding");
    return line(slug, `${reason}: ${why}`, { ttl: 8 });
  }

  /* ---- players ---- */
  function tryPlayer(s, reason) {
    if (commentary.busy || longQueued()) return false;
    /* Kohli lines are about the man on strike, so nobody mistakes them for his partner */
    const kohli = s.striker && !s.striker.out && KOHLI.test(s.striker.name) ? s.striker : null;
    if (kohli && pending.has("kohli-rhythm") && !usedCount("kohli-rhythm")) {
      pending.delete("kohli-rhythm");
      return line("kohli-rhythm", `${reason}: Kohli in rhythm`, { ttl: 8, valid: onStrike(KOHLI) });
    }
    if (kohli && !usedCount("virat") && kohli.balls >= 4 && s.total - lastKohliBall >= 12 && chance(0.5))
      return line("virat", `${reason}: Kohli at the crease`, { ttl: 8, valid: onStrike(KOHLI) });
    for (const pl of PLAYER_LINES) {
      if (usedCount(pl.slug)) continue;
      const on = pl.role === "bat" ? atCrease(s, pl.name) : s.bowler && pl.name.test(s.bowler.name) ? s.bowler : null;
      if (on && chance(0.6)) return line(pl.slug, `${reason}: ${on.name} ${pl.role === "bat" ? "batting" : "bowling"}`, { ttl: 8 });
    }
    return false;
  }

  /* an over has ended: the main gap for everything that is not a ball call */
  function overGap(s) {
    if (commentary.busy) return;
    if (tryRare(s)) return;
    if (tryPlayer(s, "over end")) return;
    const midInnings = s.legal >= oversPer * 6 * 0.3 && s.legal <= oversPer * 6 * 0.75;
    const struggle = (s.wkts >= 3 && s.rr < 7) || (s.rrr != null && s.rrr >= 12);
    if (struggle && tryLengthy("lengthy-10-difficult", s, 0.5, "difficult batting")) return;
    if (s.chasing && s.legal >= 12 && tryLengthy("lengthy-02-chase", s, 0.35, "the chase")) return;
    if (s.bowler && s.bowler.kind === "pace" && s.legal >= 12 && tryLengthy("lengthy-03-fast-bowlers", s, 0.25, "fast bowler on")) return;
    if (midInnings && tryLengthy("lengthy-01", s, 0.2, "quiet middle overs")) return;
    tryPace(s, 0.75, "over end");
  }

  function newStats(s) {
    return { recent: [], partnershipFrom: { legal: s ? s.legal : 0, runs: s ? s.runs : 0 } };
  }

  /* ---- events ---- */
  const on = {
    ballStart(p) {
      const s = snap(p);
      /* his walk-in line, held back until he is out in the middle: the next
         ball after he comes in, at either end */
      if (kohliIntro) {
        if (atCrease(s, KOHLI)) { line(kohliIntro, "Kohli out in the middle", { ttl: 6, valid: () => !!(latest && atCrease(latest, KOHLI)) }); kohliIntro = null; }
        else kohliIntro = null;
      }
      if (!innStats) innStats = newStats(s);
      ball = { said: null, shot: null, contact: false };
      /* an innings' first ball: a strike bowler opening gets his line */
      if (s.legal === 0 && !commentary.busy) {
        for (const pl of PLAYER_LINES) {
          if (pl.role === "bowl" && !usedCount(pl.slug) && s.bowler && pl.name.test(s.bowler.name || nameOf(p.bowler)) && chance(0.6)) {
            line(pl.slug, `opening the bowling: ${s.bowler.name}`, { ttl: 6 });
            break;
          }
        }
      }
    },
    firstStrike(p) {
      /* the clip talks about Virat Kohli: it is his line only (it used to play
         for every other batter instead, so it named Kohli with him nowhere) */
      const name = nameOf(p.batter ?? p.name);
      if (!KOHLI.test(name) || commentary.busy || usedCount("first-strike") >= (oversPer > 10 ? 2 : 1)) return;
      if (kohliIntro) return;                      /* his walk-in line is still to come */
      if (chance(0.5)) line("first-strike", `first strike: ${name}`, { ttl: 4, valid: onStrike(KOHLI) });
    },
    contact(p) {
      if (!ball) ball = { said: null };
      ball.contact = true;
      ball.shot = p.shot || p.kind || null;
      ball.kind = p.kind || null;
    },
    runCalled(p) { if (p.runs >= 1 && p.runs <= 3) call(String(p.runs)); },
    boundary(p) {
      const s = snap(p);
      call(p.runs === 6 ? "6" : "4");
      if (p.runs === 6) tryLengthy("lengthy-09-big-six", s, 0.45, "big six");
      else if (ball && /cover/i.test(ball.shot || "")) tryLengthy("lengthy-06-cover-drive", s, 0.6, "cover drive");
    },
    extra(p) {
      const t = p.type;
      call(t === "wide" ? "wide" : t === "noball" ? "noball" : /^(leg)?byes?$/.test(t || "") ? "byes" : null);
    },
    wicket(p) {
      const s = snap(p);
      const name = nameOf(p.batter);
      const kohli = KOHLI.test(name);
      if (kohli) commentary.cut("kohli");            /* the Kohli exception: his line stops for the wicket */
      call(WICKET_CUE[p.how] || "catch");
      /* the game plays "Kohli out" as the wicket call itself; only queue it if that did not happen */
      const cur = commentary.current;
      if (kohli && !(cur && cur.slug === "kohli-out") && !usedCount("kohli-out")) {
        record("kohli-out", "Kohli out");
        commentary.play("kohli-out", { priority: 95, queue: true, ttl: 25 });
      }
      if (innStats) innStats.partnershipFrom = { legal: s.legal, runs: s.runs };
    },
    dropped(p) {
      const s = snap(p);
      if (!tryLengthy("lengthy-08-dropped", s, 0.7, "dropped catch")) pending.add("fielding");
    },
    misfield() { pending.add("fielding"); },
    ballDone(p) {
      const s = snap(p);
      const ev = p.event || {};
      if (ball && !ball.said && !ev.wicket && !ev.extra && !ev.boundary && !(ev.runs > 0)) {
        const kind = ev.kind || (ball && ball.kind);
        call(kind === "leave" || kind === "beaten" || (ball && !ball.contact) ? "miss-and-leave" : "0");
      }
      const legalBall = ev.extra !== "wide" && ev.extra !== "noball";
      if (!p.match && legalBall) ballIndex += 1; else ballIndex = s.total || ballIndex;
      if (!innStats) innStats = newStats(s);
      if (legalBall) innStats.recent.push({ runs: (ev.runs || 0) + (ev.boundary || 0), wicket: !!ev.wicket });
      /* Kohli finding his rhythm: said at the next gap */
      const k = atCrease(s, KOHLI);
      const rhythmRuns = Math.min(25, Math.max(12, oversPer * 1.2));
      if (k && !usedCount("kohli-rhythm") && k.balls >= 6 && k.runs >= rhythmRuns && (k.runs * 100) / k.balls >= 130 && k.runs < 50) pending.add("kohli-rhythm");
      /* a dead ball (dot or single, nothing else on) is a small gap */
      const quiet = !ev.wicket && !ev.boundary && !ev.extra && (ev.runs || 0) <= 1;
      if (quiet && s.legal % 6 !== 0 && !commentary.busy) {
        if (pending.has("kohli-rhythm") && tryPlayer(s, "dead ball")) return;
        tryPace(s, pending.has("fielding") ? 0.6 : 0.12, "dead ball");
      }
      ball = null;
    },
    milestone(p) {
      if (!KOHLI.test(nameOf(p.batter))) return;
      const slug = p.runs >= 100 ? "kohli-century" : p.runs >= 50 ? "kohli-fifty" : null;
      if (slug && !usedCount(slug)) line(slug, `Kohli ${p.runs}`, { ttl: 12 });
    },
    overEnd(p) {
      const s = snap(p);
      ballIndex = s.total || ballIndex;
      overGap(s);
      if (s.rrr != null) prevRequired = s.rrr;
    },
    inningsEnd() { innStats = null; pending.clear(); prevRequired = null; kohliIntro = null; },
    fieldChanged(p) {
      const s = snap(p);
      if (p.legGap) tryLengthy("lengthy-07-leadership", s, 0.6, "leg-side gap");
      else tryLengthy("lengthy-04-pressure", s, 0.45, "field changed");
    },
    bowlerSideChanged(p) { tryLengthy("lengthy-05-modern-t20", snap(p), 0.5, "bowler changed sides"); },
    /* he is walking out to the middle: the held "here's Virat" line goes now */
    batterWalkIn(p) {
      if (!kohliIntro || !KOHLI.test(nameOf(p.batter ?? p.name))) return;
      line(kohliIntro, "Kohli walking out", { ttl: 8 });
      kohliIntro = null;
    },
    batterIn(p) {
      const s = snap(p);
      if (innStats) innStats.partnershipFrom = { legal: s.legal, runs: s.runs };
      if (!KOHLI.test(nameOf(p.batter ?? p.name))) return;
      const chasing = p.chasing ?? (typeof p.innings === "number" ? p.innings >= 1 && s.chasing : s.chasing);
      const slug = chasing ? "kohli-in-chase" : "kohli-in-first";
      /* "here's Virat Kohli" goes with him walking out: at the start of an
         innings that is the walk-out itself; after a wicket it waits for the
         next ball (the event fires while the fielders are still celebrating) */
      if (p.afterWicket) { kohliIntro = slug; return; }
      line(slug, chasing ? "Kohli in to chase" : "Kohli in, first innings", { ttl: 15, valid: s.inn ? () => !!(latest && atCrease(latest, KOHLI)) : undefined });
    },
    matchEnd(p) {
      const slug = endClip(p);
      saved.lastEnd = slug;
      memory.set(saved);
      longPending = null;
      line(slug, "match over", { ttl: 120 });
    }
  };

  function endClip(p) {
    const m = p.match || null;
    const result = p.result || (m && m.result) || {};
    const text = typeof result === "string" ? result : result.text || "";
    const winner = typeof result === "object" ? result.winner : undefined;
    let margin = p.margin ?? (typeof result === "object" ? result.margin : null);
    let by = (typeof result === "object" && result.by) || (/wicket/i.test(text) ? "wickets" : /run/i.test(text) ? "runs" : /tie/i.test(text) ? "tie" : null);
    if (margin && typeof margin === "object") { by = margin.wickets != null ? "wickets" : "runs"; margin = margin.wickets ?? margin.runs; }
    const tie = by === "tie" || (winner === null && !!(m && m.result));
    const userWon = p.userWon ?? (matchInfo.userTeam != null && winner != null ? winner === matchInfo.userTeam : null);
    const sixes = p.sixes ?? (m ? m.innings.reduce((a, i) => a + (i.sixes || 0), 0) : 0);
    const maxWkts = (m && m.wickets) || 10;
    const close = tie || (by === "runs" && margin <= Math.max(5, oversPer * 0.5)) || (by === "wickets" && margin <= Math.max(1, Math.round(maxWkts * 0.2)));
    const big = (by === "runs" && margin >= Math.min(40, Math.max(15, oversPer * 2))) || (by === "wickets" && margin >= Math.max(3, Math.round(maxWkts * 0.7)));
    if ((p.knockout ?? matchInfo.knockout) && userWon !== false) return "over-memorable";
    if (p.upset) return "over-upset";
    if ((p.leadChanges || 0) >= 3) return "over-fortunes";
    if (close) return "over-close";
    if (big) return userWon === false ? "over-defeat" : "over-dominant";
    if (userWon === false) return "over-defeat";
    if (sixes >= Math.max(4, Math.round(oversPer * 0.6))) return "over-entertaining";
    if (userWon) return "over-team-effort";
    return "over-entertaining";
  }

  function handle(name, payload = {}) {
    const fn = on[name];
    if (fn) fn(payload);
  }
  const off = events ? events.on("*", (payload, name) => handle(name, payload)) : null;

  /* plan the rare conversation's window: somewhere in the middle of the match */
  if (rarePlanned) {
    const total = oversPer * 12;
    rareAt = Math.round(total * (0.2 + rng() * 0.45));
  }

  return {
    handle,
    intro() { return commentary.intro(when || undefined); },
    gap() {
      const c = commentary.current;
      return { busy: !!c && !c.interruptible, remaining: commentary.remaining(), slug: c ? c.slug : null, kind: c ? c.kind : null, done: commentary.idle() };
    },
    isBusy() { const c = commentary.current; return !!c && !c.interruptible; },
    get history() { return history.slice(); },
    /* the game said a line itself ("Kohli out" as the wicket call): count it,
       so the director does not queue it again when the wicket event arrives */
    said(slug, reason = "said by the game") { record(slug, reason); },
    get rarePlanned() { return rarePlanned; },
    get matchNo() { return matchNo; },
    endClip,
    destroy() { if (off) off(); }
  };
}
