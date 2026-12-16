/* ==========================================================================
   Practice match (2 overs a side, from the nets) and Quick Match (India v
   Australia, 5 overs a side, full XIs, commentary) in the nets' stadium.

   You bat one innings and bowl the other against a CPU side. Batting works
   as in the nets, plus calling runs; bowling is aiming a spot on the pitch,
   picking the delivery and timing the release. Fielders chase, catch and
   throw; run-outs happen at either end.

   startPracticeMatch({ level, teamCode, onExit })
   startPracticeMatch({ mode: "quick", teamCode, oppCode, overs, level, onExit })
     Quick Match opens on the stadium with the intro commentary, then the toss.
   Rules: game/match-rules.js. Fielding and running: game/fielding.js.
   ========================================================================== */
import { graphicsFor, watchFrames } from "./graphics.js";
import * as THREE from "three";
import { PITCH, LEVELS, VARIATIONS, readOf, makeRng, planDelivery, planCustomDelivery, releaseFrom, sampleAt, contactPlan, resolveShot, SWING_LEAD, timeAtZ, PITCHES, setPitch, setWeather, mirrorPlan, carryOn, velocityAt } from "./ball.js";
import { pickShot, shotSuit, shotGuide } from "./shots.js";
import { cpuTimingSpread } from "./cpu-bat.js";
import { makePressClock, timingOffset, TOUCH_WINDOWS } from "./press-time.js";
import { buildWorld, buildBall } from "./world.js";
import { GROUNDS } from "./grounds.js";
import { loadRig } from "./rig.js";
import { createSquadBatter, createSquadBowler, rigKit, lookFor } from "./squad-nets.js";
import { strokeFor, BATTER_SPOT, STANCE_SHIFT, KITS } from "./figure.js";
import { makeAudio, el, readSettings } from "./nets.js";
import { ENDS, RUN_TIME, RUN_DELAY, fieldPositions, playOut, ballAtEnd, runnerZ, outOfGround, chooseRuns, throwEnd, bestGap,
  FIELD_PRESETS, enforceCircle, circleLimit, legGap, withKeeperAndBowler } from "./fielding.js";
import { createFieldMap } from "./field-map.js";
import { createMatch, dismissalText } from "./match-rules.js";
import { createCommentary } from "./commentary.js";
import { SQUADS, shortName, batHand, bowlArm, bowlStyle } from "./squads.js";
import { createDirector } from "./match-director.js";
import { matchClock, periodOf, formatClock, testClock } from "./match-clock.js";
import { resolveTeam, whitesKit } from "./teams.js";
import { createCutscenes } from "./cutscenes.js";
import { simulateTo, nextEvent as simNextEvent, chooseBowler as simChooseBowler, captainCalls, shouldDeclare, shouldEnforceFollowOn, stopper } from "./match-sim.js";
import { createEvents } from "./match-events.js";
import { isHeroBall, heroOverPlan } from "./story/hero-plan.js";
import { createInput } from "./match-input.js";
import { renderHints, runKey, scorecardHtml, fullCardHtml } from "./match-hud.js";
import { matchFeats } from "./headlines.js";
import { matchTheme, matchBrand, crestHtml, bugHtml, presentHtml, inningsTabsHtml, playerOfMatch } from "./scoreboard.js";
import { lbwTracking, edgeCheck, onField, reviewResult, reviewPace, runOutMargin, runOutTruth, createReviews, cpuWantsReview,
  REVIEWS_PER_INNINGS, REFER_MARGIN } from "./umpiring.js";
import { createReplay, uprightYaw } from "./replay.js";
import { createWicketPhysics } from "./wicket-physics.js";
import { createPrematch, wearArmband } from "./prematch.js";

const USER = 0, CPU = 1;
const NAMES = {
  user: ["A. Mehra", "J. Okoro", "R. Sato", "T. Byrne", "K. Desai"],
  cpu: ["L. Varga", "O. Mensah", "P. Laine", "H. Duarte", "C. Ives"]
};
const SKINS = ["#a8774f", "#d9a882", "#8a5a3c", "#c99a76", "#6f4a33", "#e0b48f"];
const CPU_SKILL = { Club: 0.25, Domestic: 0.55, International: 0.85 };
const WIDE_OFF = -0.92, WIDE_LEG = 0.5, WIDE_HIGH = 1.85;
/* A Test umpire calls a wide only when it is out of the batter's reach: the
   white-ball guideline lines (above) do not apply, so the lines are wider
   and a ball just down the leg side is not a wide on its own */
const TEST_WIDE_OFF = -1.25, TEST_WIDE_LEG = 0.95;
/* how often a CPU bowler strays: a wide or overstepping */
const CPU_EXTRAS = { Club: { wide: 0.06, noball: 0.03 }, Domestic: { wide: 0.04, noball: 0.02 }, International: { wide: 0.025, noball: 0.012 } };
const KIT_ALIAS = { NZ: "NZL" };
const KOHLI = /kohli/i;
/* lines that are wickets (a Kohli line is cut for them) */
const WICKET_LINES = ["bowled", "catch", "catch-keeper", "catch-high", "runout", "stumped", "decision-out"];
/* the stadium screens during a review and for the decision */
const SCREEN_PENDING = (what) => ({ lines: [["THIRD UMPIRE", 64, "#ffffff", 0.24], ["DECISION PENDING", 92, "#f2c230", 0.55], [what.toUpperCase(), 46, "#ffffff", 0.93]], bg: ["#14161c", "#272b34"], band: "#3b3f48" });
const SCREEN_DECISION = (out, sub) => ({ lines: [["DECISION", 56, "#ffffff", 0.2], [out ? "OUT" : "NOT OUT", out ? 230 : 170, "#ffffff", 0.56], [sub.toUpperCase(), 46, "#ffffff", 0.93]],
  bg: out ? ["#8f1414", "#c62828"] : ["#0f6b3a", "#16924f"], band: out ? "#5e0b0b" : "#0a4a28" });
const OVERTHROW_CHANCE = 0.07;
/* seconds the bowler holds his appeal (the clip is 1.67 s) before walking back */
const APPEAL_HOLD = 2.6;
const DUCK_HIGH = 1.3;            /* a ball passing the stumps above this, unplayed, is ducked */
const REACT_HOLD = 2.2;           /* the bowler's hands-on-head after beating the edge */
/* where the officials stand: the bowler's-end umpire a couple of strides behind
   the stumps, a little to the side away from the bowler; square leg level with
   the striker's popping crease */
const UMPIRE_BACK = 2.1, UMPIRE_SIDE = 0.06;      /* in line with the stumps (was 0.32 to the side) */
/* seconds from the start of the delivery to letting go: a moment at his mark
   (ready: shines the ball, eyes on the batter, rocks back), then a proper
   approach from a jog up to full pace, long enough to watch him come in and
   get set for the shot */
/* A pace bowler runs in about 20 m (before, about 10 m, which looked short), a spinner
   a few strides */
/* seconds from his mark to the release, by type: a quick's long run, a
   fast-medium bowler's shorter one, a spinner's few strides; and of that, how
   long he stands at his mark first */
const RUN_TIMES = { fast: 6.0, medium: 4.7, spin: 3.2, ready: { fast: 1.1, medium: 1.0, spin: 0.9 } };
const LEG_UMPIRE = { x: 18.5, z: 1.22 };
let active = null;

/* the running session (for tests and tools) */
export function currentPracticeMatch() { return active; }

/* ---------- a match left part-way: saved after every ball ----------
   { v, savedAt, options (the plain ones the match was started with), first,
     log: [{ b: ball event } | { bowler: name }], summary } in localStorage.
   Starting the match again with options.resume replays the log through the
   rules engine and picks up at the next ball. A finished match clears it. */
export const SAVE_KEY = "world-cricket-champs-match-in-progress";
const SAVE_OPTIONS = ["mode", "level", "difficulty", "teamCode", "oppCode", "overs", "wickets", "format", "startHour", "knockout", "label", "noRestart", "pitch", "cwc", "venue",
  "days", "oversPerDay", "comp", "backLabel", "weather"];
/* what autoplay can run to (the pause menu): [until, label] */
const AUTOPLAY = [["over", "Rest of this over"], ["overs:5", "Next 5 overs"], ["overs:10", "Next 10 overs"], ["innings", "End of the innings"], ["match", "End of the match"]];
const AUTOPLAY_TEST = [["session", "To the next session break"], ["day", "To stumps"]];
const AUTOPLAY_LABEL = Object.fromEntries([...AUTOPLAY, ...AUTOPLAY_TEST]);
/* the settings the pause menu can change during a match: [key, label, hint] */
const LIVE_PREFS = [
  ["skipWalkouts", "Skip walk-outs", "The teams and new batters walking out"],
  ["skipCelebrations", "Skip celebrations", "Wickets, fifties and hundreds, the dugout"],
  ["skipOverCards", "Skip end-of-over summaries", ""],
  ["skipReplays", "Skip replays", "The ball again while the commentators talk"],
  ["skipReviews", "Skip reviews", "Straight to the third umpire's decision"],
  ["autoBowler", "Pick my bowlers for me", "The captain's choice at the start of each over"],
  ["timingBar", "Timing bar", "Early, perfect or late after each shot"],
  ["hints", "Button hints", ""],
  ["ballTrail", "Ball trail", ""],
  ["camFollow", "Follow the ball after the shot", ""],
  ["camFixed", "Fixed batting camera", "The camera stays back instead of riding the run-up"]
];
const PREF_DEFAULTS = { skipIntro: false, skipWalkouts: false, skipCelebrations: false, skipOverCards: false, skipReplays: false, skipReviews: false,
  autoBowler: false, autoplaySpeed: "watch", timingBar: true, hints: true, ballTrail: true, camFollow: true, camFixed: false, commentary: true, commentaryVolume: 0.9 };
function readPrefs() { return { ...PREF_DEFAULTS, ...readSettings() }; }
function writePrefs(patch) {
  try {
    const all = { ...JSON.parse(localStorage.getItem("wcc-settings") || "{}"), ...patch };
    localStorage.setItem("wcc-settings", JSON.stringify(all));
  } catch (_) { /* not remembered */ }
}
export function savedMatch() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    return s && s.v === 1 && Array.isArray(s.log) ? s : null;
  } catch (_) { return null; }
}
export function clearSavedMatch() { try { localStorage.removeItem(SAVE_KEY); } catch (_) { /* private mode */ } }

export function startPracticeMatch(options) {
  if (active) active.destroy();
  active = createSession(options);
  return active;
}

function createSession(options) {
  const { mode = "practice", level = "Club", teamCode = "IND", oppCode = null, skipIntro = false, onExit = () => {} } = options;
  const quick = mode === "quick";
  /* Easy / Medium / Hard: Easy shows where each ball will pitch while the bowler runs in */
  const DIFFICULTY = ["Easy", "Medium", "Hard"].includes(options.difficulty) ? options.difficulty : level === "Club" ? "Easy" : level === "International" ? "Hard" : "Medium";
  const TEST = options.format === "Test";
  const DAYS = TEST ? Math.max(1, options.days || 5) : 0;
  const OVERS = TEST ? Math.max(1, options.oversPerDay || 90) : options.overs || (quick ? 5 : 2);
  const WICKETS = options.wickets || (quick ? 10 : 3);
  const FORMAT = options.format || (OVERS > 20 ? "ODI" : "T20");
  /* "20 overs a side", or "5-day Test" */
  const SPAN = TEST ? `${DAYS}-day Test${OVERS !== 90 ? ` · ${OVERS} overs a day` : ""}` : `${OVERS} overs a side`;
  let prefs = readPrefs();
  const QUICK_TOSS = !!(options.quickToss || prefs.skipIntro);
  /* the day clock: a fixture's real start (14:00 by default) through the match schedule */
  const START_HOUR = options.startHour ?? (quick ? 14 : null);
  const mclock = START_HOUR != null && !TEST ? matchClock({ format: FORMAT, startHour: START_HOUR, overs: OVERS }) : null;
  /* a Test's day: sessions, lunch and tea, stumps */
  const tclock = TEST && quick ? testClock({ oversPerDay: OVERS, startHour: options.startHour ?? 10.5 }) : null;
  const settings = readSettings();
  const audio = makeAudio(settings);
  const levelCfg = LEVELS[level] || LEVELS.Club;
  const html = document.documentElement;
  const host = document.querySelector("#gameScreen");
  host.hidden = false;
  html.classList.add("game-on");
  window.dispatchEvent(new Event("wcc:game-start"));

  const cpuCode = oppCode || (teamCode === "AUS" ? (quick ? "IND" : "ENG") : "AUS");
  /* a national squad, or a league franchise (game/teams.js) */
  const squadTeam = (code) => {
    if (SQUADS[code]) return { ...SQUADS[code], short: code, kit: KITS[code] || KITS[KIT_ALIAS[code]] || KITS.NET };
    const t = resolveTeam(code);
    return { ...t, short: t.short || code, kit: t.kit || KITS.NET };
  };
  /* a Test is played in whites: the team's colour on the cap, helmet and trim */
  const dressFor = (t) => (TEST ? { ...t, kit: whitesKit(t.kit) } : t);
  const teams = (options.teams
    ? options.teams.map((t) => ({ ...t, short: t.short || t.code, kit: t.kit || KITS.NET }))
    : quick
    ? [squadTeam(teamCode), squadTeam(cpuCode)]
    : [
      { name: teamCode, short: teamCode, code: teamCode, players: NAMES.user, kit: KITS[teamCode] || KITS.IND },
      { name: cpuCode, short: cpuCode, code: cpuCode, players: NAMES.cpu, kit: KITS[cpuCode] }
    ]).map(dressFor);
  let match = null;
  /* everything that happens in the match goes out as an event (game/match-events.js) */
  const events = createEvents();
  const emit = (name, payload = {}) => events.emit(name, { ...payload, match, innings: match && match.current, teams, quick });
  const struck = new Set();      /* batters who have faced a ball, for firstStrike */
  const commentary = quick ? createCommentary({ volume: Math.min(1, (prefs.commentaryVolume ?? 0.9) * Math.min(1, (settings.sfxVolume ?? 0.6) * 1.5 + 0.1)),
    enabled: settings.sfx !== false && prefs.commentary !== false }) : null;
  /* ball calls stay live in this file (sayNow); the director picks everything longer */
  const director = commentary ? createDirector({ commentary, events, ballCalls: false,
    matchInfo: { overs: OVERS, hour: START_HOUR, timeOfDay: START_HOUR != null ? periodOf(START_HOUR) : undefined, userTeam: USER, knockout: !!options.knockout } }) : null;
  /* Story Mode (game/story): you play only the hero's moments. options.story =
     { hero: name, first: 0 | 1 (who bats first, no toss), bowls: bool,
       objectives: [{ text, required, test(line) }], line(match) } */
  const STORY = options.story || null;
  const HERO = STORY ? STORY.hero : null;
  const quitLabel = options.backLabel ? `Quit to ${options.backLabel}` : options.onComplete ? "Quit to CWC27" : quick ? "Quit to home" : "Quit to nets";
  const title = quick ? `${teams[0].name} <small>v</small> ${teams[1].name}` : `${teamCode} v ${cpuCode}`;
  /* the look (game/scoreboard.js): Test, World Cup, league or the broadcast default */
  const THEME = matchTheme(options, teams);
  const BRAND = matchBrand(options);

  /* ---------- HUD ---------- */
  host.innerHTML = "";
  const ui = el(`
    <div class="g-root m-root" data-stage="${quick ? "pre" : "play"}" data-theme="${THEME}"${BRAND.final ? " data-final" : ""}>
      <canvas class="g-canvas" aria-label="${quick ? "Quick Match" : "Practice match"}"></canvas>
      <div class="g-scorebug sb" data-g="bug" aria-live="polite"></div>
      <span class="m-clock" data-g="clock" hidden></span>
      <ol class="m-goals" data-g="goals" aria-label="Story objectives"${STORY ? "" : " hidden"}></ol>
      <div class="m-sim" data-g="sim" role="status" aria-live="polite" hidden></div>
      <div class="m-players" data-g="players" hidden><span data-g="striker"></span><span data-g="bowlerName"></span></div>
      <div class="m-freehit" data-g="freehit" hidden>Free hit</div>
      <div class="g-delivery" data-g="delivery" hidden></div>
      <div class="g-callout" data-g="callout" hidden><b></b><span></span></div>
      <div class="g-timing" data-g="timing" hidden aria-hidden="true">
        <div class="g-timing-bar"><i class="z-miss"></i><i class="z-early"></i><i class="z-good"></i><i class="z-perfect"></i><i class="z-good"></i><i class="z-late"></i><i class="z-miss"></i><em></em></div>
        <div class="g-timing-labels"><span>Early</span><span>Perfect</span><span>Late</span></div>
      </div>
      <div class="m-replay-tag" data-g="replayTag" hidden>Replay</div>
      <div class="m-run" data-g="run" role="status" aria-live="polite" hidden>
        <b class="m-run-n">0</b>
        <div class="m-run-bar" aria-hidden="true"><i class="m-run-end"></i><span class="m-run-fill"></span><span class="m-run-pips"></span><span class="m-run-dot"></span><i class="m-run-end"></i></div>
        <small class="m-run-hint"></small>
      </div>
      <aside class="m-bowl" data-g="bowl" hidden aria-label="Your delivery">
        <p class="m-bowl-who"><b data-g="bowlName"></b><span data-g="bowlStyle"></span></p>
        <div class="m-bowl-now"><b data-g="bowlType"></b><span data-g="bowlSpeed"></span></div>
        <ul class="m-bowl-list" data-g="bowlList" aria-label="Deliveries"></ul>
        <button type="button" class="m-bowl-flight" data-act="flight" data-g="bowlFlight" hidden></button>
        <div class="m-side" role="group" aria-label="Bowl over or round the wicket"><button type="button" data-act="sideOver">Over</button><button type="button" data-act="sideRound">Round</button></div>
        <div class="m-meter" data-g="meter" hidden><i class="m-meter-bad"></i><i class="m-meter-ok"></i><i class="m-meter-good"></i><i class="m-meter-ok"></i><i class="m-meter-bad"></i><em></em></div>
        <p class="m-bowl-tip" data-g="bowlTip"></p>
      </aside>
      <div class="g-hints" data-g="hints"></div>
      <button class="g-pause-btn" type="button" data-g="pauseBtn" aria-label="Pause"><span></span><span></span></button>
      <div class="g-touch" data-g="touch">
        <!-- the stick floats: a thumb down anywhere in this zone centres it there -->
        <div class="g-aimzone" data-g="aimzone" aria-hidden="true"></div>
        <div class="g-aimpad" data-g="aimpad" aria-hidden="true"><span class="g-aim-ring"></span><span class="g-aim-knob"></span></div>
        <!-- a console pad: the stick aims, the face buttons and shoulders act, the same layout as a gamepad -->
        <!-- batting: a ring of buttons around one thumb. The four shots fill the
             left half, footwork and running the right half, and the centre
             slides the batter across his crease. Nothing has to be held: a foot
             is tapped on (both feet on = the sweep family) before the shot. -->
        <div class="g-pad g-ring" data-g="batButtons">
          <span class="g-ring-track" aria-hidden="true"></span>
          <button type="button" class="g-rb g-fb-y" style="--a:-22.5deg" data-shot="loft" aria-label="Y: Loft"><b>Y</b><span>Loft</span></button>
          <button type="button" class="g-rb g-fb-a" style="--a:-67.5deg" data-shot="ground" aria-label="A: Ground shot"><b>A</b><span>Ground</span></button>
          <button type="button" class="g-rb g-fb-x" style="--a:-112.5deg" data-shot="defend" aria-label="X: Defend"><b>X</b><span>Defend</span></button>
          <button type="button" class="g-rb g-fb-b" style="--a:-157.5deg" data-adv="1" aria-label="B: Charge"><b>B</b><span>Charge</span></button>
          <button type="button" class="g-rb g-rb-foot" style="--a:22.5deg" data-mod="front" aria-pressed="false" aria-label="Front foot (tap on for the next shot)"><span>Front<br>foot</span></button>
          <button type="button" class="g-rb g-rb-foot g-rb-back" style="--a:67.5deg" data-mod="back" aria-pressed="false" aria-label="Back foot (tap on for the next shot)"><span>Back<br>foot</span></button>
          <button type="button" class="g-rb g-rb-leave" style="--a:112.5deg" data-leave="1" aria-label="Leave the ball"><span>Leave</span></button>
          <button type="button" class="g-rb g-rb-run" style="--a:22.5deg" data-run="back" aria-label="Cancel the run"><span>Cancel</span></button>
          <button type="button" class="g-rb g-rb-run" style="--a:157.5deg" data-run="run" aria-label="Run"><span>Run</span></button>
          <button type="button" class="g-rb g-rb-guard" data-guard="1" aria-label="Crease position: slide left or right, double tap to centre"><i></i><span>Crease</span></button>
        </div>
        <div class="g-pad" data-g="bowlButtons" hidden>
          <button type="button" class="g-sh g-sh-l" data-bowl="prev"><b>LB</b><span>Delivery −</span></button>
          <button type="button" class="g-sh g-sh-r" data-bowl="type"><b>RB</b><span>Delivery +</span></button>
          <div class="g-face">
            <button type="button" class="g-fb g-fb-x" data-bowl="side" aria-label="X: Over or round the wicket"><b>X</b><span>Side</span></button>
            <button type="button" class="g-fb g-fb-b" data-bowl="flight" aria-label="B: Flight"><b>B</b><span>Flight</span></button>
            <button type="button" class="g-fb g-fb-a" data-bowl="go" aria-label="A: Bowl"><b>A</b><span>Bowl</span></button>
          </div>
        </div>
        <button type="button" class="g-view" data-field="1" aria-label="Set the field"><span>Field</span></button>
      </div>
      <div class="m-cine" data-g="cine" hidden>
        <p class="g-kicker">${BRAND.name}${BRAND.stage ? ` · ${BRAND.stage}` : ""} · ${SPAN}</p>
        <div class="m-cine-vs">${crestHtml(teams[0], "is-big")}<h2>${title}</h2>${crestHtml(teams[1], "is-big")}</div>
        <button type="button" class="g-btn" data-act="skipIntro">Skip intro <kbd class="cs-key">Space</kbd></button>
      </div>
      <div class="m-toss" data-g="toss" hidden role="region" aria-label="The toss">
        <p class="g-kicker">The toss · ${title}</p>
        <p class="m-toss-status" data-g="tossStatus" role="status"></p>
        <p class="m-pitch" data-g="pitchNote"></p>
        <div class="g-actions" data-g="tossCall" hidden><button type="button" class="g-btn g-btn-primary" data-act="callHeads">Heads</button><button type="button" class="g-btn g-btn-primary" data-act="callTails">Tails</button></div>
        <div class="g-actions" data-g="tossDecide" hidden><button type="button" class="g-btn g-btn-primary" data-act="batFirst">Bat first</button><button type="button" class="g-btn g-btn-primary" data-act="bowlFirst">Bowl first</button></div>
        <div class="g-actions" data-g="tossGo" hidden><button type="button" class="g-btn g-btn-primary" data-act="tossStart">Start match</button></div>
      </div>
      <div class="g-panel g-intro" data-g="intro"${quick ? " hidden" : ""}>
        <p class="g-kicker">Practice Nets · Practice match</p>
        <h2>${teamCode} v ${cpuCode}</h2>
        <p class="g-sub">${level} · ${OVERS} overs a side · ${WICKETS} wickets</p>
        <ul class="g-howto" data-g="howto"></ul>
        <div class="g-actions">${quick ? "" : `<button type="button" class="g-btn g-btn-primary" data-act="batFirst">Bat first</button><button type="button" class="g-btn g-btn-primary" data-act="bowlFirst">Bowl first</button>`}<button type="button" class="g-btn" data-act="quit">Back to nets</button></div>
      </div>
      <div class="g-panel g-pause m-pause" data-g="pause" hidden role="dialog" aria-modal="true" aria-labelledby="mPauseTitle">
        <header class="m-pause-head">
          <div>
            <p class="m-pause-kicker">Paused</p>
            <h2 id="mPauseTitle">${title}</h2>
            <p class="m-pause-meta" data-g="pauseMeta"></p>
          </div>
          <div class="m-pause-score" data-g="pauseScore"></div>
        </header>
        <div class="m-pause-body" data-g="pauseCard"></div>
        <div class="m-pause-actions"><button type="button" class="g-btn g-btn-primary" data-act="resume">Resume</button><button type="button" class="g-btn" data-act="controls" data-g="controlsBtn">Controls</button>${options.noRestart ? "" : `<button type="button" class="g-btn" data-act="restart">Restart match</button>`}${STORY ? "" : `<button type="button" class="g-btn" data-act="autoMenu" data-g="autoBtn">Autoplay</button>`}<button type="button" class="g-btn" data-act="declare" data-g="declareBtn" hidden>Declare</button><button type="button" class="g-btn" data-act="prefsMenu" data-g="prefsBtn">Settings</button><button type="button" class="g-btn m-pause-quit" data-act="quit">${quitLabel}</button></div>
      </div>
      <div class="g-panel m-break" data-g="break" hidden role="dialog" aria-modal="true" aria-label="Innings break"></div>
      <div class="g-panel m-board" data-g="board" hidden role="dialog" aria-modal="true" aria-labelledby="mBoardTitle">
        <header class="m-pause-head">
          <div>
            <p class="m-pause-kicker" data-g="boardKicker"></p>
            <h2 id="mBoardTitle" data-g="boardTitle"></h2>
            <p class="m-pause-meta" data-g="boardMeta"></p>
          </div>
          <div class="m-pause-score" data-g="boardScore"></div>
        </header>
        <div class="m-board-body"><div class="m-board-card" data-g="boardCard"></div><aside class="m-board-pick" data-g="boardPick" hidden></aside></div>
        <div class="m-pause-actions" data-g="boardActions" hidden></div>
      </div>
      <div class="g-panel g-summary m-result" data-g="result" hidden role="dialog" aria-modal="true" aria-label="Match result"></div>
      <div class="g-panel m-drs" data-g="drs" hidden role="dialog" aria-modal="true" aria-label="Review the decision">
        <p class="g-kicker" data-g="drsKicker"></p>
        <h2 data-g="drsTitle"></h2>
        <p class="g-sub" data-g="drsSub"></p>
        <div class="m-drs-timer"><i data-g="drsBar"></i></div>
        <div class="g-actions"><button type="button" class="g-btn g-btn-primary" data-act="review">Review</button><button type="button" class="g-btn" data-act="accept">Accept</button></div>
      </div>
      <div class="m-tv" data-g="tv" hidden role="status" aria-live="polite">
        <div class="m-tv-head"><span class="m-tv-tag">Replay</span><b data-g="tvTitle"></b><span data-g="tvTeam"></span></div>
        <div class="m-tv-body" data-g="tvBody"></div>
        <button type="button" class="g-btn m-tv-skip" data-act="skipReview">Skip <kbd class="cs-key">Space</kbd></button>
      </div>
      <div class="m-verdict" data-g="verdict" hidden><b data-g="verdictWord"></b><span data-g="verdictSub"></span><button type="button" class="g-btn m-tv-skip" data-act="skipReview">Skip <kbd class="cs-key">Space</kbd></button></div>
    </div>`);
  host.append(ui);
  const $ = (name) => ui.querySelector(`[data-g="${name}"]`);
  const canvas = ui.querySelector(".g-canvas");
  const fieldMap = createFieldMap(ui, { onDone: (spots, preset) => setUserField(spots, preset) });
  fieldMap.panel.dataset.g = "fieldEditor";

  /* ---------- Renderer and scene ---------- */
  const coarse = matchMedia("(pointer: coarse)").matches;
  const small = Math.min(innerWidth, innerHeight) < 600;
  /* Settings > Display > Graphics (game/graphics.js) */
  const quality = graphicsFor(readSettings());
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, powerPreference: "high-performance" });
  const frameWatch = watchFrames(renderer, quality);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const labels = quick ? { title: `${teams[0].short} v ${teams[1].short}`, board: [["WORLD CRICKET CHAMPS", 70, "#ffffff", 0.22], [`${teams[0].name.toUpperCase()} v ${teams[1].name.toUpperCase()}`, 96, "#f2c230", 0.52], [SPAN.toUpperCase(), 46, "#ffffff", 0.93]] } : {};
  /* the pitch for this match: given by the fixture, else the groundsman's choice */
  const pitchKind = PITCHES[options.pitch] ? options.pitch : (() => { const r = Math.random(); return r < 0.35 ? "hard" : r < 0.65 ? "dry" : r < 0.82 ? "dusty" : "dead"; })();
  const pitchInfo = setPitch(pitchKind);
  labels.pitch = pitchKind;
  /* the weather: cloud and humidity help the ball swing (ball.js) and grey the sky (world.js) */
  const weather = setWeather(options.weather);
  if (options.weather) labels.weather = options.weather;
  /* the ground: a CWC27 fixture plays at its own venue (game/grounds.js) */
  if (options.venue) labels.venue = options.venue;
  if (options.boards) labels.boards = options.boards;
  labels.teamColors = teams.map((t) => (t.kit && t.kit.shirt) || "#1f5fbf");
  labels.teamNames = teams.map((t) => t.short || t.name);
  const { scene, strikerStumps, bowlerStumps, update: updateWorld, cheer: worldCheer, setTimeOfDay, setScreens, dugouts, setBattingDugout, crowd: fans } = buildWorld(renderer, quality, labels);
  /* The crowd gets up for a boundary, a wicket or a milestone. who: "bat" or "bowl",
     the side the moment is good for, or a team index; that side's supporters get up
     with the neutrals, and the other side's fans stay in their seats. */
  let lastCheerAt = -99;
  function crowdCheer(amount, who = null) {
    const inn = match && match.current;
    const team = who === "bat" ? (inn ? inn.bat : null) : who === "bowl" ? (inn ? inn.bowl : null) : who;
    lastCheerAt = clock.game;
    worldCheer(amount, team);
  }
  /* a training ground (grounds.js quiet) has no crowd, so no crowd sound */
  if (options.venue && GROUNDS[options.venue] && GROUNDS[options.venue].quiet) {
    for (const k of ["startAmbience", "chants", "crowd", "cheer", "wave", "swell", "boundary"]) audio[k] = () => {};
  }
  /* the crowd's sound: chants in quiet spells, and the Mexican wave's roar going round */
  /* a Test crowd applauds (and does not chant); the white-ball crowd roars */
  audio.polite(!!TEST);
  audio.chants(!TEST);
  if (fans) fans.onWave = (seconds) => audio.wave(seconds);
  if (setTimeOfDay && START_HOUR != null) setTimeOfDay(START_HOUR);
  $("pitchNote").textContent = `Pitch: ${pitchInfo.label} · ${pitchInfo.note}${weather.swing > 1 ? ` · ${weather.label}: the ball will swing` : ""}`;
  /* the white ball for one-day and T20 cricket, the red one for Tests */
  const ball = buildBall(scene, { white: !TEST });
  /* the last few seconds, for replays and the third umpire (game/replay.js) */
  const tape = createReplay({ seconds: 14, fps: 30 });
  /* unsuccessful reviews allowed per innings: 2 in an ODI, 1 in a T20 */
  const reviews = createReviews(TEST ? 3 : FORMAT === "ODI" ? 2 : REVIEWS_PER_INNINGS);
  const stumpsAt = { A: strikerStumps, B: bowlerStumps };

  /* bowling target: a ring on the pitch */
  const target = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0.9, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), ringMat);
  dot.rotation.x = -Math.PI / 2;
  /* a faint line across the pitch at the same length helps judge it */
  const lengthLine = new THREE.Mesh(new THREE.PlaneGeometry(3.05, 0.05), new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0.45, depthWrite: false }));
  lengthLine.rotation.x = -Math.PI / 2;
  target.add(ring, dot, lengthLine);
  target.position.y = 0.02;
  target.visible = false;
  scene.add(target);
  /* Easy: a pitch cursor where the CPU's ball will land, shown during the run-up */
  const pitchCursor = new THREE.Group();
  const cursorRingMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false });
  const cursorDotMat = new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0, depthWrite: false });
  const cursorRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 40), cursorRingMat);
  const cursorDot = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), cursorDotMat);
  for (const m of [cursorRing, cursorDot]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 3; pitchCursor.add(m); }
  pitchCursor.visible = false;
  scene.add(pitchCursor);
  function updatePitchCursor(now) {
    const c = ballCtx;
    const b = c && c.delivery && c.delivery.bounce;
    const show = DIFFICULTY === "Easy" && userBatting() && b && (phase === "runup" || phase === "live") && now - c.releaseAt < b.t + 0.15;
    pitchCursor.visible = !!show;
    if (!show) return;
    /* fades in over the first part of the run-up, a gentle pulse until it pitches */
    const fade = THREE.MathUtils.smoothstep(now - c.runStart, 0.2, 0.9);
    pitchCursor.position.set(b.x, 0.015, b.z);
    cursorRing.scale.setScalar(1 + 0.12 * Math.sin(now * 7));
    cursorRingMat.opacity = 0.9 * fade;
    cursorDotMat.opacity = 0.95 * fade;
  }

  /* ---------- Players ---------- */
  const rigLod = coarse || small ? 1 : 0;
  const farLod = coarse || small ? 2 : 1;
  let batters = [], bowlerW = null, umpire = null, legUmpire = null;
  const fielders = [];                  /* entities: { id, name, role, player, base, pos, yaw, ... } */
  let poseProbe = null;
  /* ---------- the batting side's dugout ----------
     Real players on the front and back benches of the batting team's dugout
     (world.js hides its stand-ins there). seat: [row, index]; the next batter
     sits at the end nearer the players' gate. */
  const DUGOUT_CAST = [
    { role: "fielder", seat: ["front", 1], skin: 2 }, { role: "fielder", seat: ["front", 2], skin: 5 },
    { role: "fielder", seat: ["front", 3], skin: 1 }, { role: "fielder", seat: ["front", 4], skin: 4 },
    { role: "fielder", seat: ["front", 5], skin: 0 }, { role: "batter", seat: ["front", null], skin: 3, next: true },
    { role: "fielder", seat: ["back", 2], skin: 3, far: true }, { role: "fielder", seat: ["back", 3], skin: 5, far: true },
    { role: "fielder", seat: ["back", 5], skin: 2, far: true }, { role: "fielder", seat: ["back", 6], skin: 0, far: true }
  ];
  const dugoutCast = [];
  let castSide = null;
  /* the fielding side's reserves in their own dugout (world.js hides the stand-in figures in both
     dugouts once they are seated). Seats as world.js numbers them, not mirrored: the end seats
     (0 and 7) hold towels and a helmet (world.js dugoutProps) */
  const RESERVE_CAST = [{ seat: ["front", 2], skin: 4 }, { seat: ["front", 3], skin: 0 }, { seat: ["front", 5], skin: 2 },
    { seat: ["back", 3], skin: 1 }, { seat: ["back", 4], skin: 5 }];
  const reserveCast = [];
  const dugoutFrame = (i) => {
    const g = dugouts[i].group;
    g.updateMatrixWorld(true);
    const q = g.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q), side = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    return { g, q, fwd, side, at: (x, y, z) => g.localToWorld(new THREE.Vector3(x, y, z)), gate: i === 0 ? -1 : 1 };
  };
  function seatCast(i, clip = "sit_idle") {
    const D = dugoutFrame(i);
    for (const c of dugoutCast) {
      const [row, k] = c.seat;
      const seats = dugouts[i][row === "front" ? "seatsFront" : "seatsBack"];
      /* mirror the seats so the next batter is always at the gate end */
      const s = seats[k == null ? (D.gate > 0 ? 6 : 1) : D.gate > 0 ? k : 7 - k];
      c.home = D.at(s.x, s.y, s.z);
      c.player.root.position.copy(c.home);
      c.player.root.quaternion.copy(D.q);
      c.walking = null;
      castClip(c, clip, 0.05 + Math.random() * 0.9);
    }
  }
  function seatReserves(i) {
    const D = dugoutFrame(i);
    for (const c of reserveCast) {
      const [row, k] = c.seat;
      const s = dugouts[i][row === "front" ? "seatsFront" : "seatsBack"][k];
      c.player.root.position.copy(D.at(s.x, s.y, s.z));
      c.player.root.quaternion.copy(D.q);
      c.clip = null;
      castClip(c, "sit_idle", 0.05 + Math.random() * 0.9);
    }
  }
  function castClip(c, name, offset = 0) {
    if (c.clip === name) return;
    c.clip = name;
    const a = c.player.play(name, { fade: offset ? 0 : 0.3 });
    if (offset) a.time = offset * a.getClip().duration;
  }
  /* the cast moves to the batting side's dugout, in its kit */
  function placeDugoutCast() {
    if (!dugoutCast.length || !match) return;
    const side = match.current.bat;
    dugoutCast.forEach((c, i) => {
      c.player.setKit(rigKit(teams[side].kit, SKINS[c.skin]));
      if (c.player.setLook) c.player.setLook(lookFor(`${teams[side].short}~${i}`, teams[side].short));
    });
    const other = 1 - side;
    reserveCast.forEach((c, i) => {
      c.player.setKit(rigKit(teams[other].kit, SKINS[c.skin]));
      if (c.player.setLook) c.player.setLook(lookFor(`${teams[other].short}~r${i}`, teams[other].short));
    });
    setBattingDugout(side, reserveCast.length > 0);
    castSide = side;
    seatCast(side);
    if (reserveCast.length) seatReserves(other);
  }
  function updateDugout(dt) {
    for (const c of dugoutCast) {
      if (c.walking) {
        const w = c.walking;
        const left = w.until - w.done;
        if (left > 0) {
          const step = Math.min(left, (w.speed || 1.15) * dt);
          w.done += step;
          c.player.root.position.addScaledVector(w.dir, step);
          /* down off the dugout floor once past its front edge */
          c.player.root.position.y = w.done > w.floorEnd ? 0 : w.y0;
        } else castClip(c, "bat_idle");
      }
      c.player.update(dt);
    }
    for (const c of reserveCast) c.player.update(dt);
  }
  const handCache = new Map();
  /* Where the catching hand is, relative to the player's feet (yaw 0), at time t of a clip. */
  function handOffset(name, t) {
    const key = name + "@" + Math.round(t * 60);
    if (handCache.has(key)) return handCache.get(key);
    const p = poseProbe;
    const action = p.play(name, { fade: 0, loop: false });
    action.time = t;
    p.mixer.update(0);
    p.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    p.bones.prop_R.getWorldPosition(v);
    handCache.set(key, v);
    return v;
  }
  /* Plan a catch the other way round: the ball keeps to its flight and the
     fielder stands where the clip puts his hands on it. Picks the frame near
     the clip's catch moment whose hand height best matches the ball, and the
     yaw that faces the incoming ball. */
  function catchPose(F, flight, name, nominal, from) {
    const a = sampleAt(flight, Math.max(0, F.t - 0.06)), b = sampleAt(flight, F.t);
    let yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    if (Math.hypot(b.x - a.x, b.z - a.z) < 0.05) yaw = Math.atan2(-from.x, -from.z);
    if (!poseProbe) return { yaw, frame: nominal, root: new THREE.Vector3(F.at.x, 0, F.at.z) };
    poseProbe.play(name, { fade: 0, loop: false });
    const dur = poseProbe.action.getClip().duration;
    let frame = nominal, best = Infinity;
    for (let t = Math.max(0.12, nominal - 0.25); t <= Math.min(dur, nominal + 0.15); t += 1 / 30) {
      const h = handOffset(name, t);
      const cost = Math.abs(h.y - F.at.y) + Math.abs(t - nominal) * 0.6;
      if (cost < best) { best = cost; frame = t; }
    }
    const local = handOffset(name, frame).clone();
    const up = new THREE.Vector3(0, 1, 0);
    const h = local.clone().applyAxisAngle(up, yaw);
    /* the dive goes to his left; mirrored (root scale x -1) it goes to his
       right. He takes whichever puts him nearer where he starts, so a ball
       on his right is no longer chased round to his left */
    let mirror = false, hh = h;
    if ((name === "dive_left" || name === "keeper_dive") && from) {
      const hm = new THREE.Vector3(-local.x, local.y, local.z).applyAxisAngle(up, yaw);
      const dl = Math.hypot(F.at.x - h.x - from.x, F.at.z - h.z - from.z), dm = Math.hypot(F.at.x - hm.x - from.x, F.at.z - hm.z - from.z);
      if (dm < dl) { mirror = true; hh = hm; }
    }
    /* a ball above the hands: he jumps for it (up to 0.4 m); what is left over
       the ball itself makes up in its last moments (see updateBall) */
    const lift = Math.max(0, Math.min(0.4, F.at.y - hh.y));
    return { yaw, frame, lift, mirror, rest: hh.y + lift - F.at.y, root: new THREE.Vector3(F.at.x - hh.x, 0, F.at.z - hh.z) };
  }
  let rigRef = null;
  const hasClip = (name) => !!(rigRef && rigRef.clips[name]);
  const loading = (async () => {
    const rig = await loadRig(["batting", "bowling", "fielding", "umpire"]);
    rigRef = rig;
    const kitOf = (team, i) => rigKit(team.kit, SKINS[i % SKINS.length]);
    [batters, bowlerW] = await Promise.all([
      Promise.all([0, 1].map((i) => createSquadBatter({ kit: teams[0].kit, skin: SKINS[i], lod: rigLod, home: BATTER_SPOT }))),
      createSquadBowler({ kit: teams[1].kit, skin: SKINS[3], lod: rigLod, runTimes: RUN_TIMES })
    ]);
    const field = fieldPositions(false);
    const made = await Promise.all(field.map((f, i) => f.role === "bowler" ? bowlerW.player
      : rig.createPlayer(f.role === "keeper" ? "keeper" : "fielder", { kit: kitOf(teams[1], i + 2), lod: f.role === "keeper" ? rigLod : farLod })));
    for (let i = 0; i < field.length; i++) {
      const f = field[i];
      const player = made[i];
      const e = { id: f.id, name: f.name, spot: f.name, role: f.role, player, base: { x: f.x, z: f.z }, pos: new THREE.Vector3(f.x, 0, f.z), yaw: 0, clip: null, action: null, move: null, timed: null, face: null };
      fielders.push(e);
      if (f.role !== "bowler") scene.add(player.root);
    }
    /* an unseen fielder to measure where the hands are in a clip (see catchPose) */
    poseProbe = await rig.createPlayer("fielder", { lod: 2 });
    /* the batting side in its dugout: five team-mates and the next batter, padded up */
    const castMade = await Promise.all(DUGOUT_CAST.map((c) => rig.createPlayer(c.role, { kit: kitOf(teams[0], c.skin), lod: c.far ? farLod : rigLod })));
    castMade.forEach((player, i) => { dugoutCast.push({ ...DUGOUT_CAST[i], player, clip: null }); scene.add(player.root); });
    /* and the fielding side's reserves in theirs, far detail: they are only ever seen across the ground */
    const reservesMade = await Promise.all(RESERVE_CAST.map((c) => rig.createPlayer("fielder", { kit: kitOf(teams[1], c.skin), lod: farLod })));
    reservesMade.forEach((player, i) => { reserveCast.push({ ...RESERVE_CAST[i], player, clip: null }); scene.add(player.root); });
    const umpireKit = { ...rigKit({ shirt: "#f4f2ea", trousers: "#2b2f36", helmet: "#f2efe6", trim: "#f4f2ea" }, SKINS[5]), hat: "#f2efe6", sleeve: "#f4f2ea" };
    umpire = await rig.createPlayer("umpire", { kit: umpireKit, lod: rigLod });
    umpire.root.rotation.y = Math.PI;
    /* the square-leg umpire: level with the striker's crease, out on the leg side, facing the pitch */
    legUmpire = await rig.createPlayer("umpire", { kit: { ...umpireKit, ...rigKit({ shirt: "#f4f2ea", trousers: "#2b2f36", helmet: "#f2efe6", trim: "#f4f2ea" }, SKINS[1]) }, lod: farLod });
    legUmpire.root.position.set(LEG_UMPIRE.x, 0, LEG_UMPIRE.z);
    legUmpire.root.rotation.y = -Math.PI / 2;
    legUmpire.play("umpire_idle", { fade: 0 });
    scene.add(legUmpire.root);
    umpire.play("umpire_idle", { fade: 0 });
    scene.add(umpire.root, bowlerW.root, ...batters.map((b) => b.root));
    placeField(false);
    batters[1].setManual(true);
    batters[1].player.play("bat_idle", { fade: 0 });
    batters[1].root.position.set(ENDS.B.ground.x, 0, ENDS.B.ground.z);
    batters[1].root.rotation.y = Math.PI;
    /* everything a replay needs to show again */
    for (const b of batters) tape.track(b.root, { bones: true });
    tape.track(bowlerW.root, { bones: true });
    for (const e of fielders) if (e.role !== "bowler") tape.track(e.player.root, { bones: true });
    tape.track(umpire.root, { bones: true });
    tape.track(legUmpire.root, { bones: true });
    placeEndOfficials();
    tape.track(ball.ball);
    for (const s of [strikerStumps, bowlerStumps]) [...s.stumps, ...s.bails].forEach((o) => tape.track(o));
  })();
  const playersReady = Promise.race([loading, new Promise((r) => setTimeout(r, 15000))]);
  /* before the match nobody is out in the middle: the intro shows the ground
     staff, then the toss, then the teams walk out (game/prematch.js) */
  let castHidden = false;
  function setCastVisible(v) {
    castHidden = !v;
    for (const e of fielders) e.player.root.visible = v;
    if (bowlerW) bowlerW.player.root.visible = v;
    for (const b of batters) b.root.visible = v;
    for (const u of [umpire, legUmpire]) if (u) u.root.visible = v;
    for (const c of dugoutCast) c.player.root.visible = v;
    for (const c of reserveCast) c.player.root.visible = v;
  }
  loading.then(() => { if (castHidden) setCastVisible(false); }).catch(() => {});
  const pre = createPrematch({ scene, teams, skins: SKINS, lod: rigLod, farLod, dugoutFrame, reduceMotion: !!settings.reduceMotion });
  loading.catch((error) => console.error("Practice match players failed to load", error));

  function setTeamKits() {
    const batTeam = teams[match.current.bat], fieldTeam = teams[match.current.bowl];
    batters.forEach((b, i) => b.player.setKit(rigKit(batTeam.kit, SKINS[i])));
    fielders.forEach((e, i) => e.player.setKit(rigKit(fieldTeam.kit, SKINS[(i + 2) % SKINS.length])));
    /* each fielder slot keeps one look for the innings (hair, beard, cap or not) */
    fielders.forEach((e, i) => { if (e.role !== "bowler" && e.player.setLook) e.player.setLook(lookFor(`${fieldTeam.short}#${i}`, fieldTeam.short)); });
    for (const m of [...batters.map((b) => b.player), ...fielders.map((e) => e.player), bowlerW && bowlerW.player]) if (m) m._dressedAs = null;
    placeDugoutCast();
  }

  /* ---------- who each model is ---------- */
  /* a player's own skin tone (game/squads.js); a name the squads do not know
     (the practice sides) gets one from his name, the same every time */
  function skinOf(name, team) {
    const p = team && (team.squad || []).find((x) => x.name === name);
    if (p && p.skin) return p.skin;
    let h = 0;
    for (const ch of String(name)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    return SKINS[h % SKINS.length];
  }
  /* a model takes the face, hair and skin of the man it plays: before, the
     skin came from the model's slot (both batters, the bowler and every
     fielder slot always the same tone) so every batter looked alike */
  function dressAs(model, name, team) {
    const p = model && (model.player || model);
    if (!p || !name || !team || !p.setKit) return;
    const key = `${team.short}:${name}`;
    if (p._dressedAs === key) return;
    p._dressedAs = key;
    p.setKit(rigKit(team.kit, skinOf(name, team)));
    if (p.setLook) p.setLook(lookFor(name, team.short));
  }
  function dressMiddle() {
    const inn = match && match.current;
    if (!inn) return;
    const batT = teams[inn.bat], bowlT = teams[inn.bowl];
    const a = modelOf.get(inn.striker), b = modelOf.get(inn.nonStriker);
    if (a) dressAs(a, inn.batters[inn.striker].name, batT);
    if (b) dressAs(b, inn.batters[inn.nonStriker].name, batT);
    if (bowlerW && inn.bowler) dressAs(bowlerW, inn.bowler.name, bowlT);
  }

  /* ---------- Camera ---------- */
  const camera = new THREE.PerspectiveCamera(6.2, 16 / 9, 0.5, 1600);
  const BROADCAST = { pos: new THREE.Vector3(0.35, 9, 60), look: new THREE.Vector3(0.12, 0.43, 4) };
  const cam = { snap: false, mode: "broadcast", pos: new THREE.Vector3(0.6, 9.5, 47), look: new THREE.Vector3(0.1, 1.1, 12), fov: 28 };
  /* the bowler cam: wide behind the mark between balls, then in over the
     umpire's head by the release (see updateCamera) */
  /* the TV camera: up in the stand behind the bowler's end on a long lens. From
     that far back the far stands are not much further off than the batter, so they
     stand big behind him (telephoto compression), and the bowler runs away from the
     camera into the picture instead of appearing at its edge. It dollies in with
     the run-up and settles a little closer by the release. */
  const BOWLER_CAM = { start: new THREE.Vector3(0.6, 15.5, 82), end: new THREE.Vector3(0.3, 10.8, 61) };
  /* what the frame is built round: the far stands behind the striker */
  const FAR_STAND = new THREE.Vector3(0, 9, -92);
  /* aim and lens to hold these points, with a margin: angles about the camera,
     vertically and across, for the current aspect (so it works in portrait too) */
  const _fd = new THREE.Vector3(), _fq = new THREE.Quaternion(), _fm = new THREE.Matrix4();
  function frameOn(pos, pts, margin = 1.15, minFov = 11, maxFov = 42) {
    let c = new THREE.Vector3();
    pts.forEach((q) => c.add(q)); c.multiplyScalar(1 / pts.length);
    for (let pass = 0; pass < 2; pass++) {
      _fm.lookAt(pos, c, THREE.Object3D.DEFAULT_UP); _fq.setFromRotationMatrix(_fm).invert();
      let lo = Infinity, hi = -Infinity, wx = 0;
      pts.forEach((q) => {
        _fd.copy(q).sub(pos).applyQuaternion(_fq);
        const depth = Math.max(0.1, -_fd.z);
        const ay = Math.atan2(_fd.y, depth), ax = Math.abs(Math.atan2(_fd.x, depth));
        lo = Math.min(lo, ay); hi = Math.max(hi, ay); wx = Math.max(wx, ax);
      });
      const mid = (lo + hi) / 2, dist = c.distanceTo(pos);
      /* tilt the aim to the middle of the vertical spread */
      _fd.set(0, Math.tan(mid) * dist, -dist).applyQuaternion(_fq.invert());
      c = pos.clone().add(_fd);
      if (pass === 1) {
        const aspect = camera.aspect || 16 / 9;
        const vSpan = (hi - lo) * margin;
        const hSpan = 2 * Math.atan(Math.tan(wx * margin) / aspect);
        const fov = THREE.MathUtils.radToDeg(Math.max(vSpan, hSpan));
        return { look: c, fov: THREE.MathUtils.clamp(fov, minFov, maxFov) };
      }
    }
  }
  function baseFov() {
    const aspect = camera.aspect || 16 / 9;
    return Math.min(40, Math.max(18, 22 * Math.pow(1.78 / aspect, 0.75)));
  }
  /* 0 at the start of the run-up, 1 at the release (and after) */
  function runupProgress(now) {
    if (!ballCtx || phase === "setup") return 0;
    const run = ballCtx.bowl ? ballCtx.bowl.runTime : RUN_TIMES.fast;
    return THREE.MathUtils.smoothstep(now - (ballCtx.releaseAt - run), 0, run);
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (cam.mode === "broadcast") cam.fov = baseFov();
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();

  /* ---------- Input ---------- */
  const clock = { game: 0, frameReal: performance.now() };
  /* a press counts from its event's own time, less the player's calibration (game/press-time.js) */
  const pressTimeNow = makePressClock(clock, () => timingOffset(readSettings()));
  const userBatting = () => match && match.current && match.current.bat === USER;
  function panelOpen() { return ["intro", "toss", "pause", "break", "result", "fieldEditor", "board", "drs", "tv", "verdict", "sim"].map($).find((p) => p && !p.hidden) || null; }
  const batRing = ui.querySelector(".g-ring");
  const input = createInput({
    host, ui, $, coarse, isBatting: userBatting, panelOpen,
    actions: {
      pause: () => pause(), resume: () => resume(), pressTime: pressTimeNow,
      shot: (shot, t) => (phase === "field" ? null : playShot(shot, t)), run: () => callRun(), back: () => sendBack(), advance: () => advanceDown(), leave: (t) => leaveBall(t),
      bowl: () => bowlPress(), variation: (step) => cycleVariation(step),
      field: () => openField(), side: () => switchSide(), flight: () => cycleFlight(),
      /* the arrow keys: the bowler runs in on that side of the stumps as you
         look down the pitch (over for a right-armer is the left) */
      sideKey: (dir) => { const over = dir * armOf() < 0; if (over === !!bowlPlan.round) switchSide(); },
      scene: () => sceneOn(), skipScene: () => skipScene()
    },
    onDevice: () => refreshHints()
  });
  const currentAim = () => input.currentAim();
  const pollPad = () => input.pollPad();
  let bowlPlanReady = false;
  const hintKind = () => (bowlPlanReady ? bowlPlan.kind : "pace");
  function refreshHints() { renderHints($, match && match.current ? (userBatting() ? "bat" : "bowl") : "bat", input.device, hintKind()); }
  $("pauseBtn").addEventListener("click", () => pause());
  ui.addEventListener("click", (event) => {
    const act = event.target.closest("[data-act]");
    if (!act) return;
    audio.unlock();
    if (act.dataset.act === "pickBowler") { chooseBowler(act.dataset.name); return; }
    if (act.dataset.act === "pickBatter") { pickBatter(+act.dataset.i); return; }
    if (act.dataset.act === "openersKeep") { setOpeners(); return; }
    if (act.dataset.act === "openersBack") { boardStep = null; renderOpeners(); return; }
    if (act.dataset.act === "boardGo") { closeBoard(); return; }
    if (act.dataset.act === "sumView") { flipSummary(act.dataset.view, act.dataset.inn); return; }
    if (act.dataset.act === "controls") { if (pauseView !== "card" && pauseView !== "controls") { showPauseView(null); return; } showControls(pauseView === "controls" ? null : controlsTab()); return; }
    if (act.dataset.act === "ctlTab") { showControls(act.dataset.tab); return; }
    if (act.dataset.act === "auto") { autoplay(act.dataset.until); return; }
    if (act.dataset.act === "pref") { setPref(act.dataset.key, !prefs[act.dataset.key]); renderPrefs(act.dataset.key); return; }
    if (act.dataset.act === "prefSpeed") { setPref("autoplaySpeed", act.dataset.value); renderPrefs(); return; }
    ({ simEnd: simulateRest, batFirst: () => (phase === "toss" ? chooseToss(true) : begin(USER)), bowlFirst: () => (phase === "toss" ? chooseToss(false) : begin(CPU)), resume, restart, quit, again: restart, next: startSecondInnings,
      skipIntro: () => commentary && commentary.skip(), skipReview: () => skipNow(),
      simSkip: () => { if (simRun) simRun.fast = true; },
      simStop: () => { if (simRun) { simRun.stop = true; const b = $("sim").querySelector('[data-act="simStop"]'); if (b) b.textContent = "Stopping after this over"; } },
      autoMenu: () => showPauseView("auto"), prefsMenu: () => showPauseView("prefs"), declare: () => requestDeclare(),
      followOnYes: () => followOnChoice(true), followOnNo: () => followOnChoice(false), nextDay: () => startNextDay(),
      sideOver: () => { if (bowlPlan.round) switchSide(); }, sideRound: () => { if (!bowlPlan.round) switchSide(); },
      flight: () => cycleFlight(), pickDelivery: () => pickDelivery(+act.dataset.i),
      review: () => answerReview(true), accept: () => answerReview(false), callHeads: () => runToss("Heads"), callTails: () => runToss("Tails"),
      tossStart: () => finishToss(tossFirst) })[act.dataset.act]?.();
  });

  refreshHints();
  $("hints").hidden = !prefs.hints;

  /* ---------- Match state ---------- */
  const rng = makeRng((Date.now() ^ 0x2545f491) >>> 0);
  let phase = "intro";       /* intro | setup | runup | live | field | dead | break | result */
  let paused = false;
  let destroyed = false;
  let ballCtx = null;
  let timeouts = [];
  const bowlPlan = { kind: "pace", variation: 0, x: -0.08, z: 4.6 };
  bowlPlanReady = true;
  const modelOf = new Map();     /* batter index -> squad batter wrapper */
  /* left or right: +1 right-handed, -1 left-handed (the practice sides are all right-handed) */
  const sideOf = (letter) => (letter === "L" ? -1 : 1);
  function handOf(index, inn = match && match.current) {
    const b = inn && inn.batters[index];
    return quick && b ? sideOf(batHand(b.name)) : 1;
  }
  function armOf(inn = match && match.current) {
    return quick && inn && inn.bowler ? sideOf(bowlArm(inn.bowler.name)) : 1;
  }
  const strikerHand = () => (match && match.current ? handOf(match.current.striker) : 1);
  function later(seconds, fn) { timeouts.push({ at: clock.game + seconds, fn }); }

  /* ---------- Quick Match: stadium intro and toss ---------- */
  let tossFirst = USER, cineStart = 0;
  let ballsBowled = 0;

  const pauseMs = (ms) => new Promise((r) => setTimeout(r, ms));
  /* a toss line: resolves when it has been said (at least minMs) */
  function sayAndWait(slug, minMs = 0) {
    let started = false;
    if (commentary && commentary.has(slug)) started = commentary.play(slug, { interruptible: false, priority: 95 });
    return Promise.all([started ? commentary.idle() : Promise.resolve(), pauseMs(minMs)]);
  }
  const tossPeriod = () => periodOf(START_HOUR ?? 14);
  function setShot(shot) { cam.shot = shot; cam.mode = "shot"; cam.snap = true; }

  /* the intro: the ground staff at work, no players out yet */
  function startIntro() {
    phase = "cinematic";
    setCastVisible(false);
    pre.startStaff(clock.game);
    setShot(pre.introShot(clock.game));
    cineStart = clock.game;
    $("cine").hidden = false;
    applyClock();
    audio.unlock();
    audio.startAmbience();
    const shown = Date.now();
    director.intro().then((played) => {
      if (destroyed) return;
      /* show the ground for a few seconds even if the clip could not play */
      const wait = played ? 0 : Math.max(0, 4000 - (Date.now() - shown));
      setTimeout(() => { if (!destroyed) showToss(); }, wait);
    });
  }
  /* the toss in the middle: the captains, the presenter and the guest with the coin */
  async function showToss() {
    if (phase !== "cinematic") return;
    if (STORY) {
      $("cine").hidden = true;
      pre.stopStaff();
      await playersReady;
      if (destroyed) return;
      begin(STORY.first ? CPU : USER);
      return;
    }
    phase = "toss";
    $("cine").hidden = true;
    pre.stopStaff();
    setCastVisible(false);
    $("toss").hidden = false;
    $("tossCall").hidden = true;
    if (QUICK_TOSS) { quickToss(); return; }
    $("tossStatus").textContent = `${teams[0].captain} and ${teams[1].captain} walk out for the toss.`;
    await playersReady;
    await pre.startToss();
    if (destroyed || phase !== "toss") return;
    setCastVisible(false);
    setShot(pre.tossShot("wide", clock.game));
    await sayAndWait(`toss-${tossPeriod()}`, 3000);
    if (destroyed || phase !== "toss") return;
    $("tossStatus").textContent = `${teams[USER].captain} calls for ${teams[USER].name}. Heads or tails?`;
    $("tossCall").hidden = false;
    $("tossCall").querySelectorAll("button").forEach((b) => { b.disabled = false; });
    $("tossCall").querySelector("button").focus();
  }
  /* Quick start: the coin is tossed off camera, no walk-out and no commentary */
  async function quickToss() {
    $("tossStatus").textContent = "Tossing the coin…";
    setShot(pre.introShot(clock.game));
    await playersReady;
    if (destroyed || phase !== "toss") return;
    if (rng() < 0.5) {
      $("tossStatus").textContent = `${teams[USER].name} won the toss. Bat or bowl?`;
      $("tossDecide").hidden = false;
      $("tossDecide").querySelector("button").focus();
    } else {
      const bat = rng() < 0.55;
      tossFirst = bat ? CPU : USER;
      $("tossStatus").textContent = `${teams[CPU].name} won the toss and chose to ${bat ? "bat" : "bowl"} first.`;
      await pauseMs(1800);
      finishToss(tossFirst);
    }
  }
  let tossing = false;
  async function runToss(call) {
    if (tossing || phase !== "toss") return;
    tossing = true;
    const result = rng() < 0.5 ? "Heads" : "Tails";
    $("tossCall").hidden = true;
    $("tossStatus").textContent = `${teams[USER].captain} calls ${call.toLowerCase()}.`;
    setShot(pre.tossShot("flip", clock.game));
    const said = sayAndWait(`toss-call-${call.toLowerCase()}`);
    await pauseMs(settings.reduceMotion ? 300 : 1100);
    await pre.flip(result);
    if (destroyed) return;
    setShot(pre.tossShot("coin", clock.game));
    $("tossStatus").textContent = `It's ${result.toLowerCase()}.`;
    await Promise.all([said, pauseMs(1900)]);
    if (destroyed) return;
    if (result === call) {
      setShot(pre.tossShot("talk", clock.game, { winner: USER }));
      $("tossStatus").textContent = `${teams[USER].name} won the toss. Bat or bowl?`;
      $("tossDecide").hidden = false;
      $("tossDecide").querySelector("button").focus();
    } else {
      const bat = rng() < 0.55;
      tossFirst = bat ? CPU : USER;
      setShot(pre.tossShot("talk", clock.game, { winner: CPU }));
      $("tossStatus").textContent = `${teams[CPU].name} won the toss and chose to ${bat ? "bat" : "bowl"} first.`;
      await sayAndWait(`toss-lost-${bat ? "bat" : "bowl"}`, 2600);
      finishToss(tossFirst);
    }
  }
  async function chooseToss(bat) {
    if ($("tossDecide").hidden) return;
    $("tossDecide").hidden = true;
    tossFirst = bat ? USER : CPU;
    $("tossStatus").textContent = `${teams[USER].name} won the toss and chose to ${bat ? "bat" : "bowl"} first.`;
    if (QUICK_TOSS) await pauseMs(900);
    else await sayAndWait(`toss-won-${bat ? "bat" : "bowl"}`, 2600);
    finishToss(tossFirst);
  }
  function finishToss(first) {
    if (destroyed || phase !== "toss") return;
    $("toss").hidden = true;
    pre.endToss();
    begin(first);
  }

  /* the teams come out: the umpires through the gate, the fielding side from its
     dugout behind its captain, then the openers; the crowd gets up for them */
  let walkInfo = null;
  async function walkOut() {
    phase = "walkout";
    await playersReady;
    if (destroyed) return;
    const inn = match.current;
    const batT = teams[inn.bat], bowlT = teams[inn.bowl];
    const FD = dugoutFrame(inn.bowl), BD = dugoutFrame(inn.bat);
    const exitOf = (D) => D.at(2.05 * D.gate, 0.12, -0.2);
    const fieldExit = exitOf(FD), batExit = exitOf(BD);
    const walkers = [], bands = [];
    /* the umpires first, from the players' gate between the dugouts */
    const gate = V3(-74, 0, 0), toMiddle = V3(0, 0, 10).sub(gate).normalize();
    [umpire, legUmpire].forEach((u, i) => { if (u) walkers.push({ player: u, root: u.root, start: gate.clone(), dir: toMiddle, lat: i ? 1.2 : -1.2, delay: i * 0.4, speed: 1.3, clip: "walk" }); });
    /* the fielding side, captain in front */
    const order = [...fielders];
    const capIdx = Math.max(0, bowlT.captain === bowlT.keeper ? 0 : order.findIndex((e) => e.role === "fielder"));
    order.unshift(order.splice(capIdx, 1)[0]);
    order.forEach((e, i) => {
      e.player.setLod(rigLod);
      if (i === 0) bands.push(wearArmband(e.player, (bowlT.kit && bowlT.kit.trim) || "#f2c230"));
      walkers.push({ player: e.player, root: e.player.root, start: fieldExit.clone(), dir: FD.fwd.clone().setY(0).normalize(),
        lat: i === 0 ? 0 : (i % 2 ? 1 : -1) * (0.5 + (i >> 1) * 0.5), delay: 1.0 + i * 0.55, speed: 1.35, clip: "walk", floorY: fieldExit.y, floorEnd: 0.5 });
    });
    /* the openers */
    const openers = [inn.striker, inn.nonStriker].map((k) => ({ model: modelOf.get(k), name: inn.batters[k].name }));
    openers.forEach(({ model, name }, i) => {
      model.setManual(true);
      if (name === batT.captain) bands.push(wearArmband(model.player, (batT.kit && batT.kit.trim) || "#f2c230"));
      walkers.push({ player: model.player, root: model.root, start: batExit.clone(), dir: BD.fwd.clone().setY(0).normalize(),
        lat: i ? 0.55 : -0.55, delay: 6.7 + i * 0.5, speed: 1.25, clip: "walk_in", floorY: batExit.y, floorEnd: 0.5 });
    });
    walkInfo = { field: { frame: FD, exit: fieldExit }, bat: { frame: BD, exit: batExit } };
    setCastVisible(true);
    pre.startWalkout(clock.game, walkers);
    audio.swell(1.8, 2);
    audio.crowd("milestone");
    const walking = cutscenes.play([
      { kicker: `${bowlT.name} take the field`, title: bowlT.captain, sub: "Captain, leading the side out", shot: { kind: "walkout_field" }, ms: 6500 },
      { kicker: `${batT.name} · the openers`, title: openers.map((o) => o.name).join(" & "), sub: "Out to bat", shot: { kind: "walkout_bat" }, ms: 5600 },
      { kicker: `${batT.name} v ${bowlT.name}`, title: "Play is about to begin", sub: SPAN, shot: { kind: "walkout_wide" }, ms: 4200 }
    ]);
    /* Settings: skip walk-outs ends the scene through the usual Skip */
    if (prefs.skipWalkouts && cutscenes.open) skipScene();
    await walking;
    if (destroyed) return;
    /* everyone to their places: the match takes them over from here */
    pre.endWalkout();
    walkInfo = null;
    bands.forEach((b) => b && b.removeFromParent());
    for (const e of fielders) { e.clip = null; e.player.setLod(e.role === "keeper" || e.role === "bowler" ? rigLod : farLod); }
    if (bowlerW) bowlerW.player.play("field_idle", { fade: 0 }).timeScale = 0;
    if (umpire) { umpire.root.rotation.y = Math.PI; umpire.play("umpire_idle", { fade: 0 }); }
    if (legUmpire) { legUmpire.root.position.set(LEG_UMPIRE.x, 0, LEG_UMPIRE.z); legUmpire.root.rotation.y = -Math.PI / 2; legUmpire.play("umpire_idle", { fade: 0 }); }
    setCastVisible(true);
    placeDugoutCast();
    /* the game starts with the crowd still up, settling over the first balls */
    audio.swell(1.4, 2);
    setTimeout(() => { if (!destroyed) audio.swell(1, 14); }, 9000);
  }

  /* Live commentary: called at the moment something happens (bat on ball, the
     stumps going, a run being called, the throw hitting). A later line for the
     same ball cuts off an earlier one, so a "1" becomes "runout" if it goes wrong. */
  function sayNow(c, line, outIndex = c.strikerIdx) {
    if (!commentary || !line || ballCtx !== c || c.said === line) return;
    c.said = line;
    /* a wicket or a boundary: the commentators drop whatever they were chatting about */
    if (WICKET_LINES.includes(line) || line === "4" || line === "6" || line === "dropped") commentary.hush();
    /* the Kohli exception: if one of his lines is playing as he goes, it stops for the wicket call */
    if (WICKET_LINES.includes(line)) {
      const out = match.current.batters[outIndex];
      if (out && KOHLI.test(out.name)) {
        commentary.cut("kohli");
        /* Kohli's own send-off is the wicket call: it starts at once rather than after the generic wicket piece */
        if (commentary.has("kohli-out") && !c.kohliOut) {
          c.kohliOut = true;
          if (commentary.play("kohli-out", { priority: 95 }) && director) director.said("kohli-out", "Kohli out (wicket call)");
          return;
        }
      }
    }
    commentary.say(line);
  }
  function commentaryFor(event, c) {
    if (event.wicket) return { bowled: "bowled", lbw: "decision-out", caught: "catch", "run out": "runout" }[event.wicket.how];
    if (event.extra === "wide") return "wide";
    if (event.extra === "bye" || event.extra === "legbye") return "byes";
    if (event.extra === "noball" && !event.runs && !event.boundary) return "noball";
    if (event.boundary) return String(event.boundary);
    if (event.runs >= 1 && event.runs <= 3) return String(event.runs);
    if (event.runs > 3) return null;
    const kind = c.result && c.result.kind;
    return kind === "leave" || kind === "beaten" ? "miss-and-leave" : "0";
  }

  /* the save: what was bowled, in order, so the rules engine can be replayed */
  let saveLog = null;
  function writeSave() {
    if (!saveLog || !match || match.result) return;
    const inn = match.current;
    const opts = {};
    for (const k of SAVE_OPTIONS) if (options[k] != null) opts[k] = options[k];
    const summary = inn ? `${teams[inn.bat].short || teams[inn.bat].name} ${inn.runs}/${inn.wkts} (${match.oversText(inn)} ov)${inn.target != null ? ` · need ${Math.max(0, inn.target - inn.runs)}` : ""}` : "";
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ v: 1, savedAt: Date.now(), options: opts, first: saveLog.first, log: saveLog.log,
        title: `${teams[USER].name} v ${teams[CPU].name}`, summary }));
    } catch (_) { /* storage full or blocked: the match just can't be resumed */ }
  }
  /* a captain's call in the save: { bowler }, { declare }, { newBall }, { followOn } */
  function logStep(step) {
    if (!saveLog) return;
    saveLog.log.push(step);
    writeSave();
  }
  function logBall(event) {
    if (!saveLog) return;
    const w = event.wicket ? { how: event.wicket.how, index: event.wicket.index, fielder: event.wicket.fielder || null } : null;
    saveLog.log.push({ b: { runs: event.runs || 0, boundary: event.boundary || 0, extra: event.extra || null, wicket: w } });
    writeSave();
  }
  /* pick up a saved match: replay it, then straight to the next ball (no
     toss or walk-out) */
  async function resumeMatch(saved) {
    await playersReady;
    if (destroyed) return;
    match = createMatch({ overs: OVERS, wickets: WICKETS, teams, first: saved.first, format: FORMAT, superOver: FORMAT === "T20" || !!options.knockout, days: DAYS, oversPerDay: OVERS });
    for (const step of saved.log) {
      if (match.result) break;
      if (step.bowler) match.setBowler(step.bowler);
      else if (step.swap) match.swapBatters(step.swap[0], step.swap[1]);
      else if (step.b) match.ball(step.b);
      else if (step.declare) match.declare();
      else if (step.newBall) match.takeNewBall();
      else if (step.followOn != null) { match.setFollowOn(step.followOn); if (match.followOnOffer) match.followOnOffer.decided = true; }
    }
    if (match.result) { clearSavedMatch(); showResult(); return; }
    saveLog = { first: saved.first, log: saved.log.slice() };
    $("intro").hidden = true;
    $("toss").hidden = true;
    $("players").hidden = false;
    $("cine").hidden = true;
    ui.dataset.stage = "play";
    audio.unlock();
    audio.startAmbience();
    const inn = match.current;
    bowlPlan.kind = inn.bowler ? inn.bowler.kind : bowlPlan.kind;
    fieldPlan.spots = null; fieldPlan.preset = null; fieldPlan.last = null;
    modelOf.clear();
    modelOf.set(inn.striker, batters[0]);
    modelOf.set(inn.nonStriker, batters[1]);
    setTeamKits();
    bowlerW.player.setKit(rigKit(teams[inn.bowl].kit, SKINS[3]));
    bowlerW.player._dressedAs = null;
    applyHands();
    dressMiddle();
    refreshHints();
    updateScore();
    applyClock();
    showCallout("Welcome back", `${teams[inn.bat].name} ${inn.runs}/${inn.wkts} · ${match.oversText(inn)} overs`, "");
    later(2.4, hideCallout);
    if (TEST && match.innings.length === 3 && match.current.legal === 0 && match.followOnOffer && !match.followOnOffer.decided) { showBreak(); return; }
    toSetup();
  }
  function begin(first) {
    if (!options.resume) { saveLog = STORY ? null : { first, log: [] }; }
    /* ties go to a super over in T20s, and in ODI knockouts */
    match = createMatch({ overs: OVERS, wickets: WICKETS, teams, first, format: FORMAT, superOver: FORMAT === "T20" || !!options.knockout, days: DAYS, oversPerDay: OVERS });
    writeSave();
    $("intro").hidden = true;
    $("toss").hidden = true;
    $("players").hidden = false;
    $("cine").hidden = true;
    ui.dataset.stage = "play";
    audio.unlock();
    audio.startAmbience();
    startInnings(quick);
  }
  function startInnings(walk = false) {
    const inn = match.current;
    fieldPlan.spots = null; fieldPlan.preset = null; fieldPlan.last = null;
    modelOf.clear();
    modelOf.set(inn.striker, batters[0]);
    modelOf.set(inn.nonStriker, batters[1]);
    setTeamKits();
    bowlerW.player.setKit(rigKit(teams[inn.bowl].kit, SKINS[3]));
    bowlerW.player._dressedAs = null;
    const go = () => {
      queueIntro({ index: inn.striker, opener: true });
      queueIntro({ index: inn.nonStriker, opener: true });
      if (inn.bowl !== USER) queueIntro({ bowler: true });
      emit("batterIn", { batter: inn.batters[inn.striker], chasing: inn.target != null });
      emit("batterIn", { batter: inn.batters[inn.nonStriker], chasing: inn.target != null });
      /* the openers walk out as themselves, with the right hands */
      applyHands();
      dressMiddle();
      refreshHints();
      updateScore();
      applyClock();
      if (walk) walkOut().then(() => { if (!destroyed) toSetup(); });
      else toSetup();
    };
    applyHands();
    dressMiddle();
    updateScore();
    /* batting: you send out the openers */
    if (canPickBatters() && inn.bat === USER && inn.legal === 0) { openersThen = go; boardStep = null; renderOpeners(); return; }
    go();
  }
  /* the time of day follows the match: sun, then floodlights */
  function applyClock() {
    if (tclock) {
      const info = match ? match.testInfo() : { day: 1, dayBall: 0 };
      const h = tclock.timeAt(info.dayBall);
      if (setTimeOfDay) setTimeOfDay(h);
      if (commentary) commentary.night = false;
      $("clock").textContent = `Day ${info.day} · ${formatClock(h)}`;
      return h;
    }
    if (!mclock) return;
    const inn = match && match.current;
    const h = mclock.timeAt(match ? match.innings.length - 1 : 0, inn ? inn.legal : 0);
    if (setTimeOfDay) setTimeOfDay(h);
    if (commentary) commentary.night = h >= 19 || h < 5;
    $("clock").textContent = formatClock(h);
    return h;
  }
  /* the innings break camera: high in a stand, panning slowly over the ground */
  function standCam() {
    cam.mode = "stand"; cam.snap = true;
    cam.standAt = clock.game; cam.standA = 2.35 + rng() * 1.6;
  }
  function startSecondInnings() {
    $("break").hidden = true;
    $("break").className = "g-panel m-break";
    closeSummary();
    startInnings();
  }
  /* ---------- Test match: the captains' calls between overs ---------- */
  let declarePending = false;
  let lastSession = null;
  /* at the start of an over: a new ball when it is due, and the declaration
     (the CPU's when it bats, yours from the pause menu). true: the innings
     ended here and the break or the result is showing */
  function testOverStart() {
    const inn = match && match.current;
    if (!TEST || !inn || inn.overs[inn.overs.length - 1].length) return false;
    if ((declarePending && inn.bat === USER) || (inn.bat === CPU && shouldDeclare(match))) {
      declarePending = false;
      const who = teams[inn.bat].name, score = `${inn.runs}/${inn.wkts}`;
      match.declare();
      logStep({ declare: true });
      emit("inningsEnd", { finished: inn, declared: true });
      updateScore(inn);
      if (match.result) { emit("matchEnd", { result: match.result }); showResult(); return true; }
      showBreak(`${who} declare at ${score}`);
      return true;
    }
    declarePending = false;
    if (match.newBallDue()) {
      match.takeNewBall();
      logStep({ newBall: true });
      showCallout("New ball", `${teams[inn.bowl].name} take the new ball`, "");
      later(2.4, hideCallout);
    }
    return false;
  }
  function requestDeclare() {
    if (!TEST || !userBatting() || !match || match.result) return;
    declarePending = true;
    $("pause").hidden = true;
    resume();
    if (phase === "setup") { ballCtx = null; toSetup(); }
    else showCallout("Declaring", "At the end of this ball", "");
  }
  /* the follow-on: yours to call, or the CPU captain's */
  function followOnChoice(enforce) {
    const offer = match.followOnOffer;
    if (!offer || offer.decided) return;
    offer.decided = true;
    match.setFollowOn(enforce);
    logStep({ followOn: !!enforce });
    $("break").hidden = true;
    closeSummary();
    startInnings();
  }

  /* After a wicket the new batter is at the crease for the next ball. He used
     to walk out from the square-leg side first, but the next ball waited on it
     every time, so the walk is gone (WALK_IN off); the "here he comes" commentary
     still goes with his arrival. */
  const WALK_IN = false;
  let pendingWalkIn = null, walkIn = null;
  function startWalkIn() {
    const index = pendingWalkIn;
    pendingWalkIn = null;
    walkIn = null;
    const inn = match && match.current;
    const model = inn && index != null && modelOf.get(index);
    if (!model) return;
    if (!WALK_IN) { emit("batterWalkIn", { batter: inn.batters[index] }); return; }
    const atStriker = index === inn.striker;
    const H = strikerHand();
    const home = atStriker ? { x: BATTER_SPOT.x * H, z: BATTER_SPOT.z } : { x: ENDS.B.ground.x * sideSign(), z: ENDS.B.ground.z };
    /* in from the leg side, past the square-leg umpire, about 12 m out */
    const from = { x: home.x + 11 * (H || 1), z: home.z + (atStriker ? 5 : -5) };
    model.setManual(true);
    model.root.position.set(from.x, 0, from.z);
    model.player.play("walk_in", { fade: 0.2 });
    const t0 = clock.game, dist = Math.hypot(home.x - from.x, home.z - from.z);
    walkIn = { model, from, home, t0, t1: t0 + dist / 1.8, atStriker };
    emit("batterWalkIn", { batter: inn.batters[index] });
  }
  function updateWalkIn(now) {
    if (!walkIn) return;
    const w = walkIn, m = w.model, k = Math.min(1, (now - w.t0) / (w.t1 - w.t0));
    m.root.position.set(w.from.x + (w.home.x - w.from.x) * k, 0, w.from.z + (w.home.z - w.from.z) * k);
    m.root.rotation.y = Math.atan2(w.home.x - w.from.x, w.home.z - w.from.z);
    if (k >= 1) {
      walkIn = null;
      if (w.atStriker) m.setManual(false);
      else { m.root.rotation.y = Math.PI; m.player.play("bat_idle", { fade: 0.3 }); }
    }
  }
  function toSetup() {
    if (TEST && testOverStart()) return;
    if (TEST && !sessionMark && match && match.current) sessionMark = tally();
    if (STORY && match && !match.result) {
      storyBowler(match.current);
      if (!heroTurn()) { fastForward(); return; }
    }
    phase = "setup";
    const innNow = match.current;
    if (quick && innNow.bowl === USER && bowlPlan.over !== `${match.innings.length}:${innNow.overs.length}`) {
      /* each over is bowled by the next bowler in the list, pace or spin */
      bowlPlan.over = `${match.innings.length}:${innNow.overs.length}`;
      bowlPlan.kind = innNow.bowler.kind;
      bowlPlan.variation = 0;
      bowlPlan.flight = 0;
      if (bowlPlan.kind === "spin") bowlPlan.z = Math.min(bowlPlan.z, 4.2);
      if (innNow.legal % 6 === 0 && match.eligibleBowlers && !STORY) {
        /* Settings: the captain's choice instead of the list */
        if (prefs.autoBowler) { const name = simChooseBowler(match, rng) || innNow.bowler.name; later(0.2, () => { if (phase === "setup") chooseBowler(name); }); }
        else if (intros.length) later(0.2, () => { if (phase === "setup") playIntros(showBowlerPick); });
        else later(0.2, showBowlerPick);
      }
    }
    const bowlerPickDue = quick && innNow.bowl === USER && innNow.legal % 6 === 0 && innNow.overs[innNow.overs.length - 1].length === 0 && !prefs.autoBowler && !STORY;
    if (intros.length && !bowlerPickDue && !(innNow.bat === USER && pickNext != null)) later(0.2, () => { if (phase === "setup") playIntros(); });
    if (innNow.bat === USER && pickNext != null) { boardDue = false; later(0.2, () => { if (phase === "setup" && pickNext != null) showNextBatter(); }); }
    else if (innNow.bat === USER && boardDue) {
      boardDue = false;
      later(0.2, () => { if (phase === "setup") showBoard({ kicker: kickerFor(innNow), title: `End of over ${innNow.legal / 6}`, meta: thisOver(innNow), actions: `<button type="button" class="g-btn g-btn-primary" data-act="boardGo">Next over</button>`, auto: 7 }); });
    }
    if (quick && innNow.bat === USER && cpuSide.over !== `${match.innings.length}:${innNow.overs.length}`) {
      /* a CPU bowler now and then goes round the wicket for an over */
      cpuSide.over = `${match.innings.length}:${innNow.overs.length}`;
      const lefty = handOf(innNow.striker, innNow) < 0;
      const round = innNow.legal > 0 && rng() < (innNow.bowler.kind === "spin" ? 0.3 : lefty ? 0.45 : 0.15);
      if (round !== cpuSide.round) { cpuSide.round = round; if (innNow.legal) emit("bowlerSideChanged", { round, bowler: innNow.bowler }); }
    }
    hideCallout();
    cam.mode = "broadcast"; cam.snap = true;
    resetStumps();
    ball.marker.visible = false;
    placeField(bowlKind() === "spin");
    placeBatters();
    ballCtx = null;
    if (input.clearFeet) input.clearFeet();
    startWalkIn();
    if (walkIn && prefs.skipWalkouts) skipScene();
    /* a new ball: whoever a skipped cutscene left acting goes back to the
       match (the bowler kept his celebration, facing the camera, otherwise) */
    if (shotActor) { if (bowlerW && shotActor.player === bowlerW.player) bowlerW.resume(Math.PI); shotActor = null; }
    /* nothing from the last ball's review stays up */
    stopReplay(); hideTv();
    $("verdict").hidden = true; $("drs").hidden = true;
    setScreens(null);
    tape.clear();
    const inn = match.current;
    $("freehit").hidden = !inn.freeHit;
    if (userBatting()) {
      target.visible = false;
      $("bowl").hidden = true;
      const moving = () => !!walkIn || fielders.some((e) => e.move && clock.game < e.move.t1 - 0.15);
      const autoRunup = () => { if (phase !== "setup") return; if (fieldMap.open || paused || boardOpen() || cutscenes.open || intros.length || moving()) { later(0.5, autoRunup); return; } startRunup(); };
      later(1.0, autoRunup);
    } else {
      target.visible = true;
      $("meter").hidden = true;
      showBowlPanel();
    }
  }
  function bowlKind() {
    if (userBatting()) return quick ? match.current.bowler.kind : match.current.overs.length >= 2 ? "spin" : "pace";
    return bowlPlan.kind;
  }

  /* ---------- positions between balls ---------- */
  /* the field: the user's own setting when bowling, the CPU captain's otherwise,
     always cut back to the powerplay limit for this over */
  const fieldPlan = { preset: null, spots: null, last: null };
  function overIndex() { return match && match.current ? match.current.overs.length - 1 : 0; }
  function cpuPreset(spin) {
    if (TEST) {
      const inn = match && match.current;
      const age = inn ? (inn.legal - inn.ballFrom) / 6 : 0;
      if (spin) return "spin";
      return age < 15 || (inn && inn.batters[inn.striker] && inn.batters[inn.striker].balls < 10) ? "attacking" : "balanced";
    }
    const k = overIndex() / Math.max(1, OVERS);
    const pp = overIndex() < Math.max(1, Math.round(OVERS * (FORMAT === "ODI" ? 0.2 : 0.3)));
    const inn = match && match.current;
    const flying = inn && inn.legal >= 6 && inn.runs / (inn.legal / 6) > (FORMAT === "ODI" ? 7.5 : 10);
    if ((k >= 0.8 && OVERS >= 5) || (inn && inn.super)) return "death";
    if (spin) return pp ? "spin" : flying ? "defensive" : "spin";
    if (pp) return "attacking";
    return flying ? "defensive" : "balanced";
  }
  function currentField(spin) {
    const inn = match && match.current;
    const limit = circleLimit(FORMAT, inn && inn.super ? OVERS - 1 : overIndex(), OVERS);
    let preset, spots;
    if (inn && inn.bowl === USER && fieldPlan.spots) { preset = fieldPlan.preset; spots = fieldPlan.spots; }
    else if (inn && inn.bowl === USER) { preset = spin ? "spin" : "balanced"; spots = FIELD_PRESETS[preset].spots; }
    else if (!inn) { preset = "balanced"; spots = FIELD_PRESETS[preset].spots; }
    else {
      /* the captain thinks again only at a natural moment: a new over, a wicket,
         a new batter on strike for the first time, or a change of bowler type;
         otherwise the field stays where it is (no shuffling every ball) */
      const b = inn.batters[inn.striker];
      const key = `${match.innings.length}:${inn.overs.length}:${inn.wkts}:${spin}:${b ? b.name : ""}`;
      if (!cpuPlan.spots || cpuPlan.key !== key) {
        const sameBatterThisOver = cpuPlan.byBatter && cpuPlan.byBatter.over === `${match.innings.length}:${inn.overs.length}:${inn.wkts}:${spin}` && cpuPlan.byBatter.plans[b && b.name];
        if (sameBatterThisOver) Object.assign(cpuPlan, sameBatterThisOver);
        else {
          preset = cpuPreset(spin);
          cpuPlan.preset = preset;
          cpuPlan.spots = cpuField(preset, spin, inn);
        }
        cpuPlan.key = key;
        /* remember each batter's field for the over, so a single back and forth doesn't redraw it */
        const over = `${match.innings.length}:${inn.overs.length}:${inn.wkts}:${spin}`;
        if (!cpuPlan.byBatter || cpuPlan.byBatter.over !== over) cpuPlan.byBatter = { over, plans: {} };
        if (b) cpuPlan.byBatter.plans[b.name] = { preset: cpuPlan.preset, spots: cpuPlan.spots };
      }
      preset = cpuPlan.preset; spots = cpuPlan.spots;
    }
    return { preset, limit, spots: enforceCircle(spots, limit) };
  }
  /* ---------- the CPU captain ----------
     Starts from the preset for the phase of the game, then thinks like a
     captain about the man on strike: a new or tail-end batter gets catchers
     round the bat, a set batter loses them for boundary riders, and wherever
     he keeps scoring gets a fielder in the deep. Spots stay as a right-hander
     sees them (placeField mirrors for a left-hander). */
  const zones = new Map();          /* batter name -> [{ angle (batter space), runs }] */
  const cpuPlan = { key: null, preset: null, spots: null, byBatter: null };
  function noteZone(c, event) {
    const r = c.result, inn = match && match.current;
    if (!r || r.angle == null || !inn || r.kind === "leave") return;
    const b = inn.batters[c.strikerIdx];
    if (!b) return;
    const runs = (event.runs || 0) + (event.boundary || 0);
    const list = zones.get(b.name) || [];
    list.push({ angle: r.angle * handOf(c.strikerIdx, inn), runs });
    if (list.length > 40) list.shift();
    zones.set(b.name, list);
  }
  function cpuField(preset, spin, inn) {
    const spots = FIELD_PRESETS[preset].spots.map((x) => ({ ...x }));
    const b = inn.batters[inn.striker];
    if (!b) return spots;
    const info = (teams[inn.bat].squad || []).find((p) => p.name === b.name);
    const rating = info ? info.bat : 60;
    const death = preset === "death";
    const wktsLeft = WICKETS - inn.wkts;
    const need = inn.target != null ? inn.target - inn.runs : null;
    const ballsLeft = match.ballsIn(inn) - inn.legal;
    const defend = need != null && ballsLeft > 0 && need / ballsLeft > 1.6;          /* they need a lot: guard the rope */
    const squeeze = need != null && need <= 12 && ballsLeft > need;                  /* a few to win: save the single */
    const deep = (s) => Math.hypot(s.x, s.z - PITCH.length / 2) > 34;
    const catcherIds = new Set(["slip", "slip2", "gully", "shortleg", "shortfine"]);
    /* swap the least useful fielder for a new spot */
    const replace = (spot, prefer) => {
      if (spots.some((s) => Math.hypot(s.x - spot.x, s.z - spot.z) < 8)) return;
      let i = spots.findIndex(prefer);
      if (i < 0) i = spots.findIndex((s) => !catcherIds.has(s.id) && s.id !== "point" && s.id !== "cover");
      if (i >= 0) spots[i] = spot;
    };
    const newBatter = b.balls < 8 && !death && !defend;
    const tail = rating < 35 && !defend;
    if ((newBatter || tail) && !spots.some((s) => s.id === "slip")) {
      replace({ id: "slip", name: "Slip", x: spin ? -1.3 : -1.9, z: spin ? -1.6 : -6.6 }, (s) => deep(s));
    }
    if (tail && !spin && !spots.some((s) => s.id === "gully")) replace({ id: "gully", name: "Gully", x: -7.5, z: -3.5 }, (s) => deep(s));
    if (tail && spin && !spots.some((s) => s.id === "shortleg")) replace({ id: "shortleg", name: "Short leg", x: 3, z: 2.2 }, (s) => deep(s));
    /* a set batter: the catchers go back to save runs */
    if ((b.balls > 24 || b.runs > 30) && !tail) {
      spots.forEach((s, i) => {
        if (catcherIds.has(s.id) && spots.filter((x) => catcherIds.has(x.id)).length > 1) spots[i] = { id: "deepsq" + i, name: "Deep square leg", x: 52, z: -4 };
      });
    }
    if (squeeze) spots.forEach((s, i) => { if (deep(s) && Math.hypot(s.x, s.z) > 45) spots[i] = { ...s, name: s.name.replace(/^Deep /, ""), x: s.x * 0.55, z: s.z * 0.55 }; });
    /* plug his scoring zone: runs in a 45-degree wedge with nobody out there */
    const list = zones.get(b.name) || [];
    const wedge = new Array(8).fill(0);
    for (const z of list) wedge[((Math.round(z.angle / (Math.PI / 4)) % 8) + 8) % 8] += z.runs;
    const best = wedge.indexOf(Math.max(...wedge));
    if (wedge[best] >= 8) {
      const a = best * Math.PI / 4, r = best === 4 ? 0 : 58;           /* nothing to plug straight behind the keeper */
      const spot = { id: "plug", name: "Boundary rider", x: Math.sin(a) * r, z: 0.55 + Math.cos(a) * r };
      const covered = spots.some((s) => deep(s) && Math.abs(Math.atan2(Math.sin(Math.atan2(s.x, s.z - 0.55) - a), Math.cos(Math.atan2(s.x, s.z - 0.55) - a))) < 0.35);
      if (r && !covered) {
        /* take him from where this batter scores least, never from round the bat while he is new */
        let worst = -1, low = Infinity;
        spots.forEach((s, i) => {
          if ((newBatter || tail) && catcherIds.has(s.id)) return;
          const k = ((Math.round(Math.atan2(s.x, s.z - 0.55) / (Math.PI / 4)) % 8) + 8) % 8;
          if (wedge[k] < low) { low = wedge[k]; worst = i; }
        });
        if (worst >= 0) spots[worst] = spot;
      }
    }
    if (wktsLeft <= 2 && !defend) replace({ id: "slip2", name: "Second slip", x: -3.3, z: -6.2 }, (s) => deep(s));
    return spots;
  }
  /* real names on the fielders: keeper, the bowler, then the rest of the XI */
  function fielderNames(spots) {
    const inn = match && match.current;
    if (!quick || !inn) return spots.map((s) => s.name);
    const team = teams[inn.bowl];
    const bowlerName = inn.bowler ? inn.bowler.name : team.players[team.players.length - 1];
    const others = team.players.filter((n) => n !== team.keeper && n !== bowlerName);
    return spots.map((s, i) => s.role === "keeper" ? team.keeper : s.role === "bowler" ? bowlerName : others[i - 1] || s.name);
  }
  function placeField(spin) {
    const f = currentField(spin);
    const H = strikerHand();
    /* fields are set for a right-hander; a left-hander gets the mirror image */
    const spots = withKeeperAndBowler(f.spots, spin).map((s) => (H < 0 && s.role !== "bowler" ? { ...s, x: -s.x } : s));
    const names = fielderNames(spots);
    /* a left/right swap is the whole field going round: done at once, as on TV
       between deliveries; a captain's change has the fielder jog across */
    const jog = match && match.current && match.current.legal > 0 && phase === "setup" && fieldPlan.hand === H;
    fieldPlan.hand = H;
    fielders.forEach((e, i) => {
      const s = spots[i];
      const old = e.base;
      e.base = { x: s.x, z: s.z };
      /* from where he is now: after a chase, a throw or a captain's change he
         jogs back to his spot instead of popping onto it. A long way out
         (a chase to the rope) he is already part of the way back when the
         next ball's shot cuts in, so the walk stays a few seconds. */
      const cur = e.pos && (e.pos.x || e.pos.z) ? { x: e.pos.x, z: e.pos.z } : old;
      const far = cur ? Math.hypot(cur.x - s.x, cur.z - s.z) : 0;
      if (jog && far > 2 && e.role !== "bowler") {
        const t0 = clock.game;
        e.timed = null; e.face = null; e.override = false; e.catchPose = null;
        e.spot = s.name; e.name = names[i];
        const k = Math.min(1, 18 / far);
        e.pos.set(s.x + (cur.x - s.x) * k, 0, s.z + (cur.z - s.z) * k);
        e.move = { from: e.pos.clone(), to: new THREE.Vector3(s.x, 0, s.z), t0, t1: t0 + Math.max(0.8, Math.min(far, 18) / 4.2) };
        return;
      }
      e.pos.set(s.x, 0, s.z);
      e.spot = s.name;
      e.name = names[i];
      e.move = null; e.timed = null; e.face = null; e.override = false; e.catchPose = null;
      e.yaw = Math.atan2(BATTER_SPOT.x * H - s.x, BATTER_SPOT.z - s.z);
    });
    /* in a squad match every fielder looks like the man he is (skin, face, hair) */
    if (quick && match && match.current) {
      const fieldT = teams[match.current.bowl];
      fielders.forEach((e) => { if (e.role !== "bowler") dressAs(e.player, e.name, fieldT); });
    }
    const key = `${f.preset}:${H}:${f.spots.map((s) => `${s.x.toFixed(0)},${s.z.toFixed(0)}`).join(";")}`;
    if (match && fieldPlan.last && fieldPlan.last !== key) emit("fieldChanged", { preset: f.preset, legGap: legGap(f.spots) });
    fieldPlan.last = key;
    fieldPlan.current = f;
  }
  function setUserField(spots, preset) {
    fieldPlan.spots = spots;
    fieldPlan.preset = preset;
    placeField(bowlKind() === "spin");
  }
  function openField() {
    if (phase !== "setup" || !match || !fielders.length) return;
    const f = fieldPlan.current || currentField(bowlKind() === "spin");
    const keeper = fielders[0], bowlerE = fielders[fielders.length - 1];
    fieldMap.edit({
      spots: f.spots, names: f.spots.map((s, i) => fielders[i + 1] ? fielders[i + 1].name : s.name),
      preset: f.preset, limit: f.limit, readOnly: userBatting(),
      overText: `Over ${overIndex() + 1} · ${f.limit} allowed outside the circle`,
      keeper: { x: keeper.pos.x, z: keeper.pos.z }, bowler: { x: bowlerE.base.x, z: bowlerE.base.z }
    });
  }

  function placeBatters() {
    const inn = match.current;
    const striker = modelOf.get(inn.striker), other = modelOf.get(inn.nonStriker);
    /* the hands first: a left-hander takes guard as a left-hander (before, the
       models only changed hands as the run-up started, so he stood as a
       right-hander between balls and flipped round as the bowler ran in) */
    applyHands();
    striker.setManual(false);
    other.setManual(true);
    dressMiddle();
    other.player.play("bat_idle", { fade: 0 });
    other.root.rotation.y = Math.PI;
    placeEndOfficials();
  }
  /* over the wicket the bowler runs in on the off side (-x), so the non-striker
     waits on the other side and the umpire stands just that side of the stumps;
     round the wicket they all swap */
  /* the side of the stumps the bowler delivers from: +1 is a right-armer over
     the wicket. A left-armer is the mirror image, so the non-striker and the
     umpire stand on the other side too (they used to stay put, and a
     left-arm bowler ran straight through the non-striker) */
  const sideSign = () => (bowlerRound() ? -1 : 1) * armOf();
  function placeEndOfficials() {
    const sign = sideSign();
    if (umpire) umpire.root.position.set(UMPIRE_SIDE * sign, 0, PITCH.length + UMPIRE_BACK);
    const inn = match && match.current;
    const other = inn && modelOf.get(inn.nonStriker);
    if (other && other.manual && phase !== "field") other.root.position.set(ENDS.B.ground.x * sign, 0, ENDS.B.ground.z);
  }

  /* ---------- bowling (the user) ---------- */
  /* The deliveries this bowler has: a seamer's six, or a spinner's stock
     ball and his arm ball (an off-spinner's off-break, a wrist-spinner's
     leg-break). Pace or spin comes from who is bowling, never a switch. */
  function variations() {
    const all = VARIATIONS[bowlPlan.kind];
    if (bowlPlan.kind !== "spin") return all;
    const b = match && match.current && match.current.bowler;
    const stock = b && bowlStyle(b.name, "spin") === "leg" ? "leg" : "off";
    return all.filter((v) => v.id === stock || v.id === "arm");
  }
  function speedFor(kind, variation) {
    if (kind === "spin") return 84 + (FLIGHTS[bowlPlan.flight || 0] || FLIGHTS[0]).speed;
    return variation === "slower" ? 111 : variation === "offcut" || variation === "legcut" ? 121 : 134;
  }
  function bowlerStyleText() {
    const b = match && match.current && match.current.bowler;
    if (!b) return bowlPlan.kind === "spin" ? "Spin" : "Pace";
    const k = bowlStyle(b.name, b.kind === "spin" ? "spin" : "pace");
    const style = { fast: "fast", express: "fast", sling: "fast", medium: "fast-medium", skiddy: "fast-medium", off: "off-spin", leg: "leg-spin" }[k] || (b.kind === "spin" ? "spin" : "pace");
    return `${armOf() < 0 ? "Left" : "Right"}-arm ${style}`;
  }
  /* The bowling card, at the right edge: who is bowling and how, the
     delivery he is about to bowl (large), the others he has (tap or Q / E),
     the flight for a spinner, and the side of the stumps (arrows or tap) */
  function showBowlPanel() {
    const list = variations();
    const i = bowlPlan.variation % list.length;
    const v = list[i];
    const panel = $("bowl");
    panel.hidden = false;
    panel.dataset.kind = bowlPlan.kind;
    panel.dataset.arm = armOf() < 0 ? "left" : "right";
    const b = match && match.current && match.current.bowler;
    $("bowlName").textContent = b ? shortName(b.name) : "You";
    $("bowlStyle").textContent = bowlerStyleText();
    $("bowlType").textContent = v.label;
    $("bowlSpeed").textContent = `${speedFor(bowlPlan.kind, v.id)} km/h`;
    $("bowlList").innerHTML = list.map((x, k) => `<li><button type="button" data-act="pickDelivery" data-i="${k}" aria-pressed="${k === i}">${x.label}</button></li>`).join("");
    const fl = $("bowlFlight");
    fl.hidden = bowlPlan.kind !== "spin";
    fl.innerHTML = `<span>Flight</span><b>${FLIGHTS[bowlPlan.flight || 0].label}</b>`;
    panel.querySelector('[data-act="sideOver"]').setAttribute("aria-pressed", String(!bowlPlan.round));
    panel.querySelector('[data-act="sideRound"]').setAttribute("aria-pressed", String(!!bowlPlan.round));
    $("bowlTip").textContent = phase === "runup" ? "Release in the green" : "Aim the target, then bowl";
    refreshHints();
  }
  function cycleVariation(step) {
    if (userBatting() || phase !== "setup") return;
    const n = variations().length;
    bowlPlan.variation = (bowlPlan.variation + step + n) % n;
    showBowlPanel();
  }
  function pickDelivery(k) {
    if (userBatting() || phase !== "setup" || !(k >= 0)) return;
    bowlPlan.variation = k % variations().length;
    showBowlPanel();
  }
  const cpuSide = { over: null, round: false };
  const bowlerRound = () => (userBatting() ? cpuSide.round : !!bowlPlan.round);
  function switchSide() {
    if (userBatting() || phase !== "setup") return;
    bowlPlan.round = !bowlPlan.round;
    bowlerW.prepare({ spin: bowlKind() === "spin", round: bowlPlan.round });
    placeEndOfficials();
    emit("bowlerSideChanged", { round: bowlPlan.round, bowler: match.current.bowler });
    showBowlPanel();
  }
  const FLIGHTS = [{ label: "Normal", speed: 0 }, { label: "Flighted", speed: -9 }, { label: "Flat", speed: 8 }];
  function cycleFlight() {
    if (userBatting() || phase !== "setup" || bowlPlan.kind !== "spin") return;
    bowlPlan.flight = ((bowlPlan.flight || 0) + 1) % FLIGHTS.length;
    showBowlPanel();
  }
  /* you pick who bowls each over: over limits, never two in a row */
  /* ---------- The scoreboard ----------
     the whole innings card over the match, the field still moving behind it:
     at the start (your openers), after a wicket (who's next), between overs
     (who bowls) and every few overs while you bat */
  let boardState = null, boardStep = null, openersThen = null, pickNext = null, boardDue = false;
  const canPickBatters = () => !STORY && !simRun;
  const boardOpen = () => !$("board").hidden;
  /* batting: the card comes up every few overs (each over when bowling, with the pick) */
  const cardEvery = () => (TEST ? 10 : OVERS <= 5 ? 2 : OVERS <= 20 ? 4 : 10);
  function boardAfterOver(inn) {
    if (!inn || inn.done || STORY) return false;
    if (inn.bowl === USER) return !prefs.autoBowler && !!match.eligibleBowlers;
    return (inn.legal / 6) % cardEvery() === 0;
  }
  function showBoard({ inn = match.current, kicker, title, meta = "", pick = "", actions = "", auto = 0, onClose = null }) {
    const b = $("board");
    $("boardKicker").textContent = kicker;
    $("boardTitle").textContent = title;
    $("boardMeta").textContent = meta;
    $("boardScore").innerHTML = `<span>${teams[inn.bat].short}</span><b>${inn.runs}/${inn.wkts}</b><small>${match.oversText(inn)} overs</small>`;
    $("boardCard").innerHTML = fullCardHtml(match, inn, teams);
    $("boardPick").innerHTML = pick; $("boardPick").hidden = !pick;
    $("boardActions").innerHTML = actions; $("boardActions").hidden = !actions;
    b.classList.toggle("has-pick", !!pick);
    const wasOpen = !b.hidden;
    b.hidden = false;
    const token = {};
    boardState = { onClose, token };
    if (auto) later(auto, () => { if (boardState && boardState.token === token) closeBoard(); });
    if (!wasOpen || !b.contains(document.activeElement)) {
      const first = b.querySelector(".is-default:not([disabled])") || b.querySelector(".m-board-pick button:not([disabled]), .m-pause-actions button");
      if (first) first.focus({ preventScroll: true });
    }
  }
  function hideBoard() { $("board").hidden = true; boardState = null; }
  function closeBoard() {
    const fn = boardState && boardState.onClose;
    hideBoard();
    if (fn) fn();
  }
  /* "This over: 1 • 4 W • 2" (the over just finished) */
  const thisOver = (inn) => {
    const o = inn.overs[inn.overs.length - (inn.overs[inn.overs.length - 1].length ? 1 : 2)] || [];
    return o.length ? `This over: ${o.map((v) => (v === "0" ? "•" : v)).join(" ")}` : "";
  };
  const kickerFor = (inn) => (inn.super ? "Super over" : TEST ? `Day ${match.testInfo().day} · ${teams[inn.bat].name} batting` :
    inn.target != null ? `Need ${inn.target - inn.runs} off ${match.ballsIn(inn) - inn.legal}` : `${match.innings.length === 1 ? "First" : "Second"} innings`);
  /* your openers: who takes strike, then who is at the other end */
  function renderOpeners() {
    const inn = match.current;
    const def = boardStep == null ? inn.striker : inn.nonStriker;
    const rows = inn.batters.map((b, i) => (boardStep != null && i === inn.striker ? "" : `<button type="button" class="m-pick-row m-pick-bat${i === def ? " is-default" : ""}" data-act="pickBatter" data-i="${i}"><b>${b.name}</b><span>No. ${i + 1}</span></button>`)).join("");
    showBoard({
      kicker: inn.target != null ? `Chasing ${inn.target}` : "Your innings",
      title: teams[inn.bat].name,
      meta: `${match.oversText(inn)} of ${inn.super ? 1 : OVERS} overs`,
      pick: `<h3>${boardStep == null ? "Who takes strike?" : "Who is at the other end?"}</h3>
        <p class="g-sub">${boardStep == null ? "Pick your two openers." : `${inn.batters[inn.striker].name} takes strike.`}</p>
        <div class="m-pick-list">${rows}</div>`,
      actions: boardStep == null
        ? `<button type="button" class="g-btn g-btn-primary" data-act="openersKeep">Keep the batting order</button>`
        : `<button type="button" class="g-btn" data-act="openersBack">Change striker</button>`
    });
  }
  /* the chosen man moves up to the slot and the rest move down one: the order
     keeps its shape (a plain swap sent the next man in to the bottom) */
  function bringUp(slot, i) {
    const step = i > slot ? -1 : 1;
    for (let j = i; j !== slot; j += step) if (match.swapBatters(j + step, j)) logStep({ swap: [j + step, j] });
  }
  /* each pick goes in at once, so the card behind shows the pair as chosen */
  function openerTo(slot, i) {
    bringUp(slot, i);
    applyHands(); dressMiddle(); updateScore();
  }
  function setOpeners() {
    boardStep = null;
    hideBoard();
    const go = openersThen; openersThen = null;
    if (go) go();
  }
  /* after a wicket: who goes in (the next in the order is picked) */
  function showNextBatter() {
    const inn = match.current;
    const p = pickNext;
    const last = inn.fow && inn.fow[inn.fow.length - 1];
    const rows = [p, ...inn.batters.map((_, i) => i).filter((i) => i >= inn.next)].map((i) => {
      const b = inn.batters[i];
      return `<button type="button" class="m-pick-row m-pick-bat${i === p ? " is-default" : ""}" data-act="pickBatter" data-i="${i}"><b>${b.name}</b><span>${i === p ? "Next in" : `No. ${i + 1}`}</span></button>`;
    }).join("");
    showBoard({
      kicker: kickerFor(inn),
      title: last ? `${last.batter} out` : "Wicket",
      meta: (() => { const b = last && inn.batters.find((x) => x.name === last.batter); return b ? `${b.out} · ${b.runs} off ${b.balls}` : ""; })(),
      pick: `<h3>Who goes in?</h3><div class="m-pick-list">${rows}</div>`
    });
  }
  function pickBatter(i) {
    const inn = match.current;
    if (openersThen) {
      if (boardStep == null) { openerTo(inn.striker, i); boardStep = 1; renderOpeners(); return; }
      openerTo(inn.nonStriker, i);
      setOpeners();
      return;
    }
    const p = pickNext;
    if (p == null) return;
    bringUp(p, i);
    pickNext = null;
    hideBoard();
    emit("batterIn", { batter: inn.batters[p], chasing: inn.target != null, afterWicket: true });
    applyHands();
    placeBatters();
    dressMiddle();
    refreshHints();
    updateScore();
    queueIntro({ index: p });
    later(0.3, () => { if (phase === "setup") playIntros(); });
  }
  /* ---------- Name cards ----------
     a close look at each opener, each new batter and the first bowler of an
     innings, his name on the lower third, before play goes on */
  let intros = [];
  const queueIntro = (item) => { if (!STORY && !simRun && quick) intros.push(item); };
  function introSlide(item) {
    const inn = match.current;
    if (item.bowler) {
      const b = inn.bowler;
      const kind = b.kind === "spin" ? bowlStyle(b.name, "spin") : bowlStyle(b.name, "pace");
      const style = { fast: "fast", express: "fast", sling: "fast", medium: "fast-medium", skiddy: "fast-medium", off: "off-spin", leg: "leg-spin" }[kind] || "";
      return { kicker: `${teams[inn.bowl].name} · opening the bowling`, title: b.name,
        sub: `${armOf(inn) < 0 ? "Left" : "Right"}-arm ${style}`, shot: { kind: "intro", bowler: true }, ms: 2600 };
    }
    const b = inn.batters[item.index];
    const at = item.index === inn.striker ? "on strike" : "at the non-striker's end";
    return { kicker: `${teams[inn.bat].name} · ${item.opener ? "opening batter" : "new batter"}`, title: b.name,
      sub: `${handOf(item.index, inn) < 0 ? "Left" : "Right"}-hand bat · No. ${item.index + 1} · ${at}`,
      shot: { kind: "intro", model: modelOf.get(item.index), striker: item.index === inn.striker }, ms: 2600 };
  }
  /* then: what follows (the bowler pick, or nothing and the ball comes) */
  function playIntros(then = null) {
    const inn = match && match.current;
    if (cutscenes.open && intros.length) { later(0.5, () => { if (phase === "setup") playIntros(then); }); return; }
    if (!intros.length || !inn || destroyed) { if (then) then(); return; }
    const slides = intros.filter((it) => it.bowler ? !!inn.bowler : !!inn.batters[it.index] && !inn.batters[it.index].out).map(introSlide);
    intros = [];
    if (!slides.length) { if (then) then(); return; }
    cutscenes.play(slides).then(() => {
      if (destroyed || phase !== "setup") return;
      placeBatters();
      if (then) then();
    });
  }
  function showBowlerPick() {
    const inn = match.current;
    if (!inn || inn.bowl !== USER || inn.legal % 6 || phase !== "setup" || destroyed) return;
    const list = match.eligibleBowlers();
    if (!list.length) return;
    const each = Math.max(1, Math.ceil(OVERS / 5));
    const left = `${each} over${each === 1 ? "" : "s"} each`;
    const info = TEST ? match.testInfo() : null;
    showBoard({
      kicker: kickerFor(inn),
      title: inn.legal ? `End of over ${inn.legal / 6}` : `${teams[inn.bowl].name} bowl`,
      meta: inn.legal ? thisOver(inn) : `${teams[inn.bat].name} to bat`,
      pick: `
      <h3>Who bowls?</h3>
      <p class="g-sub">${inn.super ? "Super over · any one bowler" : TEST ? `Over ${inn.overs.length} · Day ${info.day} · the ball is ${Math.floor((inn.legal - inn.ballFrom) / 6)} overs old` : `Over ${inn.overs.length} of ${OVERS} · ${left}`}</p>
      <div class="m-pick-list">${list.map((b) => {
        const f = (inn.bowling || []).find((x) => x.name === b.name);
        const fig = f && f.balls ? `${Math.floor(f.balls / 6)}.${f.balls % 6}-${f.runs}-${f.wkts}` : "Yet to bowl";
        const def = b.name === inn.bowler.name && b.ok;
        return `<button type="button" class="m-pick-row${def ? " is-default" : ""}" data-act="pickBowler" data-name="${b.name}"${b.ok ? "" : " disabled"}>
          <b>${b.name}</b><span>${b.kind === "spin" ? "Spin" : "Pace"}</span><span>${fig}</span><span>${b.ok ? (TEST ? `${b.overs} bowled` : `${b.left} left`) : b.reason}</span></button>`;
      }).join("")}</div>`
    });
  }
  let bowlWaiting = false;
  function chooseBowler(name) {
    const res = match.setBowler(name);
    if (res.ok && saveLog) { saveLog.log.push({ bowler: name }); writeSave(); }
    hideBoard();
    if (!res.ok) return;
    bowlPlan.kind = match.current.bowler.kind;
    bowlPlan.variation = 0;
    bowlPlan.flight = 0;
    if (bowlPlan.kind === "spin") bowlPlan.z = Math.min(bowlPlan.z, 4.2);
    placeField(bowlPlan.kind === "spin");
    bowlerW.prepare({ spin: bowlPlan.kind === "spin", round: !!bowlPlan.round });
    showBowlPanel();
    updateScore();
    const inn = match.current;
    if (inn.legal === 0 && inn.overs.length === 1 && !inn.super) { queueIntro({ bowler: true }); later(0.3, () => { if (phase === "setup") playIntros(); }); }
  }
  function bowlPress() {
    if (userBatting() || fieldMap.open || boardOpen() || cutscenes.open) return;
    if (phase === "setup") {
      /* fielders still jogging back to their spots: he waits at his mark until
         they are set (before, they were hurried in at sprint speed) */
      const moving = () => !!walkIn || fielders.some((e) => e.move && clock.game < e.move.t1 - 0.3);
      if (moving()) {
        if (bowlWaiting) return;
        bowlWaiting = true;
        const go = () => { if (phase !== "setup" || destroyed) { bowlWaiting = false; return; } if (moving()) { later(0.2, go); return; } bowlWaiting = false; startRunup(); };
        later(0.2, go);
        return;
      }
      startRunup();
      return;
    }
    if (phase === "runup" && ballCtx && !ballCtx.delivery) lockRelease(meterValue(clock.game));
  }
  function meterValue(now) {
    const c = ballCtx;
    const period = 0.9;
    const k = ((now - c.runStart) / period) % 1;
    return k < 0.5 ? -1 + 4 * k : 3 - 4 * k;      /* -1 .. 1 .. -1, 0 is perfect */
  }
  function lockRelease(m) {
    const c = ballCtx;
    c.meter = m;
    const v = variations()[bowlPlan.variation % variations().length];
    const err = Math.abs(m);
    const spread = err < 0.2 ? 0.05 : err < 0.55 ? 0.35 : 0.9;
    const ang = rng() * Math.PI * 2;
    const tz = THREE.MathUtils.clamp(bowlPlan.z + Math.sin(ang) * spread * (bowlPlan.kind === "spin" ? 0.9 : 1.6), 0.2, 11);
    const tx = THREE.MathUtils.clamp(bowlPlan.x + Math.cos(ang) * spread * 0.32, -1.3, 1.0);
    const speed = speedFor(bowlPlan.kind, v.id) + (err < 0.2 ? 3 : 0) + Math.round(rng.range(-3, 3));
    let d = planCustomDelivery({ spin: bowlPlan.kind === "spin", variation: v.id, speedKmh: speed, targetX: tx, targetZ: tz, levelName: level, rng });
    /* in / out swing is towards / away from this batter; a left-armer's stock ball turns the other way */
    const swingSign = strikerHand(), turnSign = armOf();
    if (swingSign < 0 || turnSign < 0) d = { ...d, aim: { ...d.aim, swing: d.spin ? d.aim.swing * turnSign : d.aim.swing * swingSign,
      opts: { ...d.aim.opts, deviation: d.spin ? d.aim.opts.deviation * turnSign : d.aim.opts.deviation } } };
    d = releaseFrom(d, c.hand);
    c.delivery = d;
    c.plan = contactPlan(d);
    c.noBall = m > 0.88;
    c.noBallWhy = c.noBall ? "Overstepped" : null;
    shortBallLaw(c);
    $("meter").querySelector("em").style.left = `${50 + m * 50}%`;
    $("meter").dataset.locked = "1";
  }

  /* ---------- a delivery ---------- */
  /* the CPU bowler's stock ball follows his action: a finger- or wrist-spinner
     turns it his way every ball, a fast-medium bowler bowls a little slower */
  function cpuAction(spin) {
    const b = quick && match && match.current && match.current.bowler;
    if (!b) return "auto";
    const a = bowlStyle(b.name, spin ? "spin" : "pace");
    return spin ? a : a === "medium" ? "medium" : "auto";
  }
  function startRunup() {
    const spin = bowlKind() === "spin";
    /* anyone still walking to a new spot hurries there before the ball */
    for (const e of fielders) if (e.move && e.move.t1 > clock.game + 0.5) { e.move.t0 = clock.game - 0.01; e.move.from = e.pos.clone(); e.move.t1 = clock.game + 0.5; }
    applyHands();
    /* the bowler may have been picked after setup (a left-armer): the umpire
       and non-striker stand on the side he is not running past */
    placeEndOfficials();
    dressMiddle();
    bowlerW.prepare({ spin, round: bowlerRound() });
    bowlerW.update(0);
    bowlerW.root.updateMatrixWorld(true);
    const hand = new THREE.Vector3();
    bowlerW.ballHold.getWorldPosition(hand);
    const runTime = bowlerW.runTimeFor ? bowlerW.runTimeFor(spin) : spin ? RUN_TIMES.spin : RUN_TIMES.fast;
    /* that was only to measure the release: put him back at the top of his
       run before anything draws (he flashed up at the crease for a frame) */
    bowlerW.update(-runTime);
    bowlerW.root.updateMatrixWorld(true);
    const now = clock.game;
    const inn = match.current;
    ballCtx = {
      spin, hand: { x: hand.x, y: Math.max(1.5, hand.y + 0.08), z: hand.z }, runStart: now, releaseAt: now + runTime,
      bowl: { releaseAt: now + runTime, runTime, spin },
      bat: { phase: "stance", t0: now }, press: null, result: null, resolved: false, delivery: null, plan: null,
      strikerIdx: inn.striker, nonStrikerIdx: inn.nonStriker, modelA: modelOf.get(inn.striker), modelB: modelOf.get(inn.nonStriker),
      freeHit: inn.freeHit, runner: { p: 0, target: 0 }, outcome: null
    };
    audio.runUp(runTime, spin);
    if (userBatting()) {
      const stray = CPU_EXTRAS[level] || CPU_EXTRAS.Club;
      let d = rng() < stray.wide
        ? planCustomDelivery({ spin, variation: VARIATIONS[spin ? "spin" : "pace"][0].id, speedKmh: spin ? 84 : 132,
          targetX: rng() < 0.6 ? -1.5 : 1.0, targetZ: spin ? 3.6 : 5.6, levelName: level, rng })
        : planDelivery(spin ? "spin" : "pace", level, rng, cpuAction(spin));
      ballCtx.noBall = rng() < stray.noball;
      if (ballCtx.noBall) ballCtx.noBallWhy = "Overstepped";
      d = releaseFrom(mirrorPlan(d, strikerHand()), ballCtx.hand);
      /* a CPU bowler knows the bouncer count: out of bouncers, he bowls another ball */
      for (let k = 0; k < 4 && bouncersLeft() <= 0 && isBouncerPath(d); k++) d = releaseFrom(mirrorPlan(planDelivery(spin ? "spin" : "pace", level, rng, cpuAction(spin)), strikerHand()), ballCtx.hand);
      ballCtx.delivery = d;
      ballCtx.plan = contactPlan(d);
      shortBallLaw(ballCtx);
    } else {
      target.visible = true;
      $("meter").hidden = false;
      $("meter").dataset.locked = "";
      showBowlPanel();
      $("bowlTip").textContent = "Release in the green";
    }
    ball.resetTrail();
    phase = "runup";
    const striker = inn.batters[inn.striker];
    emit("ballStart", { striker, nonStriker: inn.batters[inn.nonStriker], bowler: inn.bowler, freeHit: inn.freeHit });
    const strikeKey = `${match.innings.length}:${inn.striker}`;
    if (!struck.has(strikeKey)) { struck.add(strikeKey); emit("firstStrike", { batter: striker }); }
  }

  /* the user plays a shot */
  function playShot(shot, at) {
    const c = ballCtx;
    if (!userBatting() || !c || !c.delivery || (phase !== "runup" && phase !== "live") || c.press) return;
    /* only the three shots exist (an unknown one would time the swing as NaN and wreck the pose) */
    if (!(shot in SWING_LEAD) || !Number.isFinite(at)) return;
    const tau = at - c.releaseAt;
    if (tau < -0.15) return;
    /* screen directions: W / up is away from the camera (behind the batter),
       S / down is straight back past the bowler; turned into the batter's own
       frame (a left-hander's off side is on the other side of the screen) */
    const raw = currentAim(), H = strikerHand();
    const aim = { x: raw.x * H, y: -raw.y };
    const mods = input.mods();
    c.guard = guardMetres();
    playStroke(c, shot, at, tau, aim, mods.foot, mods.special);
    if (input.clearFeet) input.clearFeet();
  }
  /* the user lets it go on purpose: shoulders arms on the front foot, rocks
     back and lifts the bat out of the line of a short one (or with the back
     foot held), or gets under a bouncer. Leaving a straight one still loses
     the stumps, and pads in front can still be lbw. */
  function leaveBall(at) {
    const c = ballCtx;
    if (!userBatting() || !c || !c.delivery || (phase !== "runup" && phase !== "live") || c.press || c.resolved || !Number.isFinite(at)) return;
    if (at - c.releaseAt < -0.15) return;
    const d = c.delivery;
    c.guard = guardMetres();
    c.result = resolveShot(d, { pressTime: null, advanced: !!c.advanced }, level, rng, { field: true });
    c.resolved = true;
    c.press = { leave: true, tau: at - c.releaseAt };
    const foot = input.mods().foot;
    const short = !!d.bounce && d.bounce.z > (d.spin ? 4.6 : 6.6);
    const high = !!d.crossed && d.crossed.y > DUCK_HIGH;
    c.bat = { phase: "leave", t0: at, duck: high, back: !high && (foot === "back" || (foot !== "front" && short)) };
    if (input.clearFeet) input.clearFeet();
  }
  /* pick the stroke (game/shots.js), then resolve it against the ball */
  function playStroke(c, shot, at, tau, aim, foot, special) {
    resolveStroke(c, shot, tau, aim, foot, special, input.device === "touch" ? TOUCH_WINDOWS : 1);
    c.press = { shot, tau, aim, stroke: c.strokeInfo };
    swingFor(c, shot, at);
  }
  /* where the striker stands across his crease (the touch ring's centre):
     world x, metres, screen right positive, up to a stump and a bit either way */
  const GUARD_M = 0.32;
  /* carry the striker across to where he stands (undone before each update) */
  function easeGuard(model, want, dt) {
    model._g = (model._g || 0) + (want - (model._g || 0)) * Math.min(1, dt * 12);
    model.root.position.x += model._g;
    model._gAt = model.root.position.x;
  }
  /* take the offset back off before the model's own update; if something has
     put him back on his mark since (a new ball, a change of hands) there is
     nothing to take off */
  function unGuard(model) {
    if (model._g && model.root.position.x === model._gAt) model.root.position.x -= model._g;
  }
  const guardMetres = () => (input.state && input.state.guard ? input.state.guard * GUARD_M : 0);
  /* the best gap in the field between two angles, in the striker's own frame
     (ball.js placement: a well-timed stroke finds it) */
  function placer(H) {
    const field = fielders.map((e) => ({ x: e.pos.x * H, z: e.pos.z, role: e.role }));
    return (lo, hi) => bestGap(field, lo, hi);
  }
  function resolveStroke(c, shot, tau, aim, foot, special, windowScale = 1) {
    const H = strikerHand();
    const front = special ? true : foot ? foot === "front" : null;
    const planW = contactPlan(c.delivery, front);
    /* the line as the batter sees it: moving across the crease moves the ball
       the other way relative to him (his own frame: off side is -x) */
    const shift = (c.guard || 0) * H;
    const planB = { ...planW, at: { ...planW.at, x: planW.at.x * H - shift } };
    const info = pickShot({ aim, shot, foot, special, plan: planB });
    c.result = resolveShot(c.delivery, { pressTime: tau, shot, aim, angle: info.angle, front: info.front, family: info.family, auto: info.auto,
      suit: shotSuit(info, planB, c.delivery), hand: H, advanced: !!c.advanced, guard: shift, place: placer(H), windowScale }, level, rng, { field: true });
    c.plan = c.result.plan;
    c.strokeInfo = info;
    c.resolved = true;
  }
  function swingFor(c, shot, at) {
    const r = c.result;
    const contactAt = r.grade === "miss" || r.kind === "beaten" || r.kind === "bowled" ? at + SWING_LEAD[shot] : c.releaseAt + c.plan.t;
    const angle = r.angle != null ? Math.max(-1.3, Math.min(1.3, r.angle)) : 0;
    c.bat = { phase: "swing", t0: at, contactAt, front: c.plan.front, aim: angle, shot, stroke: strokeFor(shot, c.plan.front, angle, c.plan.at.y),
      clip: c.strokeInfo ? c.strokeInfo.clip : null };
  }

  /* the CPU batter decides at release */
  function gauss() { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function cpuBat(c) {
    const d = c.delivery, plan = c.plan, at = plan.at;
    const inn = match.current;
    const short = d.bounce && d.bounce.z > (d.spin ? 4.6 : 6.6);
    const ballsLeft = match.ballsIn(inn) - inn.legal;
    const need = inn.target != null ? inn.target - inn.runs : null;
    const chasing = TEST ? (need != null ? (need / Math.max(1, ballsLeft)) * 2.2 : 0.6) : need != null ? need / Math.max(1, ballsLeft) : 1.2;
    const H = handOf(inn.striker, inn);
    const atx = at.x * H;            /* the line as the batter sees it */
    /* a bouncer he lets go: under it */
    if (d.crossed && d.crossed.y > DUCK_HIGH && !d.stumps && rng() < 0.75) { c.result = resolveShot(d, { pressTime: null }, level, rng, { field: true }); c.resolved = true; c.bat = { phase: "leave", t0: c.releaseAt + plan.t, duck: true }; c.cpuLeave = true; return; }
    if (atx < -0.42 && !d.stumps && rng() < 0.6) { c.result = resolveShot(d, { pressTime: null }, level, rng, { field: true }); c.resolved = true; c.bat = { phase: "leave", t0: c.releaseAt + plan.t }; c.cpuLeave = true; return; }
    let shot = "ground";
    /* play with the line of the ball, into the widest gap on that side */
    const field = fielders.map((e) => ({ x: e.pos.x * H, z: e.pos.z, role: e.role }));
    let a;
    if (short && at.y > 0.85) a = bestGap(field, 0.9, 1.7);
    else if (atx < -0.2) a = bestGap(field, -1.7, -0.3);
    else if (atx > 0.12) a = bestGap(field, 0.3, 1.5);
    else a = bestGap(field, -0.6, 0.6);
    const aim = { x: Math.sin(a), y: Math.cos(a) };          /* batter space */
    if (d.spin && rng() < 0.1 + Math.max(0, chasing - 1.3) * 0.25) { c.advanced = true; c.advanceAt = c.releaseAt - 0.25; }
    const good = Math.abs(atx) < 0.16 && d.bounce && d.bounce.z > 3.5 && d.bounce.z < 6.6 && !d.spin;
    if (good && chasing < 1.3 && rng() < 0.35) shot = "defend";
    else if (rng() < 0.12 + Math.max(0, chasing - 1.2) * 0.25) shot = "loft";
    /* now and then a spinner gets swept (or reverse swept) */
    const special = d.spin && shot !== "defend" && rng() < 0.16;
    /* how hard this ball is to time: good bowling takes wickets (game/cpu-bat.js) */
    const error = gauss() * cpuTimingSpread({ delivery: d, atx, meter: c.meter, level });
    const sweepAim = special ? (rng() < 0.75 ? { x: 0.95, y: 0.3 } : { x: -0.95, y: 0.2 }) : aim;
    const pressTime = contactPlan(d, special ? true : null).t - SWING_LEAD[shot] + error;
    resolveStroke(c, shot, pressTime, sweepAim, null, special);
    later(Math.max(0, c.releaseAt + pressTime - clock.game), () => { if (ballCtx === c) swingFor(c, shot, c.releaseAt + pressTime); });
  }

  /* ---------- running ---------- */
  function callRun() {
    const c = ballCtx;
    if (!userBatting() || !c || phase !== "field" || c.ballBack || c.outcome || c.dive) return;
    /* they may run while it races to the rope: if it gets there the runs
       do not count (the four does), if it is stopped they do */
    if (!c.fielding || (c.fielding.kind !== "fielded" && c.fielding.kind !== "boundary")) return;
    const r = c.runner;
    if (r.p > r.target) r.target = Math.ceil(r.p - 1e-6);                 /* turning back: go again */
    else if (r.p === r.target) r.target = Math.min(c.overthrow ? 6 : 4, r.target + 1);      /* home: set off */
    else if (r.target === Math.ceil(r.p - 1e-6)) r.target = Math.min(c.overthrow ? 6 : 4, r.target + 1);   /* running: commit to the next */
    if (r.target >= 1 && r.target <= 3 && c.fielding.kind !== "boundary") sayNow(c, String(r.target));
    emit("runCalled", { runs: r.target });
    showRunPrompt();
  }
  /* The dive: the batter running into danger throws himself at the crease.
     He gets there a little quicker and grounds his bat well ahead of his
     body, but he is down: that run is the last one. Nobody presses for it:
     he goes when a throw is coming to the end he is running for and he
     would not make his ground otherwise (autoDive). */
  const DIVE_FROM = 0.3;           /* of a run left when he goes down */
  const AUTO_DIVE_FROM = 0.34;     /* of a run from the crease: close enough to dive */
  function autoDive(c, now) {
    const r = c.runner, th = c.throwInfo;
    if (c.dive || c.outcome || !th || th.done) return;
    if (Math.abs(r.p - r.target) < 1e-6) return;                 /* not running */
    const forward = r.target > r.p;
    const end = forward ? Math.ceil(r.p - 1e-6) : Math.floor(r.p + 1e-6);
    const left = Math.abs(end - r.p);
    if (left <= 1e-6 || left > AUTO_DIVE_FROM) return;
    /* he would get there after the ball (or only just): dive */
    if (now + left * RUN_TIME < th.arriveAbs + 0.12) return;
    r.target = end;
    c.dive = { wanted: now, at: null, end, auto: true };
    showRunPrompt();
  }
  /* who is diving: by the end he is heading for */
  function divers(c) {
    if (!c.dive || c.dive.at == null) return { A: false, B: false };
    const thEnd = c.throwInfo && c.throwInfo.end;
    const out = {};
    for (const k of ["A", "B"]) out[k] = !thEnd || runnerZ(c.runner.p, k).heading === thEnd;
    return out;
  }
  function diveReach(c, now) {
    const d = divers(c), k = c.dive && c.dive.at != null ? THREE.MathUtils.smoothstep(now - c.dive.at, 0.15, 0.5) : 0;
    return { A: d.A ? 0.55 + 0.9 * k : 0.55, B: d.B ? 0.55 + 0.9 * k : 0.55 };
  }
  function sendBack() {
    const c = ballCtx;
    if (!userBatting() || !c || phase !== "field" || c.outcome || c.dive) return;
    const r = c.runner;
    const k = Math.floor(r.p);
    if (r.p > k && r.p - k < 0.55) r.target = k;
    else if (r.target > Math.ceil(r.p)) r.target = Math.ceil(r.p);
    showRunPrompt();
  }
  /* The running bar: the runs done, a strip from crease to crease with the
     batter's progress along this run, a pip for each run called, and a word
     only where there is something to press. Red while a throw is on its way. */
  function showRunPrompt() {
    const c = ballCtx;
    const box = $("run");
    if (!c || phase !== "field" || !c.fielding || (c.fielding.kind !== "fielded" && c.fielding.kind !== "boundary") || c.outcome) { box.hidden = true; return; }
    const r = c.runner;
    const done = Math.floor(r.p + 1e-6);
    const leg = r.p - Math.floor(r.p);
    /* along the strip: out on odd runs' first half, back on the next (it is a
       there-and-back for the striker), so the dot shows which end he is near */
    const k = Math.floor(r.p) % 2 === 0 ? leg : 1 - leg;
    let hint = "";
    if (userBatting()) {
      if (c.ballBack) hint = "Ball's back";
      else if (r.target === 0 && r.p === 0) hint = runKey(input.device);
      else if (Math.abs(r.target - r.p) < 1e-6) hint = "Again?";
      else if (r.target < r.p) hint = "Going back";
    } else if (r.target === 0) hint = "No run";
    const pips = Array.from({ length: Math.max(r.target, done) }, (_, i) => `<i class="${i < done ? "is-done" : ""}"></i>`).join("");
    const key = `${done}|${Math.round(k * 200)}|${pips}|${hint}|${c.throwInfo && !c.throwInfo.done ? 1 : 0}`;
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.querySelector(".m-run-n").textContent = done;
      box.querySelector(".m-run-pips").innerHTML = pips;
      box.querySelector(".m-run-hint").textContent = hint;
      box.querySelector(".m-run-hint").hidden = !hint;
      box.style.setProperty("--k", k.toFixed(3));
      box.setAttribute("aria-label", `${done} run${done === 1 ? "" : "s"}${r.target > done ? `, running for ${r.target}` : ""}`);
    }
    box.dataset.danger = c.throwInfo && !c.throwInfo.done ? "1" : "";
    box.hidden = false;
  }

  /* ---------- per frame: the delivery and what follows ---------- */
  function runTimeouts(now) {
    for (const item of timeouts.filter((t) => t.at <= now)) { timeouts = timeouts.filter((t) => t !== item); item.fn(); }
  }
  function updateLogic(now) {
    runTimeouts(now);
    const c = ballCtx;
    if (!c) return;
    const tau = now - c.releaseAt;

    if (phase === "runup") {
      if (!userBatting()) {
        if (!c.delivery) {
          $("meter").querySelector("em").style.left = `${50 + meterValue(now) * 50}%`;
          if (tau > -0.22) lockRelease((rng() < 0.5 ? -1 : 1) * rng.range(0.5, 1));
        }
      } else if (tau > -0.36 && c.bat.phase === "stance") c.bat = { phase: "backlift", t0: now };
      if (tau >= 0 && c.delivery) {
        phase = "live";
        $("delivery").innerHTML = `<b>${c.delivery.speedKmh} km/h</b><span>${c.delivery.style} · ${c.delivery.length}${c.delivery.kick ? " · Extra bounce" : ""}</span>`;
        $("delivery").hidden = false;
        if (!userBatting()) { cpuBat(c); target.visible = false; $("meter").hidden = true; $("bowl").hidden = true; }
        if (!userBatting() && c.bat.phase === "stance") c.bat = { phase: "backlift", t0: now };
        if (c.noBall) { umpireSignal("umpire_noball"); }
        /* the keeper reads the line out of the hand and moves with it */
        c.keep = planKeeper(c);
        if (c.keep) startKeeper(c, now);
      }
    }
    if (phase === "live") {
      const [, , ok] = levelCfg.windows;
      /* the feet go first: about half a second out he commits to the front or the
         back foot (the one held, else the length; a CPU batter's chosen stroke) and
         the stride carries his weight towards the ball before the bat comes down */
      if (c.bat && c.bat.phase === "backlift" && !c.press && c.plan && tau >= c.plan.t - 0.5 && tau < c.plan.t - 0.12) {
        const held = userBatting() ? input.mods().foot : null;
        const front = held ? held === "front" : c.strokeInfo ? !!c.strokeInfo.front : !!c.plan.front;
        c.bat = { phase: "stride", t0: now, front, contactAt: c.releaseAt + c.plan.t };
      }
      /* nothing played yet and it's coming at the head: he ducks (a late press still plays a shot) */
      if (userBatting() && !c.press && !c.resolved && c.bat && (c.bat.phase === "stance" || c.bat.phase === "backlift" || c.bat.phase === "stride") &&
          c.delivery.crossed && c.delivery.crossed.y > DUCK_HIGH && tau >= c.plan.t - 0.38) c.bat = { phase: "leave", t0: now, duck: true };
      if (userBatting() && !c.press && tau > c.plan.t + ok + 0.05 && !c.resolved) {
        c.result = resolveShot(c.delivery, { pressTime: null, advanced: !!c.advanced }, level, rng, { field: true });
        c.resolved = true;
        if (!c.bat.duck) c.bat = { phase: "leave", t0: now, back: !!c.delivery.bounce && c.delivery.bounce.z > (c.spin ? 4.6 : 6.6) };
      }
      if (!c.resolved) return;
      const r = c.result;
      const hit = r.flight && (r.kind === "hit" || r.kind === "edge" || r.kind === "caught");
      if (hit && tau >= c.plan.t) { startField(c, now); return; }
      if (!hit) {
        if (c.appeal || c.outcome) return;
        /* low and in front: the pad gets there before the stumps - an lbw appeal */
        if (c.pad === undefined) c.pad = padHit(c);
        if (c.pad && tau >= c.pad.t) {
          cancelKeeper(c);
          audio.pad();
          appealFlow(c, { kind: "lbw", ...lbwTracking(c.delivery, c.pad.at, { hand: strikerHand(), shot: c.result.grade !== "leave" }) });
          return;
        }
        /* into the stumps: the ball meets the front of them (its radius plus a
           stump's in front of the line), they take the hit and it comes off them */
        if (r.kind === "bowled" && c.delivery.stumps && c.stumpHitT == null) c.stumpHitT = timeAtZ(c.delivery.samples, PITCH.ballRadius + 0.018);
        if (r.kind === "bowled" && c.delivery.stumps && tau >= c.stumpHitT && !c.stumpsBroken) {
          c.stumpsBroken = true;
          audio.stumps();
          const s = c.delivery.samples, hitT = c.stumpHitT;
          const pos = sampleAt(s, hitT), vel = velocityAt(s, hitT - 0.012, 0.012);
          const after = breakStumps("A", pos.x, 1, { pos, vel });
          const v = after ? after.vel : { x: vel.x * 0.4, y: vel.y * 0.5, z: -vel.z * 0.12 };
          c.deflect = carryOn([{ t: hitT - 0.002, x: pos.x - v.x * 0.002, y: pos.y - v.y * 0.002, z: pos.z - v.z * 0.002 }, { t: hitT, x: pos.x, y: pos.y, z: pos.z }]);
          const out = !c.freeHit && !c.noBall;
          if (out) later(0.25, () => audio.crowd("wicket"));
          if (out) sayNow(c, "bowled");
          if (out) later(0.4, () => { if (ballCtx === c && c.modelA && !c.modelA.manual) c.bat = { phase: "bowled", t0: clock.game }; });
          finish(c, { runs: 0, wicket: out ? { how: "bowled", index: c.strikerIdx } : null, extra: c.noBall ? "noball" : null },
            out ? "Bowled" : c.noBall ? "No ball" : "Not out", out ? "Through the gate" : "Free hit: bowled, but not out", out, 0.2);
          return;
        }
        /* a beaten shot close to the bat: maybe a feather of an edge (a faint click) */
        if (c.nick === undefined && tau >= c.plan.t) {
          const at = c.plan.at;
          c.nick = r.kind === "beaten" && r.gap < 0.7 && at.x > -0.55 && at.x < 0.12 && at.y > 0.2 ? edgeCheck(r.gap, rng) : null;
          if (c.nick && c.nick.edge) audio.edge(0.1);
          else if (c.nick && rng() < 0.5) audio.crowd("ooh");
        }
        if (!c.said && tau >= c.plan.t + 0.05 && r.kind !== "bowled" && !c.noBall && !isWide(c)) sayNow(c, "miss-and-leave");
        const take = keeperTakeTime(c);
        /* down the track and beaten by a spinner: the keeper is standing up */
        if (r.stranded && c.spin && r.kind !== "bowled" && !c.freeHit && !c.noBall && tau >= take + 0.27 && !c.stumpTried && (!c.keep || c.keep.held || c.keepOff)) {
          c.stumpTried = true;
          const margin = rng.range(-1.4, 0.45);
          c.scramble = margin;
          if (margin < REFER_MARGIN) {
            audio.stumps();
            breakStumps("A", 0);
            tape.mark("break", clock.game);
            runOutFlow(c, { kind: "stumped", end: "A", index: c.strikerIdx, truth: runOutTruth(margin, "stumped"), fielder: fielders[0].name,
              referral: Math.abs(margin) < REFER_MARGIN, extra: isWide(c) ? "wide" : null });
            return;
          }
        }
        /* past the keeper: it runs away and they can run */
        if (c.keep && !c.keepOff && !c.keep.held && tau >= c.keep.t + 0.02 && !c.outcome && r.kind !== "bowled") {
          if (startByes(c, now)) return;
        }
        if (tau >= take + 0.35 && !c.outcome) {
          /* the keeper holds it and the slips go up: caught behind? */
          if (c.nick && !c.freeHit && !c.noBall && !c.appealTried && rng() < (c.nick.edge ? 0.95 : 0.3)) {
            c.appealTried = true;
            appealFlow(c, { kind: "caught", ...c.nick });
            return;
          }
          const cr = c.delivery.crossed;
          const wide = isWide(c);
          const pad = r.kind === "beaten" && cr && Math.abs(cr.x) < 0.45 && cr.y < 0.8;
          const roll = rng();
          if (c.noBall) finish(c, { runs: 0, extra: "noball" }, "No ball", `${c.noBallWhy || "Overstepped"} · free hit next`, false, 0);
          else if (wide) { umpireSignal("umpire_wide"); finish(c, { runs: 0, extra: "wide" }, "Wide", cr && cr.y > WIDE_HIGH ? "Over head height" : "Too far from the stumps", false, 0); }
          else if (pad && roll < 0.4) { umpireSignal("umpire_legbye"); finish(c, { runs: 1, extra: "legbye" }, "Leg bye", "Off the pad, they scamper through", false, 0.3); }
          else {
            /* beaten by a whisker: the bowler can't believe it */
            if (r.kind === "beaten" && (r.gap < 0.35 || c.nick) && hasClip("hands_on_head") && rng() < 0.75) { c.reactAt = now + 0.2; c.reactClip = "hands_on_head"; }
            finish(c, { runs: 0 }, r.kind === "leave" ? "Left" : "Beaten", r.kind === "leave" ? "Good leave" : r.detail || "Past the edge", false, 0);
          }
        }
      }
    }
    if (phase === "field") updateField(c, now);
    /* safety net: no ball stays live forever */
    if ((phase === "live" || phase === "field") && tau > 14 && !c.outcome) {
      finish(c, { runs: Math.floor(c.runner.p + 1e-6), extra: extraOf(c) }, "Dead ball", "", false, 0);
    }
  }

  /* the short-ball and beamer laws, judged on the ball's own path:
     - a bouncer passes above the shoulder of a batter standing upright at the
       crease; a T20 allows one an over, an ODI two, and the next is a no ball
     - a full toss passing the popping crease above waist height is a no ball
     (a ball over his head is still a wide, but counts as a bouncer too) */
  const SHOULDER = 1.45, WAIST = 1.0;
  const BOUNCERS = FORMAT === "ODI" || TEST ? 2 : 1;
  const bouncerCount = new Map();
  function shortBallLaw(c) {
    const d = c.delivery;
    if (!d || !d.samples) return;
    const at = sampleAt(d.samples, timeAtZ(d.samples, PITCH.poppingCrease));
    const fullToss = !d.bounce || d.bounce.z < PITCH.poppingCrease;
    if (fullToss && at.y > WAIST) { c.noBall = true; c.noBallWhy = "Full toss above the waist"; return; }
    if (fullToss || at.y <= SHOULDER) return;
    const key = `${match.innings.length}:${match.current.overs.length}`;
    const n = (bouncerCount.get(key) || 0) + 1;
    bouncerCount.set(key, n);
    c.bouncer = n;
    if (n > BOUNCERS && !c.noBall) { c.noBall = true; c.noBallWhy = BOUNCERS === 1 ? "Second bouncer of the over" : "Third bouncer of the over"; }
  }
  function isBouncerPath(d) {
    if (!d || !d.samples || !d.bounce || d.bounce.z < PITCH.poppingCrease) return false;
    return sampleAt(d.samples, timeAtZ(d.samples, PITCH.poppingCrease)).y > SHOULDER;
  }
  const bouncersLeft = () => BOUNCERS - (bouncerCount.get(`${match.innings.length}:${match.current.overs.length}`) || 0);
  function isWide(c) {
    const cr = c.delivery.crossed;
    if (!cr || c.delivery.stumps) return false;
    const x = cr.x * strikerHand();
    return x < (TEST ? TEST_WIDE_OFF : WIDE_OFF) || x > (TEST ? TEST_WIDE_LEG : WIDE_LEG) || cr.y > WIDE_HIGH;
  }
  function keeperTakeTime(c) {
    if (c.keep) return c.keep.t;
    const k = fielders[0];
    const s = pathOf(c);
    const last = s[s.length - 1], prev = s[s.length - 2];
    const kz = k.pos.z + 0.45;
    if (last.z <= kz) return timeAtZ(s, kz);
    const vz = (last.z - prev.z) / (last.t - prev.t || 1);
    return last.t + (kz - last.z) / (vz || -20);
  }

  /* ---------- the keeper ----------
     A ball the batter doesn't hit carries on, on its own path, to the keeper.
     He moves across with the line as it comes, then takes it where it is: in
     the crouch, rising for one at the chest, a jump for one over his head, a
     full-length dive for one wide of him. One too high or too wide even for
     that goes on past him, for byes (or wides plus what they run), and the
     nearest fielder chases it. */
  function pathOf(c) {
    if (c.pathOf !== c.delivery) { c.path = carryOn(c.delivery.samples); c.pathOf = c.delivery; }
    return c.path;
  }
  const KEEP_JUMP = 1.7, KEEP_TOP = 2.75, KEEP_REACH = 2.5;
  function planKeeper(c) {
    const k = fielders[0];
    if (!k || !c.delivery || c.delivery.stumps || !poseProbe || !hasClip("keeper_take")) return null;
    const path = pathOf(c);
    const kz = k.pos.z + 0.45;
    if (path[path.length - 1].z > kz) return null;
    const t = timeAtZ(path, kz), b = sampleAt(path, t);
    const lat = b.x - k.pos.x;
    /* he can get across this far before he has to go for it */
    const shuffle = THREE.MathUtils.clamp(lat, -0.9, 0.9) * THREE.MathUtils.clamp((t - 0.3) * 2.4, 0, 1);
    const miss = Math.abs(lat - shuffle);
    let how, p;
    if (b.y > KEEP_TOP + 0.35 || miss > KEEP_REACH + 0.7) { how = b.y < 1.4 && miss < 3.6 ? "dive" : b.y < 3.4 && miss < 1.2 ? "jump" : "none"; p = 0; }
    else if (b.y > KEEP_TOP) { how = "jump"; p = 0; }
    else if (miss > KEEP_REACH) { how = b.y < 1.5 ? "dive" : "none"; p = 0; }
    else if (b.y > KEEP_JUMP && miss < 1.3) { how = "jump"; p = 0.9 - (b.y - KEEP_JUMP) * 0.4 - miss * 0.15; }
    else if (miss > 0.6 && b.y < 1.6) { how = "dive"; p = 0.97 - (miss - 0.6) * 0.32; }
    else if (miss > 0.6) { how = "jump"; p = 0.45; }
    else { how = "take"; p = 1; }
    const held = rng() < p;
    if (how === "none") return { t, at: b, how, held: false, name: null };
    const name = how === "dive" && hasClip("keeper_dive") ? "keeper_dive" : c.advanced && c.spin && how === "take" && hasClip("take_break") ? "take_break" : "keeper_take";
    const pose = catchPose({ t, at: { x: b.x, y: b.y, z: b.z } }, path, name, 0.4, k.pos);
    /* a jump: up as far as it takes (a keeper gets a good way off the ground) */
    let lift = pose.lift, rest = pose.rest;
    if (how === "jump") { const hand = rest + b.y - lift; lift = THREE.MathUtils.clamp(b.y - hand, 0, 0.85); rest = hand + lift - b.y; }
    /* one he doesn't get to: the gloves go for it and it is past them */
    const root = pose.root.clone();
    if (!held) { const away = Math.sign(lat - shuffle) || 1; root.x -= away * (0.25 + 0.2 * rng()); }
    return { t, at: b, how, held, name, pose: { ...pose, root }, lift, rest };
  }
  /* he moves across in his crouch and goes for it as the plan says */
  function startKeeper(c, now) {
    const K = c.keep, e = fielders[0];
    if (!K || !K.name || !e) return;
    const takeAbs = c.releaseAt + K.t, at = Math.max(now, takeAbs - K.pose.frame);
    e.override = true;
    e.face = null;
    e.move = { from: e.pos.clone(), to: K.pose.root.clone(), t0: now, t1: Math.max(now + 0.05, at), crouch: true };
    e.timed = { name: K.name, at };
    e.catchPose = { root: K.pose.root, yaw: K.pose.yaw, turn: Math.min(0.2, K.pose.frame * 0.6), startYaw: null, lift: K.lift, catchAt: takeAbs, mirror: !!K.pose.mirror };
  }
  /* the batter got bat or pad on it after all: the keeper's plan is off */
  function cancelKeeper(c) {
    if (!c.keep || c.keepOff) return;
    c.keepOff = true;
    const e = fielders[0];
    if (e) { e.timed = null; e.catchPose = null; e.override = false; if (e.move && e.move.crouch) { e.move = null; } }
  }
  const flightOf = (c) => c.flight || (c.result && c.result.flight);
  /* what the ball counts as when it isn't off the bat */
  const extraOf = (c) => (c.byes ? c.byes.extra : c.noBall ? "noball" : null);
  /* past the keeper: it runs away (on the same path) and they can run */
  function startByes(c, now) {
    const K = c.keep;
    const samples = pathOf(c).filter((q) => q.t >= K.t).map((q) => ({ t: q.t - K.t, x: q.x, y: q.y, z: q.z }));
    if (samples.length < 2) return false;
    let firstLanding = null, overRope = null;
    for (const q of samples) {
      if (!firstLanding && q.y <= PITCH.ballRadius + 0.002) firstLanding = { t: q.t, x: q.x, z: q.z, dist: Math.hypot(q.x, q.z) };
      /* byes over the rope are four, whether it bounced or not: it never touched the bat */
      if (!overRope && Math.hypot(q.x, q.z) >= PITCH.boundary) overRope = { t: q.t, inAir: false, x: q.x, z: q.z };
    }
    const end = samples[samples.length - 1];
    c.flight = { samples, firstLanding: firstLanding || { t: 0, x: samples[0].x, z: samples[0].z, dist: 0 }, overRope, end, distance: Math.hypot(end.x, end.z) };
    phase = "field";
    c.contactAbs = c.releaseAt + K.t;
    const wide = isWide(c);
    c.byes = { extra: c.noBall ? "noball" : wide ? "wide" : c.padded ? "legbye" : "bye" };
    if (wide) umpireSignal("umpire_wide");
    /* the keeper has just gone past it: the others chase */
    const field = fielders.map((e, i) => (i === 0 ? { x: 1e4, z: 1e4, role: e.role } : { x: e.pos.x, z: e.pos.z, role: e.role }));
    c.field = field;
    c.fielding = playOut(c.flight, field, rng, userBatting() ? CPU_SKILL[level] : 0.6, { noCatch: true });
    planFielders(c, now);
    if (!userBatting() && c.fielding.kind === "fielded") {
      const inn = match.current;
      const need = inn.target != null ? inn.target - inn.runs : 99;
      c.runner.target = Math.min(need > 0 ? 3 : 0, chooseRuns(c.fielding, field, rng.range(-0.2, 0.2)));
    }
    if (c.fielding.kind === "boundary") c.swell = audio.boundary(c.fielding.t);
    else audio.crowd("ooh");
    emit("byes", { wide, boundary: c.fielding.kind === "boundary" });
    showRunPrompt();
    return true;
  }

  function startField(c, now) {
    cancelKeeper(c);
    phase = "field";
    c.contactAbs = c.releaseAt + c.plan.t;
    const r = c.result;
    audio[r.kind === "hit" ? "bat" : "edge"](r.quality || 0.5);
    /* weight on contact: time all but stops for an instant and the camera takes the
       jolt; a solid block gets a shorter, firmer one, a middled drive the most */
    if (r.kind === "hit" && (r.quality || 0) > 0.35 && !settings.reduceMotion) {
      const q = r.quality, def = r.shot === "defend";
      hitStopUntil = performance.now() + (def ? 35 + 25 * q : 45 + 75 * q);
      cam.shake = def ? 0.03 + 0.03 * q : 0.05 + 0.11 * q;
    }
    const field = fielders.map((e) => ({ x: e.pos.x, z: e.pos.z, role: e.role }));
    const skill = userBatting() ? CPU_SKILL[level] : 0.6;
    c.field = field;
    c.fielding = playOut(r.flight, field, rng, skill);
    const F = c.fielding;
    if (prefs.camFollow && (r.flight.distance > 9 || F.kind !== "fielded" || F.t > 1.2)) later(0.2, () => { if (ballCtx === c) { cam.mode = "follow"; cam.snap = true; } });
    planFielders(c, now);
    if (F.dropped) {
      emit("dropped", { fielder: fielders[F.fielder] && fielders[F.fielder].name });
      if (F.dropT != null) later(F.dropT + 0.1, () => { if (ballCtx === c) audio.crowd("groan"); });
    }
    if (F.fumble) emit("misfield", { fielder: fielders[F.fielder] && fielders[F.fielder].name });
    if (!userBatting() && F.kind === "fielded") {
      const inn = match.current;
      const need = inn.target != null ? inn.target - inn.runs : 99;
      const left = match.ballsIn(inn) - inn.legal;
      const risk = rng.range(-0.35, 0.15) + (need / Math.max(1, left) > 1.6 ? 0.35 : 0);
      c.runner.target = Math.min(need > 0 ? 4 : 0, chooseRuns(F, field, risk));
    }
    emit("contact", { shot: (c.strokeInfo && c.strokeInfo.label) || r.shot, angle: r.angle, kind: r.kind, outcome: F.kind, six: !!F.six,
      predictedRuns: F.kind === "fielded" ? (userBatting() ? chooseRuns(F, field, 0) : c.runner.target) : 0 });
    if (commentary) {
      const notOut = c.freeHit || c.noBall;
      const catcher = F.kind === "caught" ? fielders[F.fielder] : null;
      const apex = F.kind === "caught" ? Math.max(...r.flight.samples.filter((q) => q.t <= F.t).map((q) => q.y)) : 0;
      if (F.kind === "boundary") later(0.25, () => sayNow(c, F.six ? "6" : "4"));
      else if (F.kind === "caught" && !notOut && catcher.role === "keeper") later(F.t + 0.05, () => sayNow(c, "catch-keeper"));
      /* "High in the air ... He's got it" lands 4.3 s in: start it so the words meet the catch */
      else if (F.kind === "caught" && !notOut && apex > 11 && F.t >= 3.0) later(Math.max(0.15, F.t - 4.4), () => sayNow(c, "catch-high"));
      else if (F.kind === "caught") later(Math.min(0.6, F.t * 0.5), () => sayNow(c, notOut ? "0" : "catch"));
      else if (!userBatting()) later(0.3, () => sayNow(c, c.runner.target ? (c.runner.target <= 3 ? String(c.runner.target) : null) : "0"));
      /* your own batting: the call comes when you call the run, or a dot
         ball when the fielder gathers it and nobody has moved */
      else later(Math.max(0.4, F.collect), () => { if (!c.runner.target && !c.outcome) sayNow(c, "0"); });
      /* the two-voice moments: they take over from the ball call */
      if (F.dropped && F.dropT != null && momentOk("dropped", 12)) later(F.dropT + 0.05, () => sayNow(c, "dropped"));
      else if (r.edge === "inside" && F.kind !== "caught" && momentOk("inside-edge", 18)) later(0.35, () => sayNow(c, "inside-edge"));
      else if (r.edge === "outside" && F.kind !== "caught" && (F.kind === "boundary" || (F.kind === "fielded" && chooseRuns(F, field, 0) >= 2))
        && momentOk("outside-edge", 18)) later(0.45, () => sayNow(c, "outside-edge"));
    }
    /* it is going to the rope: the crowd builds with it, peaking as it gets there */
    if (F.kind === "boundary") c.swell = audio.boundary(F.t, { six: !!F.six });
    showRunPrompt();
  }

  function planFielders(c, now) {
    const F = c.fielding, t0 = c.contactAbs;
    const keeper = fielders[0], bowlerE = fielders[fielders.length - 1];
    /* the keeper who has just dived (or jumped) for it and missed gets up first */
    const keeperDown = c.byes && keeper.timed ? keeper.timed.at + 1.0 : null;
    if (keeperDown) keeper.timed.until = keeperDown;
    else if (keeper) { keeper.timed = null; }
    fielders.forEach((e) => { e.override = e.role === "bowler" ? false : e.override; if (!(e === keeper && keeperDown)) e.catchPose = null; });
    if (F.kind === "caught") {
      const e = fielders[F.fielder];
      e.override = true;
      /* the clip by the height of the ball: a dive for a low one, hands up for a high one */
      const cordon = e.role === "keeper" || /slip|gully/.test(e.id);
      const dive = e.role !== "keeper" && (F.at.y < 0.55 || (F.dive && F.at.y < 1.5));
      const keeperDive = e.role === "keeper" && F.dive && F.at.y < 1.2 && hasClip("keeper_dive");
      const name = keeperDive ? "keeper_dive" : dive ? "dive_left" : cordon && F.at.y < 1.3 ? "keeper_take" : F.at.y < 0.85 && hasClip("catch_low") ? "catch_low" : "catch_high";
      const pose = catchPose(F, flightOf(c).samples, name, { dive_left: 0.6, keeper_dive: 0.4, keeper_take: 0.4, catch_high: 0.467, catch_low: 0.4 }[name], e.pos);
      F.handRest = pose.rest;
      const at = t0 + F.t - pose.frame;
      /* run there and arrive as the clip starts; the clip plays on the spot */
      const go = t0 + 0.28;
      e.move = { from: e.pos.clone(), to: pose.root, t0: Math.min(go, at - 0.05), t1: Math.max(at, Math.min(go, at - 0.05) + 0.05) };
      e.timed = { name, at };
      e.catchPose = { root: pose.root, yaw: pose.yaw, turn: Math.min(0.2, pose.frame * 0.6), startYaw: null, lift: pose.lift, catchAt: t0 + F.t, mirror: !!pose.mirror };
      e.face = () => ({ x: pose.root.x + Math.sin(pose.yaw) * 5, z: pose.root.z + Math.cos(pose.yaw) * 5 });
      return;
    }
    if (F.kind === "boundary") {
      /* the nearest fielders chase it to the rope */
      const end = flightOf(c).overRope;
      const near = fielders.map((e, i) => ({ e, d: Math.hypot(e.pos.x - end.x, e.pos.z - end.z), i })).filter((o) => o.e.role === "fielder").sort((a, b) => a.d - b.d)[0];
      if (near) {
        const e = near.e;
        const dir = new THREE.Vector3(end.x - e.pos.x, 0, end.z - e.pos.z);
        const run = Math.min(dir.length(), 6.4 * F.t);
        e.move = { from: e.pos.clone(), to: e.pos.clone().add(dir.normalize().multiplyScalar(run)), t0: t0 + 0.28, t1: t0 + 0.28 + run / 6.4 };
      }
      return;
    }
    /* fielded: the chaser runs to the ball, picks up and throws */
    const e = fielders[F.fielder];
    e.override = true;
    /* a long chase in the deep that only just gets there: he slides to stop it.
       The slide carries him on, so he runs to a spot short of the ball (where
       the clip's hand meets it) and is still sprinting as the clip starts */
    const run = Math.hypot(F.at.x - e.pos.x, F.at.z - e.pos.z);
    const slide = !F.fumble && F.collect - F.arrive < 0.12 && run > 9 && Math.hypot(F.at.x, F.at.z) > PITCH.boundary - 22 &&
      hasClip("slide_throw") && poseProbe && rng() < 0.7;
    if (slide) {
      const yaw = Math.atan2(F.at.x - e.pos.x, F.at.z - e.pos.z);
      const hand = handOffset("slide_throw", 0.4).clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const to = new THREE.Vector3(F.at.x - hand.x, 0, F.at.z - hand.z);
      const at = t0 + F.collect - 0.4;
      e.move = { from: e.pos.clone(), to, t0: t0 + 0.28, t1: Math.max(t0 + 0.4, at) };
      e.timed = { name: "slide_throw", at: Math.max(t0 + 0.4, at) };
    } else {
      /* he gets in line facing the ball as it comes, so the clip's hand is where
         the ball arrives (before, his feet were on the ball's line and it was
         pulled across into his hand) */
      const vel = F.vel && Math.hypot(F.vel.x, F.vel.z) > 0.6 ? F.vel : null;
      const yaw = vel ? Math.atan2(-vel.x, -vel.z) : Math.atan2(F.at.x - e.pos.x, F.at.z - e.pos.z);
      const hand = poseProbe ? handOffset("pickup_throw", 0.4).clone().applyAxisAngle(V3(0, 1, 0), yaw) : V3(0, 0, 0);
      const to = new THREE.Vector3(F.at.x - hand.x, 0, F.at.z - hand.z);
      e.move = { from: e.pos.clone(), to, t0: t0 + 0.28, t1: t0 + Math.max(0.3, Math.min(F.arrive, F.collect - 0.42)) };
      e.timed = { name: "pickup_throw", at: t0 + F.collect - 0.4 };
      e.pickYaw = yaw;
    }
    /* into the pickup he faces the ball; once it is in his hand, where it is going */
    e.face = () => {
      if (c.throwInfo) return { x: 0, z: ENDS[c.throwInfo.end].stumps };
      if (e.pickYaw != null && clock.game < t0 + F.collect) return { x: e.pos.x + Math.sin(e.pickYaw) * 5, z: e.pos.z + Math.cos(e.pickYaw) * 5 };
      const end = throwEnd(F, c.field, c.runner.p, c.runner.target, clock.game - t0);
      return { x: 0, z: ENDS[end].stumps };
    };
    /* the keeper comes up to the stumps, the bowler goes to his */
    if (keeper !== e) {
      const up = Math.max(t0 + 0.2, keeperDown || 0);
      keeper.move = { from: keeper.pos.clone(), to: new THREE.Vector3(0.05, 0, -0.55), t0: up, t1: up + keeper.pos.distanceTo(new THREE.Vector3(0.05, 0, -0.55)) / 5.5 };
      keeper.face = () => ({ x: F.at.x, z: F.at.z });
    }
    if (bowlerE !== e) {
      bowlerE.override = true;
      /* from where his body is: in the follow-through the root is back at
         the crease while the clip has carried him metres on (he jumped) */
      const hips = bowlerW.player.bones.hips.getWorldPosition(new THREE.Vector3());
      bowlerE.pos.set(hips.x, 0, hips.z);
      /* and straight out of the delivery clip: a cross-fade would blend in a
         pose whose root is now metres away, and his body hitched for a frame */
      bowlerE.action = bowlerE.player.play("field_idle", { fade: 0 });
      bowlerE.clip = "field_idle";
      /* to his stumps, on the side away from where the batters ground their
         bats (round the wicket that side swaps), or he ran into the non-striker */
      const spot = new THREE.Vector3(-0.55 * sideSign(), 0, PITCH.length + 0.55);
      bowlerE.move = { from: bowlerE.pos.clone(), to: spot, t0: now + 0.3, t1: now + 0.3 + bowlerE.pos.distanceTo(spot) / 5 };
      bowlerE.face = () => ({ x: F.at.x, z: F.at.z });
    }
  }

  function updateField(c, now) {
    const F = c.fielding, t = now - c.contactAbs;
    const r = c.runner;
    /* the batters run */
    if (now >= c.contactAbs + RUN_DELAY && !c.outcome) {
      const dt = clockDt;
      /* the dive is his own call: a throw coming in to the end he is running
         for, and he will not make his ground walking it in, he throws himself
         at the crease (that run is the last) */
      autoDive(c, now);
      /* a dive goes down once he is near enough, and carries him in quicker */
      if (c.dive && c.dive.at == null && Math.abs(r.target - r.p) <= DIVE_FROM) c.dive.at = now;
      const rate = (c.dive && c.dive.at != null ? 1.35 : 1) / RUN_TIME;
      if (r.p < r.target) r.p = Math.min(r.target, r.p + dt * rate);
      else if (r.p > r.target) r.p = Math.max(r.target, r.p - dt * rate);
    }
    if (F.kind === "caught") {
      if (t >= F.t && !c.outcome) {
        const catcher = fielders[F.fielder];
        const out = !c.freeHit && !c.noBall;
        audio.crowd(out ? "wicket" : "groan");
        if (out) umpireSignal("umpire_out");
        finish(c, { runs: 0, wicket: out ? { how: "caught", index: c.strikerIdx, fielder: catcher.name } : null, extra: c.noBall ? "noball" : null },
          out ? "Caught" : "Not out", out ? `${catcher.name} takes it${F.dive ? " diving" : ""}` : "Caught off a free hit", out, 1.0);
      }
      return;
    }
    if (F.kind === "boundary") {
      if (t >= F.t && !c.outcome) {
        /* it is over the rope: the batters pull up where they are; the
           boundary is what counts, not the runs they had started */
        r.target = r.p;
        if (c.byes) {
          /* past the keeper to the rope: four of whatever they are */
          const x = c.byes.extra;
          umpireSignal(x === "wide" ? "umpire_wide" : x === "legbye" ? "umpire_legbye" : "umpire_bye");
          later(1.6, () => umpireSignal("umpire_four"));
          finish(c, { runs: 0, boundary: 4, extra: x }, x === "wide" ? "Five wides" : x === "legbye" ? "Four leg byes" : x === "noball" ? "No ball" : "Four byes",
            x === "noball" ? "And four byes" : "Past the keeper to the rope", false, 0.8);
          showRunPrompt();
          return;
        }
        const six = F.six;
        if (!c.swell) audio.crowd(six ? "six" : "four");
        crowdCheer(six ? 1 : 0.75, "bat");
        /* the umpire signals it (the clips were there, nothing played them) */
        umpireSignal(six ? "umpire_six" : "umpire_four");
        finish(c, { runs: 0, boundary: six ? 6 : 4, extra: c.noBall ? "noball" : null }, six ? "Six" : "Four", gradeText(c.result.grade), false, 0.8);
      }
      showRunPrompt();
      return;
    }
    /* fielded: throw when the pickup clip lets go */
    if (!c.throwInfo && t >= F.release) {
      const end = throwEnd(F, c.field, r.p, r.target, t);
      const info = ballAtEnd(F, c.field, end);
      const from = new THREE.Vector3();
      fielders[F.fielder].player.bones.prop_R.getWorldPosition(from);
      c.throwInfo = { end, from, releaseAbs: now, arriveAbs: c.contactAbs + info.t, done: false };
      /* the man at that end takes it over the stumps: gloves up to meet the
         throw (before, it arrived in the keeper's hand while he stood with
         his arms down) */
      const thrower = fielders[F.fielder];
      const recv = end === "A" ? fielders[0] : fielders[fielders.length - 1];
      if (recv && recv !== thrower) {
        /* the ball comes in just behind the stumps (see the throw's flight):
           he stands half a metre beyond that on the line of the throw, so it
           reaches his gloves, and the take is timed to it */
        const endZ = ENDS[end].stumps, ballAt = { x: 0, z: endZ + (end === "A" ? -0.3 : 0.3) };
        const away = new THREE.Vector3(ballAt.x - from.x, 0, ballAt.z - from.z).normalize();
        const spot = new THREE.Vector3(ballAt.x + away.x * 0.45, 0, ballAt.z + away.z * 0.45);
        const meet = c.throwInfo.arriveAbs - 0.22;
        recv.override = true;
        recv.catchPose = null;
        recv.move = { from: recv.pos.clone(), to: spot, t0: now, t1: Math.max(now + 0.15, Math.min(meet - 0.45, now + recv.pos.distanceTo(spot) / 4)) };
        /* a run on: he takes it and whips the bails off in one movement (the gloves
           reach the stumps as the ball does); otherwise he just takes it */
        const onRun = r.target > r.p + 1e-6 || r.p - Math.floor(r.p) > 1e-6;
        recv.timed = { name: onRun && hasClip("take_break") ? "take_break" : "keeper_take", at: Math.max(recv.move.t1, meet - 0.4) };
        recv.face = () => ({ x: from.x, z: from.z });
      }
    }
    if (c.throwInfo && !c.throwInfo.done && now >= c.throwInfo.arriveAbs) {
      c.throwInfo.done = true;
      const end = c.throwInfo.end;
      const running = r.p - Math.floor(r.p) > 1e-6;
      const near = running ? runOutMargin(r.p, end, diveReach(c, now)) : null;
      if (near && near.margin < REFER_MARGIN) {
        /* the bails come off; short (or too close to call) is out or goes upstairs */
        audio.stumps();
        /* the gloves (or the bowler's hand) go through the top the way the throw came */
        breakStumps(end, 0, 0.5, { dir: { x: -c.throwInfo.from.x, z: ENDS[end].stumps - c.throwInfo.from.z } });
        tape.mark("break", now);
        const index = near.who === "A" ? c.strikerIdx : c.nonStrikerIdx;
        r.target = r.p;                                   /* everyone stops */
        runOutFlow(c, { kind: "runout", end, index, truth: runOutTruth(near.margin, "runout"), fielder: fielders[F.fielder].name,
          referral: Math.abs(near.margin) < REFER_MARGIN, extra: extraOf(c) });
        return;
      }
      if (running && !c.overthrow && rng() < OVERTHROW_CHANCE) { startOverthrow(c, now, end); return; }
      c.ballBack = true;
    }
    if (c.overthrow && c.overthrow.four && !c.outcome && now >= c.overthrow.t0 + c.overthrow.dur) {
      const done = Math.ceil(r.p - 1e-6);
      r.target = r.p;
      umpireSignal("umpire_four");
      finish(c, { runs: done + 4, extra: extraOf(c) }, `${done + 4} runs`, "Four overthrows", false, 0.3);
      return;
    }
    if (c.ballBack && !c.outcome && Math.abs(r.p - r.target) < 1e-6) {
      const runs = Math.round(r.p);
      if (c.byes) {
        const x = c.byes.extra;
        if (x === "wide") umpireSignal("umpire_wide"); else if (runs) umpireSignal(x === "legbye" ? "umpire_legbye" : "umpire_bye");
        const word = x === "wide" ? (runs ? `${runs + 1} wides` : "Wide") : x === "noball" ? "No ball" : runs ? `${runs} ${x === "legbye" ? "leg bye" : "bye"}${runs > 1 ? "s" : ""}` : "Dot ball";
        finish(c, { runs, extra: x }, word, runs ? "They ran while it was chased" : "Past the keeper", false, 0.3);
        return;
      }
      finish(c, { runs, extra: c.noBall ? "noball" : null }, runs === 0 ? (c.result.shot === "defend" ? "Defended" : "Dot ball") : runs === 1 ? "1 run" : `${runs} runs`,
        c.fielding.fumble ? "Misfield" : c.fielding.dropped ? "Dropped catch" : gradeText(c.result.grade), false, 0.3);
    }
    showRunPrompt();
  }

  function gradeText(grade) {
    return { perfect: "Perfect timing", good: "Good timing", early: "Slightly early", late: "Slightly late" }[grade] || "";
  }

  /* the ball is dead: score it */
  function finish(c, event, label, detail, out, delay) {
    if (c.outcome) return;
    c.outcome = event;
    c.outcomeAt = clock.game;
    noteZone(c, event);
    later(delay, () => {
      if (ballCtx !== c) return;
      showCallout(label, detail, out ? "is-out" : (event.boundary ? "is-boundary" : ""));
      if (c.press && userBatting()) showTiming(c.result);
      $("run").hidden = true;
      ballsBowled += 1;
      if (commentary && !c.said) sayNow(c, commentaryFor(event, c));
      const innBefore = match.current;
      const before = innBefore.batters.map((b) => b.runs);
      const bowlerBefore = innBefore.bowler;
      const strikerBefore = innBefore.batters[c.strikerIdx];
      /* any wicket the moment itself did not cheer (bowled, caught, run out...) */
      if (event.wicket && clock.game - lastCheerAt > 2) crowdCheer(1, innBefore.bowl);
      const res = match.ball(event);
      if (res.matchEnd) { saveLog = null; clearSavedMatch(); } else logBall(event);
      emit("ballDone", { event, res, ctx: c });
      if (event.boundary) emit("boundary", { runs: event.boundary, batter: strikerBefore });
      if (event.extra) emit("extra", { type: event.extra, runs: event.runs || 0 });
      if (event.wicket) emit("wicket", { how: event.wicket.how, batter: innBefore.batters[event.wicket.index], bowler: bowlerBefore, fielder: event.wicket.fielder });
      innBefore.batters.forEach((b, i) => {
        for (let m = 50; m <= b.runs; m += 50) if (before[i] < m) { emit("milestone", { batter: b, runs: m }); audio.crowd("milestone"); crowdCheer(m >= 100 ? 1 : 0.85, innBefore.bat); }
      });
      if (res.overEnd) emit("overEnd", { over: innBefore.legal / 6, runRate: innBefore.runs / Math.max(1, innBefore.legal / 6),
        requiredRate: innBefore.target != null ? (innBefore.target - innBefore.runs) / Math.max(1 / 6, (match.ballsIn(innBefore) - innBefore.legal) / 6) : null });
      if (res.inningsEnd) emit("inningsEnd", { finished: innBefore });
      if (res.matchEnd) emit("matchEnd", { result: match.result });
      else if (event.wicket && !res.inningsEnd && !(innBefore.bat === USER && canPickBatters())) emit("batterIn", { batter: match.current.batters[match.current.next - 1], chasing: match.current.target != null, afterWicket: true });
      if (event.wicket) {
        /* the new batter takes the dismissed batter's model */
        const model = modelOf.get(event.wicket.index);
        modelOf.delete(event.wicket.index);
        const inn = res.inningsEnd ? null : match.current;
        if (inn) {
          const fresh = [inn.striker, inn.nonStriker].find((i) => !modelOf.has(i));
          if (fresh != null) { modelOf.set(fresh, model); pendingWalkIn = fresh; if (inn.bat === USER && canPickBatters()) pickNext = fresh; else queueIntro({ index: fresh }); }
        }
      }
      updateScore(res.inningsEnd ? match.innings[match.innings.length - (res.matchEnd ? 1 : 2)] : match.current);
      applyClock();
      phase = "dead";
      lastBall = c;
      /* Settings: celebrations and the end-of-over card can be skipped */
      const slides = quick ? scenesFor(event, res, innBefore, before, bowlerBefore, c).filter((sl) => {
        const over = sl.shot && sl.shot.kind === "wide";
        return over ? !prefs.skipOverCards : !prefs.skipCelebrations;
      }) : [];
      later(slides.length ? 1.6 : 2.4, () => {
        if (!slides.length) { afterBall(res); return; }
        /* no hold on the last shot: a commentary moment still running plays over a replay (afterBall) */
        cutscenes.play(slides).then(() => { if (!destroyed) afterBall(res); });
      });
    });
  }


  /* ---------- appeals, reviews and replays (game/umpiring.js, game/replay.js) ----------
     An appeal: the bowler goes up, the umpire in the middle decides, the side
     the decision went against may review (one per innings, kept when it wins
     or on umpire's call). A review or a close run out goes to the third umpire,
     who is never seen: the replay runs (ball tracking, the edge trace, the
     crease) while Richard and Daniel talk, then the umpire in the middle gives
     the decision on camera with the stadium screens showing it. Every clip
     plays in full; Skip cuts the wait. */
  let replayView = null;          /* { from, to, speed, t0, cam } while a replay is on */
  let skipFlag = false;
  let drsAnswer = null;
  const drinksDone = new Set();
  const momentLast = new Map();   /* slug -> ball number it last played */
  const trackGroup = new THREE.Group();
  scene.add(trackGroup);
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  /* Skip on this ball: the review hurries to its end and play goes on */
  const skipping = () => skipFlag || !!(ballCtx && ballCtx.rushed);
  function say(slug) {
    if (!commentary || !commentary.has(slug)) return false;
    if (ballCtx && ballCtx.rushed && ["event", "decision", "break"].includes(commentary.info(slug).category)) return false;
    if (ballCtx) ballCtx.said = slug;
    return commentary.say(slug) !== false;
  }
  /* a two-voice moment, but not the same one again too soon */
  function momentOk(slug, gapBalls) {
    if (!commentary || !commentary.has(slug)) return false;
    const last = momentLast.get(slug);
    if (last != null && ballsBowled - last < gapBalls) return false;
    momentLast.set(slug, ballsBowled);
    return true;
  }
  /* waits on the game clock (they stop while paused); Skip ends them */
  function wait(seconds, skippable = true) {
    return new Promise((resolve) => {
      const end = clock.game + seconds;
      const tick = () => (destroyed || (skippable && skipping()) || clock.game >= end - 1e-6 ? resolve() : later(0.1, tick));
      tick();
    });
  }
  /* until the moment clip playing has finished (full audio), at least minSeconds */
  function hold(minSeconds) {
    const quiet = new Promise((resolve) => {
      const t0 = clock.game;
      const tick = () => (destroyed || !commentary || !commentary.holding || skipping() || clock.game - t0 > 45 ? resolve() : later(0.15, tick));
      tick();
    });
    return Promise.all([quiet, wait(minSeconds)]);
  }
  /* something cinematic is on screen that Skip should end */
  function sceneOn() {
    const tossTalk = phase === "toss" && $("tossCall").hidden && $("tossDecide").hidden;
    return !!(tossTalk || walkIn || (cutscenes && cutscenes.open) || replayView || !$("tv").hidden || !$("verdict").hidden || !$("cine").hidden);
  }
  /* Skip from the keyboard or pad: end the scene and let play go straight on
     (the commentary fades instead of holding the next ball) */
  function skipScene() {
    /* the new batter's walk out: Skip puts him on his mark */
    if (walkIn && phase === "setup") { walkIn.t0 = clock.game - 1; walkIn.t1 = clock.game; return; }
    if (!$("cine").hidden || phase === "toss") { if (commentary) commentary.skip(); return; }     /* the match intro, the toss lines */
    if (cutscenes.open) {
      cutscenes.skip();
      if (ballCtx) ballCtx.rushed = true;
      if (commentary && commentary.holding) commentary.fade(1.2);
      return;
    }
    skipNow();
  }
  function skipNow() {
    skipFlag = true;
    if (ballCtx) ballCtx.rushed = true;
    if (commentary) commentary.fade(1.2);
  }
  function answerReview(yes) { if (drsAnswer) drsAnswer(yes); }

  /* the user's side: review or accept, ten seconds to decide */
  function askReview(left, sub) {
    return new Promise((resolve) => {
      const box = $("drs"), TIME = 10, t0 = clock.game;
      $("drsKicker").textContent = `${teams[USER].name} · ${left} review${left === 1 ? "" : "s"} left`;
      $("drsTitle").textContent = "Review the decision?";
      $("drsSub").textContent = sub;
      box.hidden = false;
      box.querySelector("button").focus();
      let done = false;
      const close = (yes) => {
        if (done) return;
        done = true; drsAnswer = null; box.hidden = true;
        resolve(yes);
      };
      drsAnswer = close;
      const tick = () => {
        if (done) return;
        const k = (clock.game - t0) / TIME;
        $("drsBar").style.transform = `scaleX(${Math.max(0, 1 - k)})`;
        if (k >= 1 || destroyed) close(false); else later(0.1, tick);
      };
      tick();
    });
  }

  /* low, in front of the stumps, and the legs are in the way */
  function padHit(c) {
    const r = c.result, d = c.delivery;
    /* a leave counts too: padding up to a straight one is the classic lbw */
    if (!r || (r.kind !== "bowled" && r.kind !== "beaten" && r.kind !== "leave") || r.stranded || r.edge || c.freeHit || c.noBall || isWide(c)) return null;
    const padZ = (c.plan.front ? 1.0 : 0.42) + STANCE_SHIFT;
    const t = timeAtZ(d.samples, padZ);
    const p = sampleAt(d.samples, t);
    /* where his pads are: in his own frame (off side -x), moved with him
       if he has shuffled across the crease */
    const H = strikerHand();
    const px = (p.x - (c.guard != null ? c.guard : guardMetres())) * H;
    if (p.z > padZ + 0.3 || p.y > 0.62 || px < -0.34 || px > 0.26) return null;
    if (rng() >= (r.kind === "bowled" ? 0.5 : 0.35)) return null;
    return { t, at: { x: p.x, y: p.y, z: p.z } };
  }

  /* a throw at the stumps misses with nobody backing up */
  function startOverthrow(c, now, end) {
    const th = c.throwInfo, endZ = ENDS[end].stumps;
    const dx = -th.from.x, dz = endZ - th.from.z, len = Math.hypot(dx, dz) || 1;
    const dist = rng.range(12, 48);
    const from = { x: 0, z: endZ };
    let to = { x: (dx / len) * dist, z: endZ + (dz / len) * dist };
    const rad = Math.hypot(to.x, to.z), four = rad >= PITCH.boundary - 1;
    if (four) { const k = (PITCH.boundary + 1) / rad; to = { x: to.x * k, z: to.z * k }; }
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    c.overthrow = { t0: now, from, to, dur: Math.max(0.8, d / 16), four };
    const r = c.runner;
    if (!userBatting()) r.target = Math.min(6, Math.ceil(r.p - 1e-6) + (d > 25 ? 2 : 1));
    if (!four) {
      /* the nearest fielder chases it down and sends it back */
      const near = fielders.filter((e) => e.role === "fielder").map((e) => ({ e, d: Math.hypot(e.pos.x - to.x, e.pos.z - to.z) })).sort((a, b) => a.d - b.d)[0];
      let back = c.overthrow.dur + 1.6;
      if (near) {
        const e = near.e, tt = near.d / 6.4;
        e.override = true; e.timed = null; e.catchPose = null;
        e.move = { from: e.pos.clone(), to: V3(to.x, 0, to.z), t0: now + 0.3, t1: now + 0.3 + tt };
        back = Math.max(back, 0.3 + tt + 1.2);
      }
      later(back, () => { if (ballCtx === c && !c.outcome) c.ballBack = true; });
    }
    crowdCheer(0.5, "bat");
    if (momentOk("overthrow", 30)) sayNow(c, "overthrow");
    emit("overthrow", { four });
    showRunPrompt();
  }

  /* coming down the track: before the ball is let go */
  function advanceDown() {
    const c = ballCtx;
    if (!userBatting() || !c || c.advanced || c.press || (phase !== "runup" && phase !== "live")) return;
    if (c.delivery && clock.game - c.releaseAt > 0.1) return;
    c.advanced = true;
    c.advanceAt = clock.game;
  }

  /* a clip's cue point (seconds), from the catalogue */
  const cue = (slug, name) => ((commentary && commentary.info(slug).cues) || {})[name];
  /* until the clip playing reaches t seconds (or ends, is cut, or never starts:
     then after `fallback` seconds) */
  function atClip(slug, t, fallback = t) {
    return new Promise((resolve) => {
      const t0 = clock.game;
      const tick = () => {
        if (destroyed || skipping()) return resolve();
        const cur = commentary && commentary.current;
        if (cur && cur.slug === slug) { if (commentary.position() >= t) return resolve(); }
        else if (clock.game - t0 >= fallback) return resolve();
        later(0.05, tick);
      };
      tick();
    });
  }

  async function appealFlow(c, truth) {
    if (c.appeal) return;
    c.appeal = truth; c.appealAt = clock.game; c.said = "appeal";
    skipFlag = false;
    phase = "appeal";
    const inn = match.current, innIdx = match.innings.length - 1;
    const what = truth.kind === "lbw" ? "LBW" : "Caught behind";
    crowdCheer(0.6, "bowl");
    audio.crowd("appeal");
    if (commentary) commentary.hush();
    showCallout("Howzat?", what, "");
    emit("appeal", { kind: truth.kind });
    /* now and then the umpire sends a big shout upstairs himself */
    if (truth.verdict === "out" && rng() < 0.15 && commentary && commentary.has("umpire-referral-out")) {
      await selfReferral(c, truth, what);
      if (!destroyed && ballCtx === c) settleAppeal(c, truth, true);
      return;
    }
    let out = onField(truth, rng);
    const team = out ? inn.bat : inn.bowl;
    const left = reviews.left(innIdx, team);
    const ifReviewed = reviewResult(out, truth);
    /* the story clip that tells this review from the decision to the answer:
       it starts with the decision and holds while the side makes up its mind */
    let story = null;
    if (left > 0) story = out ? (ifReviewed.out ? "batter-review-out" : "batter-review-overturned") : ifReviewed.out ? "fielding-review-overturned" : null;
    if (story && !(commentary && commentary.has(story))) story = null;
    if (story && !out) {
      /* "Huge appeal. The umpire says not out ..." from the shout itself */
      say(story);
      await atClip(story, cue(story, "notOut") ?? 2, 2);
    } else await wait(1.7, false);
    if (destroyed || ballCtx !== c) return;
    umpireSignal(out ? "umpire_out" : "umpire_not_out");
    showCallout(out ? "Out" : "Not out", out ? `${what} · on-field decision` : `${what} appeal turned down`, out ? "is-out" : "");
    if (story && out) say(story);                  /* "The finger is up ..." */
    let review = false;
    if (left > 0) {
      if (story) await atClip(story, cue(story, "pause") ?? 2, 2.5);
      /* the commentary holds while the decision to review is made */
      if (commentary && commentary.speaking) commentary.pause(true);
      if (team === USER) review = await askReview(left, out ? `Given out · ${what}` : `${what} appeal turned down`);
      else {
        await wait(1.6, false);
        review = cpuWantsReview({ truth, onFieldOut: out, reviewing: team === inn.bat ? "batting" : "fielding", rng, skill: CPU_SKILL[level], left });
      }
      if (destroyed || ballCtx !== c) { if (commentary) commentary.pause(false); return; }
      if (!review || !story) { if (commentary) { commentary.skip(); commentary.pause(false); } }
      else if (commentary) commentary.pause(false);      /* "... signals for a review" */
    }
    if (review) {
      const res = story ? await storyReview(c, truth, story, { onFieldOut: out, team, what }) : await reviewFlow(c, truth, { onFieldOut: out, team, what });
      reviews.use(innIdx, team, res.kept);
      out = res.out;
    } else if (left > 0) {
      /* they let it go: "No review from the batter ..." / "... from the fielding side" */
      say(team === inn.bat ? "review-declined-batting" : "review-declined-fielding");
      await hold(1.5);
    } else if (out) {
      await decisionShot(true, what, { clip: "decision-out" });
    } else {
      await turnedDown(c, truth);
    }
    if (destroyed || ballCtx !== c) return;
    settleAppeal(c, truth, out);
  }
  function settleAppeal(c, truth, out) {
    if (out) {
      finish(c, { runs: 0, wicket: { how: truth.kind === "lbw" ? "lbw" : "caught", index: c.strikerIdx, fielder: truth.kind === "caught" ? fielders[0].name : undefined } },
        truth.kind === "lbw" ? "LBW" : "Caught behind", truth.kind === "lbw" ? "Trapped in front" : `${fielders[0].name} takes it`, true, 0);
    } else {
      finish(c, { runs: 0 }, "Not out", truth.kind === "lbw" ? "Struck on the pad" : "No edge", false, 0);
    }
  }

  /* a review told by one story clip: the replay and evidence run under it and
     the umpire gives the answer as the clip speaks it */
  async function storyReview(c, truth, story, { onFieldOut, team, what }) {
    phase = "review";
    skipFlag = false;
    hideCallout();
    setScreens(SCREEN_PENDING(what));
    showTv(what, `${teams[team].name} review`);
    await wait(1.2);
    startReplay(c, truth);
    later(2.0, () => { if (replayView) revealEvidence(truth); });
    await atClip(story, (cue(story, "decision") ?? 12) - 0.5, 11);
    stopReplay();
    hideTv();
    const result = reviewResult(onFieldOut, truth);
    const sub = result.umpiresCall ? "Umpire's call" : result.overturned ? "Decision overturned" : "Original decision stands";
    emit("reviewResult", { what, out: result.out, overturned: result.overturned, umpiresCall: result.umpiresCall });
    await decisionShot(result.out, what, { sub });          /* the story clip carries on to its end */
    return result;
  }

  /* the umpire is not sure and asks the third umpire himself (only the ones that are out) */
  async function selfReferral(c, truth, what) {
    const slug = "umpire-referral-out";
    say(slug);                                            /* "Oh, that's a massive appeal ..." */
    await atClip(slug, cue(slug, "upstairs") ?? 2.7, 2.7);
    if (destroyed || ballCtx !== c) return;
    phase = "review";
    hideCallout();
    umpireSignal("umpire_tv");
    setScreens(SCREEN_PENDING(what));
    showTv(what, "Umpire's referral");
    await wait(1.0);
    startReplay(c, truth);
    later(2.0, () => { if (replayView) revealEvidence(truth); });
    await atClip(slug, (cue(slug, "decision") ?? 15) - 0.4, 12);
    stopReplay();
    hideTv();
    emit("reviewResult", { what, out: true, overturned: false, umpiresCall: false });
    await decisionShot(true, what, { sub: what });
  }

  async function reviewFlow(c, truth, { onFieldOut = false, team = null, what, referral = false, end = "A" }) {
    phase = "review";
    skipFlag = false;
    hideCallout();
    umpireSignal("umpire_tv");
    setScreens(SCREEN_PENDING(what));
    showTv(what, referral ? "Umpire's referral" : `${teams[team].name} review`);
    if (!referral) say("appeal-review");
    await wait(1.8);
    startReplay(c, truth, end);
    await hold(referral ? 4 : 7);
    const pace = reviewPace(truth, rng);
    say(pace === "quick" ? "review-quick" : "review-long");
    revealEvidence(truth);
    await hold(pace === "quick" ? 5 : 8);
    stopReplay();
    hideTv();
    const result = referral ? { out: truth.verdict === "out", overturned: false, umpiresCall: false, kept: true } : reviewResult(onFieldOut, truth);
    const sub = result.umpiresCall ? "Umpire's call" : referral ? what : result.overturned ? "Decision overturned" : "Original decision stands";
    emit("reviewResult", { what, out: result.out, overturned: result.overturned, umpiresCall: result.umpiresCall });
    await decisionShot(result.out, what, { sub, clip: result.out ? "decision-out" : "decision-not-out" });
    return result;
  }

  /* the umpire in the middle gives it, then the big screen fills the rest of the clip */
  async function decisionShot(out, what, { sub = what, clip } = {}) {
    skipFlag = false;
    phase = "review";
    cam.mode = "umpire"; cam.snap = true;
    umpireSignal(out ? "umpire_out" : "umpire_not_out");
    setScreens(SCREEN_DECISION(out, sub));
    showVerdict(out, sub);
    if (clip) say(clip);
    if (ballCtx && ballCtx.rushed) {
      await wait(1.6, false);
      $("verdict").hidden = true; setScreens(null);
      cam.mode = "broadcast"; cam.snap = true;
      return;
    }
    crowdCheer(out ? 1 : 0.4, out ? "bowl" : "bat");
    audio.crowd(out ? "wicket" : "groan");
    later(3.4, () => { if (cam.mode === "umpire") { cam.mode = "screen"; cam.snap = true; } });
    await hold(5);
    $("verdict").hidden = true;
    setScreens(null);
    cam.mode = "broadcast"; cam.snap = true;
  }

  /* not out, no review: the replay of the shout, then the umpire shaking his head
     as the commentary gets there (about 14 s into the clip) */
  async function turnedDown(c, truth) {
    if (!momentOk("appeal-turned-down", 24)) { await wait(1.2, false); return; }
    skipFlag = false;
    phase = "review";
    hideCallout();
    say("appeal-turned-down");
    showTv(truth.kind === "lbw" ? "LBW appeal" : "Caught behind appeal", "Replay");
    startReplay(c, truth, "A", "side");
    await wait(13.6);
    stopReplay();
    hideTv();
    cam.mode = "umpire"; cam.snap = true;
    umpireSignal("umpire_not_out");
    await hold(3);
    cam.mode = "broadcast"; cam.snap = true;
  }

  async function runOutFlow(c, { kind, end, index, truth, fielder, referral, extra }) {
    if (c.appeal) return;
    c.appeal = truth; c.said = kind;
    skipFlag = false;
    if (commentary) commentary.hush();
    const name = match.current.batters[index].name;
    const what = kind === "stumped" ? "Stumping" : "Run out";
    const done = Math.floor(c.runner.p + 1e-6);
    await wait(1.0, false);          /* the tape keeps rolling past the bails coming off */
    if (destroyed || ballCtx !== c) return;
    phase = "review";
    let out = true;
    if (referral) {
      out = (await reviewFlow(c, truth, { referral: true, what, end })).out;
    } else {
      umpireSignal("umpire_out");
      crowdCheer(1, "bowl");
      audio.crowd("wicket");
      if (momentOk(kind, 1)) {
        say(kind);
        showTv(what, "Replay");
        startReplay(c, truth, end);
        await hold(5);
        stopReplay();
        hideTv();
      } else await wait(1.2, false);
    }
    if (destroyed || ballCtx !== c) return;
    const cm = Math.max(1, Math.round(Math.abs(truth.margin) * 100));
    if (out) {
      finish(c, { runs: kind === "stumped" ? 0 : done, wicket: { how: kind === "stumped" ? "stumped" : "run out", index, fielder }, extra },
        kind === "stumped" ? "Stumped" : "Run out", `${name} short by ${cm} cm`, true, 0);
    } else {
      const runs = kind === "stumped" ? 0 : Math.min(4, Math.ceil(c.runner.p - 1e-6));
      finish(c, { runs, extra }, "Not out", `${name} in by ${cm} cm`, false, 0);
    }
  }

  /* ---- replays ---- */
  function startReplay(c, truth, end = "A", style) {
    const rel = c.releaseAt, brk = tape.markAt("break") ?? clock.game;
    const kind = style || truth.kind;
    let from, to, speed, view;
    if (kind === "lbw") {
      from = rel - 0.3; to = rel + (c.pad ? c.pad.t : c.plan.t) + 0.35; speed = 0.35;
      view = { pos: V3(0.15, 2.4, PITCH.length + 6), look: V3(0, 0.45, 0.9), fov: 7.5 };
    } else if (kind === "caught") {
      from = rel + c.plan.t - 0.45; to = rel + c.plan.t + 0.35; speed = 0.2;
      view = { pos: V3(3.6, 1.15, 1.5), look: V3(0.3, 0.75, 0.8), fov: 26 };
    } else if (kind === "runout" || kind === "stumped") {
      const z = ENDS[end].crease;
      from = brk - (kind === "stumped" ? 1.3 : 1.9); to = brk + 0.5; speed = 0.3;
      view = { pos: V3(7.5, 0.95, z), look: V3(0, 0.35, z), fov: 22 };
    } else {
      from = rel - 0.4; to = rel + (c.pad ? c.pad.t : c.plan.t) + 0.8; speed = 0.45;
      view = { pos: V3(-11, 2.2, 8), look: V3(0.2, 0.6, 1.5), fov: 24 };
    }
    if (tape.first == null) return;
    from = Math.max(from, tape.first); to = Math.min(to, tape.last);
    if (to <= from + 0.05) return;
    tape.begin();
    hideCallout();
    replayView = { from, to, speed, t0: clock.game, cam: view };
    cam.mode = "replay"; cam.snap = true;
    if (!style && truth.kind === "lbw") drawTracking(c, truth);
  }
  /* the last ball again at half speed, the camera following the ball */
  let lastBall = null;
  function startHighlight(c) {
    if (prefs.skipReplays || !c || !c.delivery || tape.first == null) return false;
    const hit = c.fielding && c.contactAbs != null;
    const after = hit ? Math.min(4.5, (c.fielding.kind === "fielded" ? c.fielding.collect : c.fielding.t) + 0.8) : (c.pad ? c.pad.t : c.plan.t) + 0.8;
    const from = Math.max(tape.first, c.releaseAt - 0.6);
    const to = Math.min(tape.last, hit ? c.contactAbs + after : c.releaseAt + after);
    if (to <= from + 0.3) return false;
    tape.begin();
    hideCallout();
    replayView = { from, to, speed: hit ? 0.55 : 0.4, t0: clock.game, follow: hit,
      cam: hit ? { pos: V3(-16, 7.5, 2), look: V3(0, 1, 4), fov: 24 } : { pos: V3(-11, 2.2, 8), look: V3(0.2, 0.6, 1.5), fov: 24 } };
    cam.mode = "replay"; cam.snap = true;
    $("replayTag").hidden = false;
    return true;
  }
  function showReplay(now) {
    const v = replayView;
    if (!v) return;                                         /* stopped by a skip this frame */
    const len = (v.to - v.from) / v.speed + 1.2;           /* play, then hold the last frame */
    tape.show(Math.min(v.to, v.from + ((now - v.t0) % len) * v.speed));
    ball.trail.visible = false;
  }
  function stopReplay() {
    if (!replayView) return;
    replayView = null;
    $("replayTag").hidden = true;
    tape.end();
    clearTracking();
    cam.mode = "broadcast"; cam.snap = true;
  }
  /* ball tracking: the path to the pad in red, where it was going in blue,
     where it pitched and the stumps it would (or would not) have hit */
  function drawTracking(c, truth) {
    clearTracking();
    const s = c.delivery.samples, padT = c.pad ? c.pad.t : c.plan.t;
    const pts = s.filter((q, i) => q.t <= padT && i % 3 === 0).map((q) => V3(q.x, q.y, q.z));
    pts.push(V3(truth.impactAt.x, truth.impactAt.y, truth.impactAt.z));
    const proj = [pts[pts.length - 1], ...s.filter((q, i) => q.t > padT && q.z > -0.3 && i % 3 === 0).map((q) => V3(q.x, q.y, q.z))];
    const tube = (list, colour, opacity) => {
      if (list.length < 2) return;
      trackGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(list), 80, PITCH.ballRadius, 8),
        new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false })));
    };
    tube(pts, "#e8423f", 0.85);
    tube(proj, "#3aa0ff", 0.7);
    const tone = (v) => (v === "out" ? "#e8423f" : v === "umpiresCall" ? "#f2a33a" : "#3fbf6b");
    if (c.delivery.bounce) {
      const mark = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color: truth.pitching === "outsideLeg" ? "#e8423f" : "#3fbf6b", transparent: true, opacity: 0.9 }));
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(c.delivery.bounce.x, 0.012, c.delivery.bounce.z);
      trackGroup.add(mark);
    }
    const wv = truth.wickets === "hitting" ? "out" : truth.wickets;
    const zone = new THREE.Mesh(new THREE.BoxGeometry(PITCH.stumpHalfWidth * 2, PITCH.stumpHeight, 0.04),
      new THREE.MeshBasicMaterial({ color: tone(wv), transparent: true, opacity: 0.35, depthWrite: false }));
    zone.position.set(0, PITCH.stumpHeight / 2, 0);
    trackGroup.add(zone);
  }
  function clearTracking() {
    for (const o of [...trackGroup.children]) { trackGroup.remove(o); o.geometry.dispose(); o.material.dispose(); }
  }

  /* ---- the third umpire's panel and the verdict ---- */
  const LABEL = {
    pitching: { inLine: ["In line", "out"], outsideOff: ["Outside off", "out"], outsideLeg: ["Outside leg", "notOut"] },
    impact: { inLine: ["In line", "out"], outside: ["Outside", "notOut"], umpiresCall: ["Umpire's call", "umpiresCall"], noShot: ["Outside · no shot", "out"] },
    wickets: { hitting: ["Hitting", "out"], missing: ["Missing", "notOut"], umpiresCall: ["Umpire's call", "umpiresCall"] }
  };
  function showTv(title, by) {
    $("tvTitle").textContent = title;
    $("tvTeam").textContent = by;
    $("tvBody").innerHTML = "";
    $("tv").hidden = false;
    $("tv").querySelector("button").focus();
    /* Settings: replays and reviews go straight through, by the Skip path */
    if (by === "Replay" ? prefs.skipReplays : prefs.skipReviews) skipNow();
  }
  function hideTv() { $("tv").hidden = true; }
  function row(name, [text, tone]) {
    const el = document.createElement("div");
    el.className = "m-tv-row";
    el.dataset.v = tone;
    el.innerHTML = `<span>${name}</span><b>${text}</b>`;
    $("tvBody").append(el);
  }
  function revealEvidence(truth) {
    if (truth.kind === "lbw") {
      later(0.4, () => row("Pitching", LABEL.pitching[truth.pitching]));
      later(2.0, () => row("Impact", LABEL.impact[truth.impact]));
      later(3.6, () => row("Wickets", LABEL.wickets[truth.wickets]));
    } else if (truth.kind === "caught") {
      /* the edge-detection trace: a spike as the ball passes the bat */
      const pts = [];
      for (let i = 0; i <= 80; i++) {
        const near = Math.exp(-((i - 40) ** 2) / 6);
        const amp = 3 + rng() * 4 + near * truth.spike * 38;
        pts.push(`${i * 4},${50 + (i % 2 ? amp : -amp)}`);
      }
      later(0.4, () => {
        const el = document.createElement("div");
        el.className = "m-tv-trace";
        el.innerHTML = `<svg viewBox="0 0 320 100" aria-hidden="true"><line x1="160" y1="4" x2="160" y2="96"/><polyline points="${pts.join(" ")}"/></svg>`;
        $("tvBody").append(el);
      });
      later(2.4, () => row("Edge", truth.edge ? ["Spike as it passes the bat", "out"] : ["No spike", "notOut"]));
    } else {
      const cm = Math.max(1, Math.round(Math.abs(truth.margin) * 100));
      later(0.6, () => row("Crease", ["Checking the bat", "umpiresCall"]));
      later(2.6, () => row("Bat grounded", truth.margin >= 0 ? [`In by ${cm} cm`, "notOut"] : [`Short by ${cm} cm`, "out"]));
    }
  }
  function showVerdict(out, sub) {
    $("verdictWord").textContent = out ? "OUT" : "NOT OUT";
    $("verdictSub").textContent = sub;
    $("verdict").dataset.out = out ? "1" : "";
    $("verdict").hidden = false;
    $("verdict").querySelector("button").focus();
  }

  /* ---------- cutscenes (game/cutscenes.js) ---------- */
  /* The shots are the match itself: the camera goes in close on the players,
     who act it out (the bowler celebrates, the batter walks off, raises the bat). */
  const cutscenes = createCutscenes(ui, { onShot: (shot) => startShot(shot), onEnd: () => endShot(), reduceMotion: !!settings.reduceMotion });
  /* the on-screen Skip button hurries play on the same way as the keys */
  ui.querySelector(".cs-skip").addEventListener("click", () => { if (ballCtx) ballCtx.rushed = true; if (commentary && commentary.holding) commentary.fade(1.2); });
  let shotActor = null;          /* { player, root, walk: Vector3 per second } while a shot has someone acting */
  function startShot(shot) {
    if (bowlerW && shotActor && shotActor.player === bowlerW.player) bowlerW.resume(Math.PI);
    shotActor = null;
    const now = clock.game;
    const ease = (k) => k * k * (3 - 2 * k);
    /* a slow push in from `from` to `to` (offsets from the actor), looking at his chest */
    const push = (root, from, to, fov, dur = 3.2, follow = false) => {
      const base = root.position.clone();
      cam.shot = {
        at(t) {
          const k = settings.reduceMotion ? 1 : ease(Math.min(1, (t - now) / dur));
          const p = follow ? root.position : base;
          return { pos: p.clone().add(from.clone().lerp(to, k)), look: p.clone().add(V3(0, 1.3, 0)), fov };
        }
      };
      cam.mode = "shot"; cam.snap = true;
    };
    const pick = (list) => { const ok = list.filter(hasClip); return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null; };
    /* a slow crane: from `from` to `to` (offsets from the actor), the aim rising from `lookA` to `lookB` above his feet */
    const crane = (root, from, to, lookA, lookB, fov, dur = 3.2) => {
      const base = root.position.clone();
      cam.shot = { at(t) {
        const k = settings.reduceMotion ? 1 : ease(Math.min(1, (t - now) / dur));
        return { pos: base.clone().add(from.clone().lerp(to, k)), look: base.clone().add(V3(0, THREE.MathUtils.lerp(lookA, lookB, k), 0)), fov };
      } };
      cam.mode = "shot"; cam.snap = true;
    };
    if (shot.kind === "celebrate" && bowlerW) {
      /* the bowler's moment, a different one each time: arms up and a fist pump, a
         roar from a low camera, a point to the sky as the camera cranes up, or away
         on a run with his arms out like wings, the camera backing off ahead of him */
      const root = bowlerW.root;
      const clip = pick(["bowler_celebrate", "celebrate_roar", "celebrate_point_sky", "celebrate_aeroplane"]) || "bowler_celebrate";
      shotActor = { player: bowlerW.player, root };
      if (clip === "celebrate_aeroplane") {
        const a = Math.PI + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.3);
        root.rotation.y = a;
        bowlerW.player.play(clip, { fade: 0.25 });
        shotActor.walk = V3(Math.sin(a), 0, Math.cos(a)).multiplyScalar(3.0);
        const ahead = V3(Math.sin(a), 0, Math.cos(a));
        const side = V3(ahead.z, 0, -ahead.x);
        push(root, ahead.clone().multiplyScalar(7.5).addScaledVector(side, 1.6).setY(1.1), ahead.clone().multiplyScalar(5.2).addScaledVector(side, 1.0).setY(1.35), 30, 3.2, true);
      } else {
        root.rotation.y = Math.PI;
        bowlerW.player.play(clip, { fade: 0.2, loop: false });
        if (clip === "celebrate_roar") push(root, V3(1.3, 0.45, -5.0), V3(0.7, 0.7, -3.2), 26);
        else if (clip === "celebrate_point_sky") crane(root, V3(0.5, 1.1, -2.6), V3(1.4, 2.3, -5.4), 1.7, 1.35, 30, 3.4);
        else push(root, V3(1.1, 1.2, -4.8), V3(0.55, 1.45, -3.1), 24);
      }
    } else if (shot.kind === "walkoff" && shot.model) {
      /* the dismissed batter. Either he trudges off towards square leg, the camera
         backing away ahead of him; or he shakes his head all the way, seen from low
         at his side; or he sinks onto his haunches first, the camera holding off,
         then gets up and goes */
      const m = shot.model;
      m.setManual(true);
      m.root.rotation.y = Math.PI / 2;
      const clip = pick(["walk_off", "walk_off_shake", "crouch_dejected"]) || "walk_off";
      if (clip === "crouch_dejected") {
        m.root.rotation.y = Math.PI * 0.8;
        m.player.play(clip, { fade: 0.35, loop: false });
        shotActor = { player: m.player, root: m.root };
        crane(m.root, V3(2.6, 0.55, -2.4), V3(3.4, 0.9, -3.4), 0.6, 0.9, 26, 3.4);
        later(2.55, () => {
          if (!shotActor || shotActor.root !== m.root) return;
          m.root.rotation.y = Math.PI / 2;
          m.player.play(hasClip("walk_off_shake") ? "walk_off_shake" : "walk_off", { fade: 0.45 });
          shotActor.walk = V3(0.85, 0, 0);
        });
      } else if (clip === "walk_off_shake") {
        m.player.play(clip, { fade: 0.3 });
        shotActor = { player: m.player, root: m.root, walk: V3(0.85, 0, 0) };
        push(m.root, V3(2.2, 0.7, 2.4), V3(2.0, 0.85, 1.7), 30, 3.4, true);
      } else {
        m.player.play("walk_off", { fade: 0.3 });
        shotActor = { player: m.player, root: m.root, walk: V3(1.0, 0, 0) };
        push(m.root, V3(4.4, 1.35, 1.3), V3(3.2, 1.5, 0.9), 26, 3.4, true);
      }
    } else if (shot.kind === "intro") {
      /* the name card: a slow push in on his face where he stands. The striker
         from the bowler's side of him, the non-striker and the bowler from in
         front, both looking down the pitch */
      if (shot.bowler && bowlerW) {
        const root = bowlerW.root;
        root.rotation.y = Math.PI;
        bowlerW.player.play("field_idle", { fade: 0.2 });
        shotActor = { player: bowlerW.player, root };
        push(root, V3(-1.2, 1.1, -4.8), V3(-0.55, 1.5, -2.9), 24, 2.8);
      } else if (shot.model) {
        const m = shot.model, H = shot.striker ? strikerHand() : 1;
        if (shot.striker) push(m.root, V3(-1.1 * H, 1.0, 4.4), V3(-0.5 * H, 1.45, 2.8), 24, 2.8);
        else {
          m.setManual(true);
          m.root.rotation.y = Math.PI;
          m.player.play("bat_idle", { fade: 0.2 });
          push(m.root, V3(0.9, 1.0, -4.4), V3(0.45, 1.45, -2.8), 24, 2.8);
        }
      }
    } else if (shot.kind === "milestone" && shot.model) {
      const m = shot.model;
      m.setManual(true);
      m.root.rotation.y = 0;
      m.player.play("raise_bat", { fade: 0.25, loop: false });
      shotActor = { player: m.player, root: m.root };
      push(m.root, V3(-0.9, 1.0, 4.6), V3(-0.4, 1.5, 3.0), 26, 3.4);
    } else if (shot.kind.startsWith("walkout_") && walkInfo) {
      const k = shot.kind.slice(8);
      if (k === "bat") audio.crowd("four");
      cam.shot = pre.walkShot(k, now, k === "field" ? walkInfo.field : k === "bat" ? walkInfo.bat : { frames: [walkInfo.field, walkInfo.bat] });
      cam.mode = "shot"; cam.snap = true;
    } else if (shot.kind.startsWith("dugout_") && castSide != null && dugoutCast.length) {
      dugoutShot(shot, now, ease);
    } else {
      /* the ground from above, drifting round */
      cineStart = now - (shot.kind === "freehit" ? 4 : 9) - Math.random() * 6;
      cam.mode = "cine"; cam.snap = true;
    }
  }
  /* Dugout shots, from the edge of the field looking in.
     dugout_walk   the next batter gets up and walks out, the others clap him on
     dugout_clap   the whole dugout stands to applaud (a fifty or a hundred)
     dugout_cheer  they clap from the bench (a big hit) */
  function dugoutShot(shot, now, ease) {
    const D = dugoutFrame(castSide);
    const dur = 3.4;
    const glide = (from, to, look, fov) => {
      cam.shot = { at(t) {
        const k = settings.reduceMotion ? 1 : ease(Math.min(1, (t - now) / dur));
        return { pos: from.clone().lerp(to, k), look, fov };
      } };
      cam.mode = "shot"; cam.snap = true;
    };
    const front = D.at(0, 0, 0);
    if (shot.kind === "dugout_walk") {
      const c = dugoutCast.find((x) => x.next);
      for (const o of dugoutCast) if (o !== c) castClip(o, o.seat[0] === "front" ? "sit_clap" : "stand_clap");
      /* he stands up in front of his seat and walks out through the gap in the rail */
      const start = c.home.clone().addScaledVector(D.fwd, 0.35);
      c.player.root.position.copy(start);
      c.player.root.quaternion.copy(D.q);
      /* how he walks out (bat down, bat on the shoulder, fixing his helmet) and how
         it is filmed, a different pairing each time: tracking alongside from the
         field; low in front of him, backing off as he comes on; or from behind his
         shoulder as he steps out and the ground opens up in front of him */
      const walks = ["walk_in", "walkout_shoulder", "walkout_helmet"].filter(hasClip);
      const clip = walks.length ? walks[Math.floor(Math.random() * walks.length)] : "walk_in";
      castClip(c, clip);
      c.walking = { dir: D.fwd.clone(), done: 0, until: 7.5, floorEnd: 1.4, y0: start.y, speed: clip === "walkout_shoulder" ? 1.25 : 1.15 };
      const root = c.player.root;
      const style = Math.floor(Math.random() * 3);
      cam.shot = { at(t) {
        const k = settings.reduceMotion ? 1 : ease(Math.min(1, (t - now) / dur));
        const p = root.position;
        if (style === 1) {
          /* low in front: he walks at the camera, which keeps backing off */
          const pos = p.clone().addScaledVector(D.fwd, 3.6 - k * 0.8).addScaledVector(D.side, 0.45).setY(0.75);
          return { pos, look: p.clone().setY(1.35 + 0.1 * k), fov: 34 };
        }
        if (style === 2) {
          /* behind his shoulder: the aim swings from his back out to the ground */
          const pos = p.clone().addScaledVector(D.fwd, -1.0 - k * 1.2).addScaledVector(D.side, 0.5).setY(1.8 + 0.1 * k);
          const look = p.clone().addScaledVector(D.fwd, THREE.MathUtils.lerp(1.5, 22, k)).setY(THREE.MathUtils.lerp(1.4, 3.2, k));
          return { pos, look, fov: THREE.MathUtils.lerp(32, 44, k) };
        }
        const pos = p.clone().addScaledVector(D.fwd, 4.3 - k * 1.0).addScaledVector(D.side, -D.gate * (1.4 - k * 0.5)).setY(1.5);
        return { pos, look: p.clone().setY(1.25), fov: 30 };
      } };
      cam.mode = "shot"; cam.snap = true;
    } else if (shot.kind === "dugout_clap") {
      for (const c of dugoutCast) {
        if (c.walking) continue;
        /* up out of the seat: stand where the knees were */
        c.player.root.position.copy(c.home).addScaledVector(D.fwd, 0.3);
        castClip(c, "stand_clap");
      }
      const look = front.clone().addScaledVector(D.fwd, -1.6).setY(1.35);
      glide(front.clone().addScaledVector(D.fwd, 7.5).addScaledVector(D.side, 1.2).setY(1.6),
        front.clone().addScaledVector(D.fwd, 5.6).addScaledVector(D.side, 0.6).setY(1.5), look, 34);
    } else {
      for (const c of dugoutCast) if (!c.walking) castClip(c, c.seat[0] === "front" ? "sit_clap" : "stand_clap");
      const look = front.clone().addScaledVector(D.fwd, -1.4).setY(1.0);
      glide(front.clone().addScaledVector(D.fwd, 5.8).addScaledVector(D.side, -1.4).setY(1.3),
        front.clone().addScaledVector(D.fwd, 4.6).addScaledVector(D.side, -0.8).setY(1.25), look, 30);
    }
  }
  function endShot() {
    if (castSide != null && dugoutCast.length) seatCast(castSide);
    /* the bowler celebrated in the shot (turned round, arms up): his own
       controller takes him back, or he froze in that pose (seen on Skip) */
    if (bowlerW && shotActor && shotActor.player === bowlerW.player) bowlerW.resume(Math.PI);
    shotActor = null;
    cam.shot = null;
    cam.mode = "broadcast"; cam.snap = true;
  }
  const stat = (b) => `${b.runs}${b.out ? "" : "*"} (${b.balls})${b.fours ? ` · ${b.fours}×4` : ""}${b.sixes ? ` · ${b.sixes}×6` : ""}`;
  function scenesFor(event, res, inn, before, bowler, c) {
    const modelFor = (index) => (c && index === c.strikerIdx ? c.modelA : c && index === c.nonStrikerIdx ? c.modelB : modelOf.get(index)) || null;
    const slides = [];
    const batTeam = teams[inn.bat], bowlTeam = teams[inn.bowl];
    if (event.wicket) {
      const b = inn.batters[event.wicket.index];
      slides.push({ kicker: `${bowlTeam.name} · wicket`, title: bowler ? bowler.name : "Wicket", sub: `${inn.wkts} down · ${inn.runs}/${inn.wkts}`,
        shot: { kind: "celebrate" }, ms: 3200 });
      slides.push({ kicker: b.dismissal ? dismissalText(b.dismissal) : "Out", title: b.name, sub: `${b.runs} off ${b.balls}${b.fours ? ` · ${b.fours} four${b.fours === 1 ? "" : "s"}` : ""}${b.sixes ? ` · ${b.sixes} six${b.sixes === 1 ? "" : "es"}` : ""}`,
        shot: { kind: "walkoff", model: modelFor(event.wicket.index) }, ms: 3600 });
      /* the new batter on his way out of the dugout */
      const incoming = !res.inningsEnd && match.current === inn ? inn.batters[inn.next - 1] : null;
      /* the new batter: his name card comes at the crease (after you pick him,
         when you bat), not a walk from the dugout before he is chosen */
      void incoming;
    }
    inn.batters.forEach((b, i) => {
      for (let m = 50; m <= b.runs; m += 50) if (before[i] < m) {
        slides.push({ kicker: `${batTeam.name}`, title: `${m === 50 ? "Fifty" : m === 100 ? "Hundred" : m} for ${b.name}`, sub: stat(b),
          shot: { kind: "milestone", model: modelFor(i) }, ms: 3600 });
        slides.push({ kicker: `${batTeam.name} dugout`, title: "On their feet", sub: `${m === 50 ? "Fifty" : m === 100 ? "Hundred" : m} for ${b.name}`, shot: { kind: "dugout_clap" }, ms: 2600 });
      }
    });
    /* now and then a big hit gets a look at the dugout */
    if (!event.wicket && !slides.length && event.boundary && Math.random() < (event.boundary === 6 ? 0.45 : 0.2)) {
      slides.push({ kicker: `${batTeam.name} dugout`, title: event.boundary === 6 ? "Six" : "Four", sub: `${inn.runs}/${inn.wkts}`, shot: { kind: "dugout_cheer" }, ms: 2200 });
    }
    if (event.extra === "noball" && !res.inningsEnd) {
      slides.push({ kicker: "No ball", title: "Free hit", sub: "Only a run out stands next ball", shot: { kind: "freehit" }, ms: 2200 });
    }
    if (res.overEnd && !res.inningsEnd && !boardAfterOver(match.current)) {
      const now = match.current;
      const over = now.overs[now.overs.length - 2] || [];
      const bw = (now.bowling || []).find((x) => bowler && x.name === bowler.name) || bowler;
      const crease = [now.batters[now.striker], now.batters[now.nonStriker]].filter(Boolean);
      const need = TEST ? testSituation(now) || `Run rate ${(now.runs * 6 / Math.max(1, now.legal)).toFixed(2)}` : now.target != null ? `Need ${now.target - now.runs} off ${match.ballsIn(now) - now.legal}` : `Run rate ${(now.runs * 6 / Math.max(1, now.legal)).toFixed(2)}`;
      slides.push({
        kicker: `End of over ${now.legal / 6}${mclock ? ` · ${$("clock").textContent}` : ""}`,
        title: `${batTeam.name} ${now.runs}/${now.wkts}`, sub: need, ms: 3800, shot: { kind: "wide" },
        card: `<div class="cs-card">
          <div class="cs-balls">${over.map((v) => `<i class="${v === "W" ? "is-out" : v === "4" || v === "6" ? "is-boundary" : ""}">${v === "0" ? "•" : v}</i>`).join("")}</div>
          <table><tbody>${crease.map((b) => `<tr><th>${b.name}</th><td>${stat(b)}</td></tr>`).join("")}
          ${bw ? `<tr class="cs-bowler"><th>${bw.name}</th><td>${Math.floor(bw.balls / 6)}.${bw.balls % 6}-${bw.runs}-${bw.wkts}</td></tr>` : ""}</tbody></table></div>`
      });
    }
    return slides;
  }

  /* ---------- a Test's sessions ----------
     Three sessions a day: lunch after the first, tea after the second,
     stumps at the close, and drinks halfway through each. Each break is a
     short broadcast cut: the score, the session in numbers, the players
     coming off to applause, and back out again. */
  let sessionMark = null;
  const tally = () => ({ runs: match.innings.reduce((n, i) => n + i.runs, 0), wkts: match.innings.reduce((n, i) => n + i.wkts, 0), balls: match.testInfo().used });
  function sessionText() {
    if (!sessionMark) return "";
    const now = tally(), overs = Math.round((now.balls - sessionMark.balls) / 6);
    const w = now.wkts - sessionMark.wkts;
    return `${now.runs - sessionMark.runs} runs, ${w} wicket${w === 1 ? "" : "s"} in ${overs} over${overs === 1 ? "" : "s"}`;
  }
  function sessionBreak(kind, info, inn) {
    const bat = teams[inn.bat], score = `${bat.name} ${inn.runs}/${inn.wkts}`;
    const sit = testSituation(inn);
    const inSession = sessionText();
    if (kind !== "Drinks") sessionMark = tally();
    applyClock();
    resetPlayers();
    if (!say(kind.toLowerCase()) && kind === "Drinks") say("drinks");
    audio.applause(kind === "Drinks" ? 0.35 : 0.7);
    if (prefs.skipOverCards || simRun) {
      showCallout(kind, `Day ${info.day} · ${score}`, "");
      later(kind === "Drinks" ? 3 : 4, () => { hideCallout(); toSetup(); });
      return;
    }
    const was = kind === "Lunch" ? 1 : kind === "Tea" ? 2 : info.session;
    const slides = kind === "Drinks" ? [
      { kicker: `Day ${info.day} of ${DAYS} · Session ${info.session}`, title: "Drinks", sub: `${score}${inSession ? ` · ${inSession} so far` : ""}`, shot: { kind: "dugout_cheer" }, ms: 3400 },
      { kicker: `${teams[inn.bowl].name} in the field`, title: "Back to it", sub: sit || `${match.oversText(inn)} overs`, shot: { kind: "wide" }, ms: 2400 }
    ] : [
      { kicker: `Day ${info.day} of ${DAYS} · ${kind}`, title: kind, sub: `${score}${sit ? ` · ${sit.toLowerCase()}` : ""}`, shot: { kind: "wide" }, ms: 3600 },
      { kicker: `Session ${was}`, title: inSession || score, sub: "The players come off to applause", shot: { kind: "dugout_clap" }, ms: 3400 },
      { kicker: `Day ${info.day} · Session ${info.session}`, title: "Play resumes", sub: `${teams[inn.bowl].name} back out in the field`, shot: { kind: "wide" }, ms: 2600 }
    ];
    cutscenes.play(slides).then(() => { if (!destroyed && phase !== "result") toSetup(); });
  }

  function afterBall(res) {
    if (destroyed) return;
    if (res.matchEnd) { showResult(); return; }
    if (res.inningsEnd) { if (match.innings.length === 2) say("innings-end"); showBreak(); return; }
    /* drinks at halfway in 20 and 50-over matches (the coffee chat once a match) */
    const innNow = match.current;
    if (TEST && res.dayEnd) { showDayBreak(); return; }
    if (TEST && res.overEnd) {
      const info = match.testInfo();
      if (lastSession != null && info.session !== lastSession && info.dayBall > 0) {
        lastSession = info.session;
        sessionBreak(info.session === 2 ? "Lunch" : "Tea", info, innNow);
        return;
      }
      lastSession = info.session;
      /* drinks halfway through each session (a session of six overs or more) */
      const bounds = [0, ...info.sessionBreaks, info.ballsPerDay];
      const from = bounds[info.session - 1], to = bounds[info.session];
      const mid = from + Math.round((to - from) / 12) * 6;
      const key = `drinks:${info.day}:${info.session}`;
      if (to - from >= 36 && info.dayBall >= mid && info.dayBall < mid + 6 && !drinksDone.has(key)) {
        drinksDone.add(key);
        sessionBreak("Drinks", info, innNow);
        return;
      }
    }
    if (!TEST && res.overEnd && OVERS >= 20 && innNow.legal === OVERS * 3 && !drinksDone.has(match.innings.length)) {
      drinksDone.add(match.innings.length);
      showCallout("Drinks", `${teams[innNow.bat].name} ${innNow.runs}/${innNow.wkts} after ${OVERS / 2} overs`, "");
      if (!drinksDone.has("said") && say("drinks")) drinksDone.add("said");
      else { resetPlayers(); later(6, toSetup); return; }
    }
    if (res.overEnd && innNow.bat === USER && boardAfterOver(innNow)) boardDue = true;
    if (res.overEnd && !boardAfterOver(innNow)) showCallout("End of over", `${teams[match.current.bat].name} ${match.current.runs}/${match.current.wkts}`, "");
    resetPlayers();
    /* a moment clip (wicket, edge, decision ...) plays in full before the next
       ball; rather than sit still, the ball is shown again while it talks */
    let filling = false;
    const go = (waited = 0) => {
      if (commentary && commentary.holding && waited < 40 && !(ballCtx && ballCtx.rushed)) {
        if (!filling && !replayView) filling = startHighlight(lastBall);
        later(0.25, () => go(waited + 0.25));
        return;
      }
      if (filling) stopReplay();
      later(res.overEnd ? 1.4 : 0, toSetup);
    };
    go();
  }
  /* the models take the hands of the men they play: batters mirror for a
     left-hander, the bowler for a left-arm bowler, and the field and the
     square-leg umpire go round to the left-hander's leg side */
  function applyHands() {
    const inn = match && match.current;
    if (!inn || !bowlerW) return;
    bowlerW.setArm(armOf(inn));
    /* his own action, pace and spin (the same every match) */
    if (bowlerW.setStyle && quick && inn.bowler) { bowlerW.setStyle(bowlStyle(inn.bowler.name, "pace")); bowlerW.setStyle(bowlStyle(inn.bowler.name, "spin")); }
    const a = modelOf.get(inn.striker), b = modelOf.get(inn.nonStriker);
    if (a) a.setHand(handOf(inn.striker, inn));
    if (b) b.setHand(handOf(inn.nonStriker, inn));
    if (legUmpire) {
      /* square leg, unless a fielder stands there: then he goes to the point
         side (as umpires do), or further back if both are taken */
      const H = strikerHand();
      const clear = (x, z) => fielders.every((e) => !e.base || Math.hypot(e.base.x - x, e.base.z - z) > 3.5);
      const spots = [[LEG_UMPIRE.x * H, LEG_UMPIRE.z], [-LEG_UMPIRE.x * H, LEG_UMPIRE.z], [(LEG_UMPIRE.x + 4) * H, LEG_UMPIRE.z], [-(LEG_UMPIRE.x + 4) * H, LEG_UMPIRE.z]];
      const [x, z] = spots.find(([sx, sz]) => clear(sx, sz)) || spots[0];
      legUmpire.root.position.set(x, 0, z);
      legUmpire.root.rotation.y = -Math.PI / 2 * Math.sign(x);
    }
  }
  /* the ball is dead: everyone goes back to between-balls life while the
     commentary finishes. The bowler carries on walking back from where he is
     (prepare() here used to snap him to the crease in his delivery pose and
     restart the walk from there, so he stood at the crease facing the camera
     while the scene waited); if he was fielding, his walk starts from there. */
  function resetPlayers() {
    applyHands();
    for (const b of batters) b.setManual(true);
    const be = fielders[fielders.length - 1];
    if (be && be.override && bowlerW) bowlerW.resume(bowlerW.root.rotation.y);
    if (bowlerW && shotActor && shotActor.player === bowlerW.player) { bowlerW.resume(Math.PI); shotActor = null; }
    fielders.forEach((e) => { e.override = false; e.clip = null; });
  }
  /* between balls the striker relaxes: bat down, a step off his guard towards
     square leg, facing down the pitch (he stood frozen on his mark in whatever
     clip the ball ended with, which looked like a botched stance) */
  function relaxStriker(model, now, dt) {
    if (!model || !model.manual || (walkIn && walkIn.model === model) || (shotActor && shotActor.player === model.player)) return;
    const H = strikerHand();
    const home = { x: BATTER_SPOT.x * H, z: BATTER_SPOT.z };
    const p = model.root.position;
    if (Math.hypot(p.x - home.x, p.z - home.z) > 2.5) return;           /* he ran: he is somewhere else */
    const want = { x: home.x + 0.75 * H, z: home.z + 1.1 };
    const k = Math.min(1, dt * 1.5);
    p.x += (want.x - p.x) * k; p.z += (want.z - p.z) * k;
    model.root.rotation.y += Math.atan2(Math.sin(-model.root.rotation.y), Math.cos(-model.root.rotation.y)) * k;
    const clip = model.player.action && model.player.action.getClip().name;
    if (clip !== "bat_idle" && clip !== "walk_in") model.player.play("bat_idle", { fade: 0.4 });
  }

  /* ---------- HUD ---------- */
  function updateScore(inn = match && match.current) {
    if (!inn) return;
    const need = TEST ? testSituation(inn) : match.needText(inn);
    const info = TEST ? (() => { const t = match.testInfo(); return `Day ${t.day} · Session ${t.session}`; })() : (mclock && $("clock").textContent) || "";
    $("bug").innerHTML = bugHtml(match, inn, teams, {
      theme: THEME, overs: TEST ? null : OVERS, need, info,
      brand: BRAND.short || (THEME === "regular" ? "" : BRAND.name), shortName: quick ? shortName : null
    });
    if (inn.batters[inn.striker] && !inn.done) {
      const b = inn.batters[inn.striker];
      $("striker").textContent = `${quick ? shortName(b.name) : b.name} ${b.runs}* (${b.balls})`;
      $("bowlerName").textContent = inn.bowler ? `${quick ? shortName(inn.bowler.name) : inn.bowler.name} ${Math.floor(inn.bowler.balls / 6)}.${inn.bowler.balls % 6}-${inn.bowler.runs}-${inn.bowler.wkts}` : "";
    }
    renderGoals();
  }
  /* a Test's state of play for the batting side: lead, trail or the chase */
  function testSituation(inn) {
    if (!inn || !match || !match.test) return "";
    if (inn.target != null) { const need = inn.target - inn.runs; return need > 0 ? `Need ${need} to win` : ""; }
    if (match.innings.length === 1) return "";
    const lead = match.totalFor(inn.bat) - match.totalFor(inn.bowl);
    return lead > 0 ? `Lead by ${lead}` : lead < 0 ? `Trail by ${-lead}` : "Scores level";
  }
  function renderGoals(final = false) {
    if (!STORY || !match) return;
    const line = STORY.line(match);
    $("goals").innerHTML = STORY.objectives.map((o) => {
      const done = !!o.test(line);
      return `<li class="${done ? "is-done" : final ? "is-missed" : ""}${o.required ? "" : " is-bonus"}"><i aria-hidden="true"></i>${o.text}${o.required ? "" : " <small>Bonus</small>"}<span class="sr-only">${done ? " (done)" : ""}</span></li>`;
    }).join("");
  }

  /* ---------- Story Mode: hero-only play ----------
     The hero's ball is played: he is on strike, or it is his over. Everything
     else runs through the simulator (game/match-sim.js) behind a ticker. */
  let simRun = null;
  const heroPlans = new Map();          /* innings number -> the overs he bowls */
  function heroTurn() { return isHeroBall(match && match.current, HERO, USER); }
  function heroOvers(inn) {
    const key = match.innings.length;
    if (!heroPlans.has(key)) {
      const me = match.eligibleBowlers().find((b) => b.name === HERO);
      const plan = STORY.bowls && inn.bowl === USER && me
        ? heroOverPlan({ overs: inn.maxBalls / 6, perBowler: match.perBowler, spin: me.kind === "spin", superOver: !!inn.super }) : [];
      heroPlans.set(key, new Set(plan));
    }
    return heroPlans.get(key);
  }
  /* at the start of each of his side's overs in the field: him when it's his
     over, otherwise the captain's choice without him */
  function storyBowler(inn) {
    if (!inn || inn.bowl !== USER || inn.done || inn.overs[inn.overs.length - 1].length) return;
    const over = inn.overs.length - 1;
    const list = match.eligibleBowlers();
    const me = list.find((b) => b.name === HERO);
    if (heroOvers(inn).has(over) && me && me.ok) { if (inn.bowler.name !== HERO) match.setBowler(HERO); return; }
    simChooseBowler(match, rng);
    if (inn.bowler.name === HERO) {
      const other = list.filter((b) => b.ok && b.name !== HERO).sort((a, b) => b.left - a.left)[0];
      if (other) match.setBowler(other.name);
    }
  }
  function fastForward() {
    phase = "sim";
    hideCallout();
    target.visible = false;
    $("bowl").hidden = true;
    $("meter").hidden = true;
    simRun = { notes: [], balls: 0, fast: false, why: null };
    stepSim();
  }
  const ballNo = (legal) => (legal ? `${Math.floor((legal - 1) / 6)}.${((legal - 1) % 6) + 1}` : "0.0");
  /* autoplay's captains: the CPU logic makes both sides' calls, and each is
     written to the save so a resumed match replays it */
  function simCalls() {
    const inn = match.current;
    if (!inn || inn.overs[inn.overs.length - 1].length) return null;
    const offer = match.followOnOffer;
    const enforcedBefore = offer ? offer.enforced : null;
    const balls = inn.newBalls;
    const r = captainCalls(match, rng);
    if (offer && offer.enforced !== enforcedBefore) logStep({ followOn: offer.enforced });
    if (r === "declared") { logStep({ declare: true }); return r; }
    if (match.current && match.current === inn && inn.newBalls > balls) logStep({ newBall: true });
    if (match.current) logStep({ bowler: match.current.bowler.name });
    return null;
  }
  function simBalls(max) {
    let n = 0;
    const auto = simRun.auto;
    for (;;) {
      if (match.result) return "match";
      let inn = match.current;
      if (auto) {
        if (simCalls() === "declared") {
          simRun.notes.unshift({ cls: "", text: `${teams[inn.bat].name} declare at ${inn.runs}/${inn.wkts}` });
          if (match.result) return "match";
          if (auto.done({ inningsEnd: true })) return "innings";
          continue;
        }
        inn = match.current;
      } else {
        storyBowler(inn);
        if (heroTurn()) return "hero";
      }
      if (n >= max) return "more";
      const name = inn.batters[inn.striker].name, bowler = inn.bowler.name;
      const event = simNextEvent(match, rng);
      const res = match.ball(event);
      if (auto) { if (res.matchEnd) { saveLog = null; clearSavedMatch(); } else logBall(event); }
      const over = ballNo(inn.legal);      /* this ball's number: 0.1 for the first, 0.6 for the last of the over */
      n++; simRun.balls++;
      if (event.wicket) simRun.notes.unshift({ cls: "is-out", text: `${over} · ${shortName(name)} out, ${shortName(bowler)}` });
      else if (event.boundary) simRun.notes.unshift({ cls: "is-boundary", text: `${over} · ${event.boundary} by ${shortName(name)}` });
      if (res.matchEnd || match.result) return "match";
      if (auto) {
        const stop = auto.done(res);
        if (res.inningsEnd && (stop || auto.until === "innings")) return "innings";
        if (res.inningsEnd) simRun.notes.unshift({ cls: "", text: `${teams[inn.bat].name} ${inn.runs}/${inn.wkts}${inn.declared ? "d" : ""} · innings over` });
        if (stop) return "stop";
        if (simRun.stop && res.overEnd) return "stop";
      } else if (res.inningsEnd) return "innings";
    }
  }
  /* Autoplay (pause menu): the simulator plays on to the over's end, N overs,
     the innings, a Test's session or day, or the match, then hands back with
     the field, batters and bowler set for the next ball */
  function autoplay(until) {
    if (!match || match.result || STORY || !match.current) return;
    paused = false;
    if (commentary) { commentary.pause(false); commentary.skip(); }
    $("pause").hidden = true;
    timeouts = [];
    ballCtx = null;
    if (cutscenes.open) cutscenes.skip();
    stopReplay(); hideTv();
    $("verdict").hidden = true; $("drs").hidden = true; hideBoard(); $("break").hidden = true;
    /* nothing waits on a pick any more: the autoplay picks for you */
    pickNext = null; boardDue = false; openersThen = null; boardStep = null; intros = [];
    closeSummary();
    if (fieldMap.open && fieldMap.close) fieldMap.close();
    walkIn = null; pendingWalkIn = null;
    resetPlayers();
    phase = "sim";
    hideCallout();
    target.visible = false;
    $("bowl").hidden = true;
    $("meter").hidden = true;
    simRun = { notes: [], balls: 0, fast: prefs.autoplaySpeed === "instant", why: null, stop: false, startInnings: match.innings.length,
      auto: { until, label: AUTOPLAY_LABEL[until] || "Autoplay", done: stopper(match, until) } };
    stepSim();
  }
  function stepSim() {
    if (destroyed || !simRun) return;
    const why = simBalls(simRun.fast ? 20000 : simRun.auto ? 12 : 6);
    renderSim(why);
    updateScore(match.current || match.innings[match.innings.length - 1]);
    if (match.current) applyClock();
    if (why === "more") { later(0.5, stepSim); return; }
    simRun.why = why;
    later(simRun.fast ? 0.2 : simRun.balls <= 2 ? 0.9 : 1.8, endSim);
  }
  function renderSim(why) {
    const inn = match.current || match.innings[match.innings.length - 1];
    const batT = teams[inn.bat];
    let next = "Simulating…";
    if (why === "stop") next = "Your turn";
    if (why === "hero") next = inn.bat === USER ? (inn.batters[inn.striker].balls ? `${HERO} is back on strike` : `${HERO} walks out to bat`) : `${HERO} has the ball`;
    if (why === "innings") next = "Innings over";
    if (why === "match") next = "Match over";
    $("sim").innerHTML = `
      <p class="g-kicker">${why === "more" ? (simRun.auto ? `Autoplay · ${simRun.auto.label.toLowerCase()}` : "Simulating") : next}</p>
      <h2>${batT.name} ${inn.runs}/${inn.wkts} <small>${match.oversText(inn)} ov${inn.target != null ? ` · target ${inn.target}` : ""}${TEST ? ` · ${$("clock").textContent}` : ""}</small></h2>
      <ul>${simRun.notes.slice(0, 4).map((n) => `<li class="${n.cls}">${n.text}</li>`).join("")}</ul>
      ${why === "more" ? `<div class="g-actions"><button type="button" class="g-btn" data-act="simSkip">Skip <kbd class="cs-key">Enter</kbd></button>${simRun.auto ? `<button type="button" class="g-btn" data-act="simStop">${simRun.stop ? "Stopping after this over" : "Stop after this over"}</button>` : ""}</div>` : ""}`;
    $("sim").hidden = false;
    const skip = $("sim").querySelector("button");
    if (skip) skip.focus({ preventScroll: true });
  }
  function endSim() {
    if (destroyed || !simRun) return;
    const why = simRun.why;
    const auto = simRun.auto, changed = simRun.startInnings !== match.innings.length;
    simRun = null;
    $("sim").hidden = true;
    if (why === "match") { emit("matchEnd", { result: match.result }); showResult(); return; }
    if (why === "innings") { if (match.innings.length === 2) say("innings-end"); showBreak(); return; }
    if (auto) {
      lastSession = TEST ? match.testInfo().session : null;
      applyClock();
      /* a new innings since autoplay began: its kits and openers, then play */
      if (changed) { startInnings(); return; }
    }
    /* back to the middle: the two batters now in, dressed as themselves; a
       hero who has just come in walks out */
    const inn = match.current;
    modelOf.clear();
    pendingWalkIn = null;
    modelOf.set(inn.striker, batters[0]);
    modelOf.set(inn.nonStriker, batters[1]);
    applyHands();
    dressMiddle();
    bowlerW.player._dressedAs = null;
    updateScore();
    if (inn.bat === USER && inn.batters[inn.striker].name === HERO && !inn.batters[inn.striker].balls) pendingWalkIn = inn.striker;
    /* autoplay ended at stumps: the close-of-play panel */
    if (auto && TEST && match.testInfo().dayBall === 0 && match.totalBalls() > 0) { showDayBreak(); return; }
    toSetup();
  }
  function showCallout(label, detail, cls) {
    const box = $("callout");
    box.querySelector("b").textContent = label;
    box.querySelector("span").textContent = detail || "";
    box.className = `g-callout ${cls || ""}`;
    box.hidden = false;
    void box.offsetWidth;
    box.classList.add("is-in");
  }
  function hideCallout() { $("callout").hidden = true; $("delivery").hidden = true; $("run").hidden = true; $("timing").hidden = true; }
  /* where the player's press fell against the timing windows (as in the nets);
     the callout's text says the same in words */
  function showTiming(result) {
    if (!prefs.timingBar || !result || result.error == null || !result.windows) return;
    const [perfect, good, ok] = result.windows;
    const box = $("timing");
    const range = ok * 1.25;
    const pct = (v) => `${((v / (range * 2)) * 100).toFixed(2)}%`;
    box.querySelector(".g-timing-bar").style.gridTemplateColumns = [range - ok, ok - good, good - perfect, perfect * 2, good - perfect, ok - good, range - ok].map(pct).join(" ");
    box.querySelector("em").style.left = `${50 + Math.max(-1, Math.min(1, result.error / range)) * 50}%`;
    box.dataset.grade = result.grade;
    box.hidden = false;
  }

  function card(inn) { return scorecardHtml(match, inn, teams); }
  function showBreak(note) {
    phase = "break";
    hideCallout();
    target.visible = false;
    $("bowl").hidden = true;
    if (TEST) { showTestBreak(note); return; }
    const first = match.innings[match.innings.length - 2], second = match.current;
    const youBat = second.bat === USER;
    const balls = match.ballsIn(second);
    /* a tie: the super over (the side that batted second bats first) */
    const tied = second.super && second.target == null;
    /* the halftime look: the ground from high in a stand, the camera panning
       slowly across it, and the card building up row by row */
    standCam();
    const kicker = tied ? `${second.super > 1 ? "Super over tied" : "Match tied"}` : second.super ? "Super over · halfway" : "Innings break";
    const title = tied ? (second.super > 1 ? "Another super over" : "Super over") : `${teams[first.bat].name}`;
    const meta = tied ? `${teams[second.bat].name} bat first: one over, two wickets. ${youBat ? "Set a target." : "Keep it low."}`
      : youBat ? `You need ${second.target} to win off ${balls} balls.` : `Defend ${first.runs}: ${teams[second.bat].name} need ${second.target} off ${balls} balls.`;
    showSummary($("break"), {
      stage: kicker, note: tied ? `${title}: ${meta}` : meta, target: tied ? null : second.target,
      primary: `<button type="button" class="g-btn g-btn-primary" data-act="next">${youBat ? "Start batting" : "Start bowling"}</button>`,
      more: `<button type="button" class="g-btn" data-act="quit">${quitLabel}</button>`
    });
  }
  /* ---------- The summary: the halftime look ----------
     the side-by-side stats (or the full card of any innings) in the middle of
     the screen, the stand camera panning over the ground behind it */
  let sumState = null;
  function showSummary(panel, cfg) {
    standCam();
    ui.classList.add("m-halftime");
    panel.className = "g-panel pr-screen";
    sumState = { panel, cfg, view: "summary", inn: 0 };
    renderSummary();
    panel.hidden = false;
    const go = panel.querySelector(".pr-actions .g-btn-primary") || panel.querySelector(".pr-actions button");
    if (go) go.focus({ preventScroll: true });
  }
  function flipSummary(view, inn) {
    if (!sumState) return;
    sumState.view = view;
    if (inn != null) sumState.inn = +inn;
    renderSummary();
    const b = sumState.panel.querySelector(`[data-act="sumView"][aria-pressed="true"], [data-act="sumView"][data-view="${view === "card" ? "summary" : "card"}"]`);
    if (b) b.focus({ preventScroll: true });
  }
  function renderSummary() {
    const { panel, cfg, view } = sumState;
    const inns = match.innings.filter((x) => x.legal || x.done);
    const inn = Math.max(0, Math.min(sumState.inn, inns.length - 1));
    const body = view === "card" && inns.length
      ? `<div class="pr-card">${inningsTabsHtml(match, teams, inns, inn)}${fullCardHtml(match, inns[inn], teams)}</div>` : null;
    const flip = inns.length ? (view === "card"
      ? `<button type="button" class="g-btn" data-act="sumView" data-view="summary">Summary</button>`
      : `<button type="button" class="g-btn" data-act="sumView" data-view="card" data-inn="${inns.length - 1}">Full scorecard</button>`) : "";
    panel.innerHTML = `<div class="pr${view === "card" ? " is-card" : ""}">${presentHtml(match, teams, { brand: BRAND, ...cfg, body })}</div>
      <div class="pr-actions">${flip}${cfg.more || ""}${cfg.primary || ""}</div>`;
  }
  function closeSummary() { sumState = null; ui.classList.remove("m-halftime"); }
  /* a Test: the innings break (with the follow-on call), and stumps */
  const autoButtons = (list) => (STORY ? "" : list.map(([u, l]) => `<button type="button" class="g-btn" data-act="auto" data-until="${u}">${l}</button>`).join(""));
  function inningsLine(inn, i) {
    return `${teams[inn.bat].name} ${inn.runs}/${inn.wkts}${inn.declared ? "d" : ""} <small>${["1st", "2nd", "3rd", "4th"][i] || ""} innings${inn.followOn ? " (following on)" : ""}</small>`;
  }
  function showTestBreak(note) {
    const done = match.innings.filter((x) => x.done);
    const last = done[done.length - 1];
    const now = match.current;
    const info = match.testInfo();
    const offer = match.followOnOffer;
    let sub, actions;
    const askFollowOn = match.innings.length === 3 && now.legal === 0 && offer && !offer.decided;
    if (askFollowOn && offer.team === USER) {
      sub = `You lead by ${offer.lead}. Make ${teams[CPU].name} follow on, or bat again?`;
      actions = `<button type="button" class="g-btn g-btn-primary" data-act="followOnYes">Enforce the follow-on</button><button type="button" class="g-btn g-btn-primary" data-act="followOnNo">Bat again</button>`;
    } else {
      if (askFollowOn) {
        offer.decided = true;
        const enforce = shouldEnforceFollowOn(match);
        if (!enforce) match.setFollowOn(false);
        logStep({ followOn: enforce });
      }
      const n = match.current;
      const youBat = n.bat === USER;
      if (n.target != null) sub = youBat ? `You need ${n.target - n.runs} to win in ${Math.floor(info.ballsLeftMatch / 6)} overs.` : `${teams[n.bat].name} need ${n.target} to win. Bowl them out to win; ${Math.floor(info.ballsLeftMatch / 6)} overs left.`;
      else if (n.followOn) sub = youBat ? `${teams[CPU].name} enforce the follow-on: you bat again, ${-testLead(n)} behind.` : `${teams[n.bat].name} follow on, ${-testLead(n)} behind.`;
      else sub = `${teams[n.bat].name} bat${match.innings.length === 1 ? " first" : ""}${match.innings.length > 1 ? `, ${testLead(n) >= 0 ? `${testLead(n)} ahead` : `${-testLead(n)} behind`}` : ""}.`;
      actions = `<button type="button" class="g-btn g-btn-primary" data-act="next">${youBat ? "Start batting" : "Start bowling"}</button>${autoButtons([["innings", "Autoplay this innings"]])}`;
    }
    showSummary($("break"), {
      stage: `${note || "End of the innings"} · Day ${info.day}`, note: sub,
      primary: actions, more: `<button type="button" class="g-btn" data-act="quit">${quitLabel}</button>`
    });
  }
  const testLead = (inn) => match.totalFor(inn.bat) - match.totalFor(inn.bowl);
  function showDayBreak() {
    phase = "break";
    hideCallout();
    target.visible = false;
    $("bowl").hidden = true;
    resetPlayers();
    const info = match.testInfo();
    const inn = match.current;
    const day = info.day - 1;
    audio.applause(0.8, 1, { long: true });  /* the players walk off at the close */
    showSummary($("break"), {
      stage: `Stumps · Day ${day} of ${DAYS}`,
      note: `${teams[inn.bat].name} ${inn.runs}/${inn.wkts}${testSituation(inn) ? `, ${testSituation(inn).toLowerCase()}` : ""} · ${Math.floor(info.ballsLeftMatch / 6)} overs left in the match`,
      primary: `<button type="button" class="g-btn g-btn-primary" data-act="nextDay">Start day ${info.day}</button>`,
      more: `${autoButtons([["day", `Autoplay day ${info.day}`], ["match", "Autoplay to the end"]])}<button type="button" class="g-btn" data-act="quit">${quitLabel}</button>`
    });
    writeSave();
  }
  function startNextDay() {
    $("break").hidden = true;
    $("break").className = "g-panel m-break";
    closeSummary();
    lastSession = 1;
    sessionMark = tally();
    applyClock();
    showCallout(`Day ${match.testInfo().day}`, `${teams[match.current.bat].name} ${match.current.runs}/${match.current.wkts}`, "");
    later(2.4, hideCallout);
    toSetup();
  }

  let recorded = false;
  function showResult() {
    phase = "result";
    $("goals").hidden = true;   /* the result card lists them, judged */
    saveLog = null;
    clearSavedMatch();
    hideCallout();
    target.visible = false;
    $("bowl").hidden = true;
    const res = match.result;
    const won = res.winner === USER;
    renderGoals(true);
    const back = `<button type="button" class="g-btn${options.noRestart ? " g-btn-primary" : ""}" data-act="quit">${options.backLabel ? `Back to ${options.backLabel}` : options.onComplete ? "Back to CWC27" : quick ? "Back to home" : "Back to nets"}</button>`;
    $("sim").hidden = true;
    hideBoard();
    showSummary($("result"), {
      stage: res.winner == null ? "Result" : won ? "You won" : "You lost",
      note: `${res.text} · ${options.label || (quick ? "Quick Match" : "Practice match")} · ${TEST ? SPAN : `${OVERS} overs`} · ${level}`,
      won: res.winner == null ? null : won,
      potm: playerOfMatch(match, res.winner),
      extra: STORY ? `<ol class="m-goals m-goals-final">${$("goals").innerHTML}</ol>` : "",
      primary: options.noRestart ? back : `<button type="button" class="g-btn g-btn-primary" data-act="again">Play again</button>`,
      more: options.noRestart ? "" : back
    });
    if (options.onComplete && !recorded) { recorded = true; try { options.onComplete(match); } catch (error) { console.error(error); } }
    endOfMatchSound();
    /* the Home news card turns this into a headline (news-feed.js) */
    const star = playerOfMatch(match, res.winner);
    const kind = STORY ? "story" : options.cwc ? "cwc" : options.comp ? options.comp.kind : quick ? "quick" : "practice";
    try {
      window.dispatchEvent(new CustomEvent("wcc:practice-match-complete", { detail: { level, result: res.text, won,
        teams: teams.map((t) => t.name), codes: teams.map((t) => t.code), user: USER, winner: res.winner, by: res.by, margin: res.margin,
        label: options.label || (quick ? (TEST ? "Quick Test" : "Quick Match") : "Practice match"), kind, star: star ? { name: star.name, line: star.line } : null,
        format: TEST ? "Test" : FORMAT, feats: matchFeats(match.innings.filter((i) => !i.super), USER, teams.map((t) => t.name)) } }));
    } catch (_) { /* optional */ }
  }

  /* The match is over: the crowd goes up and slowly settles (never quite to
     silence), and a few seconds on the outro song comes in, far back and
     echoing round the ground. Left on the result screen, the whole song
     plays and then the match closes back to where it came from. */
  let outroSong = null, endSounded = false;
  function endOfMatchSound() {
    if (endSounded) return;
    endSounded = true;
    audio.matchEnd({ big: match.result && match.result.winner != null });
    if (STORY) return;                                    /* Story Mode plays its own music */
    const ms = typeof window.wccMusicSettings === "function" ? window.wccMusicSettings() : { enabled: true, volume: 0.4 };
    if (!ms.enabled) return;
    setTimeout(() => {
      if (destroyed || phase !== "result" || outroSong) return;
      outroSong = audio.outro(new URL("../music/match-outro.mp3", import.meta.url).href, {
        level: Math.max(0.05, ms.volume) * 0.55, fadeIn: 7,
        onEnded: () => { if (!destroyed && phase === "result") quit(); }
      });
    }, 4500);
  }

  let umpireSignalUntil = 0;
  function umpireSignal(name) {
    if (!umpire) return;
    umpire.play(name, { fade: 0.2, loop: false });
    umpireSignalUntil = clock.game + 2.4;          /* the signal's own head (the not-out shake) wins */
    later(2.2, () => umpire && umpire.play("umpire_idle", { fade: 0.4 }));
  }

  /* ---------- pause / quit ---------- */
  function pause() {
    if (["intro", "cinematic", "toss", "walkout", "result", "break"].includes(phase) || paused) return;
    paused = true;
    /* the crowd carries on: only the commentary stops */
    if (commentary) commentary.pause(true);
    if (match) {
      const inn = match.current;
      const need = match.needText(inn);
      const info = TEST ? match.testInfo() : null;
      $("pauseScore").innerHTML = `<span>${teams[inn.bat].short || teams[inn.bat].name}</span><b>${inn.runs}/${inn.wkts}</b><small>${TEST ? `${match.oversText(inn)} overs · Day ${info.day}, session ${info.session}` : `${match.oversText(inn)} of ${inn.super ? 1 : OVERS} overs`}</small>`;
      $("pauseMeta").textContent = [TEST ? testSituation(inn) : need || (inn.target == null ? `Run rate ${(inn.runs * 6 / Math.max(1, inn.legal)).toFixed(2)}` : ""), `Pitch: ${pitchInfo.label}`, mclock || tclock ? $("clock").textContent : ""].filter(Boolean).join(" · ");
      $("pauseCard").innerHTML = `<div class="m-cards">${match.innings.map(card).join("")}</div>`;
    } else {
      $("pauseScore").innerHTML = ""; $("pauseMeta").textContent = ""; $("pauseCard").innerHTML = "";
    }
    pauseView = "card";
    $("controlsBtn").textContent = "Controls";
    $("declareBtn").hidden = !(TEST && userBatting() && match && !match.result);
    $("declareBtn").textContent = declarePending ? "Declaring after this ball" : "Declare";
    if ($("autoBtn")) $("autoBtn").hidden = !match || !!match.result;
    $("pause").hidden = false;
    $("pause").querySelector("button").focus();
  }
  /* ---- the controls guide (pause menu): touch pad, controller, keyboard ---- */
  let pauseView = "card", savedCard = "";
  const controlsTab = () => (input.device === "touch" ? "touch" : input.device === "keyboard" ? "keyboard" : "pad");
  const CONTROLS = {
    touch: { label: "Touch", stick: "Left stick", bat: [["A", "Ground shot"], ["Y", "Lofted shot"], ["X", "Defend"], ["B", "Charge down the pitch"], ["Front", "Tap on: front foot for the next shot"], ["Back", "Tap on: back foot for the next shot"], ["Front · Back", "Both on: sweep, reverse sweep, scoop"], ["Crease", "Slide to move across the crease, double tap to centre"], ["Run", "Call a run"], ["Cancel", "Cancel the run: they turn back if they can"]],
      bowl: [["Stick", "Aim the delivery: line and length"], ["A", "Run up, then press again to release"], ["LB · RB", "Previous / next delivery"], ["X", "Over or round the wicket (or tap Over / Round on the card)"], ["B", "Spin flight"]],
      more: [["Field", "Set the field"], ["II", "Pause"]] },
    pad: { label: "Controller", stick: "Left stick or D-pad", bat: [["LT", "Hold: front foot"], ["RT", "Hold: back foot"], ["LT · RT", "Hold both: sweep, reverse sweep, scoop"], ["A", "Ground shot"], ["Y", "Lofted shot"], ["X", "Defend"], ["B", "Charge down the pitch"], ["RB", "Call a run"], ["LB", "Cancel the run"]],
      bowl: [["Stick", "Aim the delivery: line and length"], ["A", "Run up, then press again to release"], ["LB · RB", "Previous / next delivery"], ["X", "Over or round the wicket"], ["B", "Spin flight"]],
      more: [["View", "Set the field"], ["Menu", "Pause"]] },
    keyboard: { label: "Keyboard", stick: "W A S D or arrows", bat: [["Q", "Hold: front foot"], ["E", "Hold: back foot"], ["Shift", "Hold: sweep, reverse sweep, scoop"], ["Space · J", "Ground shot"], ["K", "Lofted shot"], ["L", "Defend"], ["G", "Charge down the pitch"], ["R", "Call a run"], ["T", "Cancel the run"]],
      bowl: [["W A S D", "Aim the delivery: line and length"], ["Space", "Run up, then press again to release"], ["Q · E", "Previous / next delivery"], ["← · →", "Over or round the wicket"], ["V", "Spin flight"]],
      more: [["F", "Set the field"], ["Esc · P", "Pause"]] }
  };
  /* every stroke: direction down the side, footwork and shot type across */
  function shotTable(tab) {
    const kb = tab === "keyboard";
    const DIRS = [["straight", kb ? "S" : "↓", "Straight"], ["offStraight", kb ? "S+A" : "↙", "Mid-off"], ["off", kb ? "A" : "←", "Cover / point"],
      ["offBehind", kb ? "W+A" : "↖", "Third man"], ["behind", kb ? "W" : "↑", "Behind"], ["legBehind", kb ? "W+D" : "↗", "Fine leg"],
      ["leg", kb ? "D" : "→", "Midwicket"], ["legStraight", kb ? "S+D" : "↘", "Mid-on"]];
    const rows = shotGuide();
    const name = (mode, foot, dir) => (rows.find((r) => r.mode === mode && r.foot === foot && r.dir === dir) || {}).label || "";
    const cols = [["ground", "front", "Ground · front"], ["ground", "back", "Ground · back"], ["loft", "front", "Loft · front"], ["loft", "back", "Loft · back"], ["sweep", "front", "Sweep"], ["sweep-loft", "front", "Sweep · loft"]];
    return `<p class="g-sub">Directions as a right-hander sees them; a left-hander's are mirrored (off side on the right).</p>
      <div class="m-shot-scroll"><table class="m-shot-table"><thead><tr><th scope="col">Aim</th>${cols.map((c) => `<th scope="col">${c[2]}</th>`).join("")}</tr></thead>
      <tbody>${DIRS.map(([id, key, where]) => `<tr><th scope="row"><kbd>${key}</kbd> ${where}</th>${cols.map(([m, f]) => `<td>${name(m, f, id)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  /* the pause menu's autoplay and settings views, in place of the scorecard */
  function showPauseView(view) {
    if (pauseView === "card") savedCard = $("pauseCard").innerHTML;
    if (pauseView === view || !view) { pauseView = "card"; $("pauseCard").innerHTML = savedCard; $("controlsBtn").textContent = "Controls"; return; }
    pauseView = view;
    $("controlsBtn").textContent = "Scorecard";
    if (view === "auto") {
      const list = [...AUTOPLAY.slice(0, 4), ...(TEST ? AUTOPLAY_TEST : []), AUTOPLAY[4]]
        .filter(([u]) => TEST || !u.startsWith("overs:") || Number(u.slice(6)) < OVERS);
      $("pauseCard").innerHTML = `<section class="m-auto"><h3>Autoplay</h3>
        <p class="g-sub">The match plays itself to the point you pick, then hands back to you for the next ball. Skip on the ticker finishes at once.</p>
        <div class="m-auto-list">${list.map(([u, l]) => `<button type="button" class="g-btn" data-act="auto" data-until="${u}">${l}</button>`).join("")}</div></section>`;
      $("pauseCard").querySelector("button").focus();
      return;
    }
    renderPrefs();
  }
  function renderPrefs(focusKey) {
    $("pauseCard").innerHTML = `<section class="m-prefs"><h3>Settings</h3><p class="g-sub">These apply now and are kept for every match. More in Settings on the home screen.</p>
      <div class="m-prefs-list">${LIVE_PREFS.map(([k, label, hint]) => `<button type="button" class="m-pref" role="switch" aria-checked="${!!prefs[k]}" data-act="pref" data-key="${k}">
        <span><b>${label}</b>${hint ? `<small>${hint}</small>` : ""}</span><i aria-hidden="true"></i></button>`).join("")}
        <div class="m-pref m-pref-choice" role="group" aria-label="Autoplay speed"><span><b>Autoplay speed</b></span>
          <span class="m-seg">${[["watch", "Watch the ticker"], ["instant", "Instant"]].map(([v, l]) => `<button type="button" data-act="prefSpeed" data-value="${v}" aria-pressed="${prefs.autoplaySpeed === v}">${l}</button>`).join("")}</span></div>
      </div></section>`;
    const f = focusKey && $("pauseCard").querySelector(`[data-key="${focusKey}"]`);
    if (f) f.focus();
  }
  function setPref(key, value) {
    prefs = { ...prefs, [key]: value };
    writePrefs({ [key]: value });
    applyPrefs();
  }
  function applyPrefs() {
    $("hints").hidden = !prefs.hints;
    if (!prefs.timingBar) $("timing").hidden = true;
  }
  function showControls(tab) {
    if (pauseView === "card") savedCard = $("pauseCard").innerHTML;
    if (!tab) { pauseView = "card"; $("pauseCard").innerHTML = savedCard; $("controlsBtn").textContent = "Controls"; return; }
    pauseView = "controls";
    $("controlsBtn").textContent = "Scorecard";
    const C = CONTROLS[tab];
    const keys = (k) => k.split(" · ").map((x) => `<kbd>${x}</kbd>`).join("");
    const list = (rows) => `<dl>${rows.map(([k, v]) => `<dt>${keys(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;
    $("pauseCard").innerHTML = `
      <div class="m-controls-tabs" role="group" aria-label="Controls for">${Object.entries(CONTROLS).map(([id, c]) =>
        `<button type="button" class="g-btn" data-act="ctlTab" data-tab="${id}" aria-pressed="${id === tab}">${c.label}</button>`).join("")}</div>
      <div class="m-controls">
        <section><h3>Batting</h3>${list([[tab === "keyboard" ? "W A S D" : "Stick", `Aim the shot (${C.stick}): ${tab === "keyboard" ? "S" : "down"} straight, ${tab === "keyboard" ? "W" : "up"} behind, two keys for the angles between`], ...C.bat])}<p class="g-sub">Press the shot as the ball arrives: early or late timing shows on screen. ${tab === "touch" ? "With no foot tapped on, the length of the ball decides." : "With no footwork held, the length of the ball decides."}</p></section>
        <section class="m-shots"><h3>Shots</h3>${shotTable(tab)}</section>
        <section><h3>Bowling</h3>${list(C.bowl)}</section>
        <section><h3>Anytime</h3>${list(C.more)}</section>
      </div>`;
  }
  function resume() {
    paused = false;
    if (commentary) commentary.pause(false);
    $("pause").hidden = true;
    clock.frameReal = performance.now();
  }
  /* finish the match ball by ball with the simulator (game/match-sim.js) */
  function simulateRest() {
    if (!match || match.result) return;
    $("pause").hidden = true;
    paused = false;
    if (commentary) commentary.skip();
    timeouts = [];
    ballCtx = null;
    if (simRun) { simRun = null; $("sim").hidden = true; }
    simulateTo(match, "match");
    applyClock();
    emit("matchEnd", { result: match.result });
    showResult();
  }
  function restart() { clearSavedMatch(); destroy(true); active = createSession({ ...options, resume: null, skipIntro: true }); }
  function quit() { destroy(); onExit(); }

  /* ---------- stumps ---------- */
  /* The stumps and bails are real objects (game/wicket-physics.js): a ball
     into them is an impulse where it struck, and how they go comes from
     that (a spinner knocks one back, a fast yorker tears it out of the
     ground); gloves or a ball in the hand through the top for a run out or a
     stumping flick the bails off the way the hand was going.
     how: { pos, vel } a ball hitting them (returns the ball's velocity after),
          { dir } the way the hand goes through them. */
  const wicket = createWicketPhysics({ A: strikerStumps, B: bowlerStumps });
  function breakStumps(endKey, x, force = 0.45, how = {}) {
    if (how.pos && how.vel) return wicket.ballHit(endKey, how.pos, how.vel);
    wicket.knock(endKey, how.dir || { x: 0, z: endKey === "A" ? 1 : -1 }, Math.max(0.6, Math.min(1.4, force * 2)));
    return null;
  }
  function resetStumps() { wicket.reset(); }
  function updateFlying(dt) { wicket.step(dt); }

  /* ---------- the ball ---------- */
  const tmp = new THREE.Vector3();
  function updateBall(now) {
    const c = ballCtx;
    /* the white ring shows only while the ball is on its way down the pitch */
    ball.setHalo(false);
    if (!c) { ball.show(false); return; }
    const tau = now - c.releaseAt;
    /* the read (seam, spin, trail colour) once the delivery is known */
    if (c.delivery && c.readOf !== c.delivery) { c.readOf = c.delivery; ball.setRead(readOf(c.delivery), c.delivery, c.releaseAt); }
    if (tau < 0 || !c.delivery) {
      bowlerW.ballHold.getWorldPosition(tmp);
      ball.show(true); ball.hold(tmp); ball.trail.visible = false;
      return;
    }
    ball.show(true);
    ball.trail.visible = !!prefs.ballTrail;
    const F = c.fielding;
    if (!F && c.pad && tau >= c.pad.t) {
      /* off the pad: it drops and rolls a little towards point */
      const k = Math.min(0.9, tau - c.pad.t), a = c.pad.at;
      ball.place({ x: a.x - k * 0.9, y: Math.max(PITCH.ballRadius, a.y - k * 2.2 + k * k), z: a.z + k * 1.4 });
      return;
    }
    if (!F) {
      const s = c.delivery.samples, last = s[s.length - 1];
      const take = keeperTakeTime(c);
      if (c.result && c.result.kind === "bowled") {
        /* off the stumps it goes where the hit sent it (and stays on the tape for the replay) */
        if (c.deflect && tau >= c.stumpHitT) ball.place(sampleAt(c.deflect, tau));
        else ball.place(sampleAt(s, Math.min(tau, last.t)));
        return;
      }
      const keeper = fielders[0];
      /* on its own path all the way to the keeper's gloves (or past them) */
      const K = c.keep && !c.keepOff ? c.keep : null;
      if (tau < take || (K && !K.held)) {
        const p = sampleAt(pathOf(c), tau);
        const k = K && K.held ? THREE.MathUtils.smoothstep(tau, take - 0.25, take) : 0;
        ball.place({ x: p.x, y: p.y + (K && K.rest ? K.rest * k : 0), z: p.z }, now);
        ball.setHalo(tau <= last.t);
        return;
      }
      keeper.player.bones.prop_R.getWorldPosition(tmp);
      ball.place(tmp);
      return;
    }
    const t = now - c.contactAbs;
    const flight = flightOf(c).samples;
    if (F.kind === "caught") {
      /* The fielder is placed so his hands meet the ball on its own flight
         (planFielders), so the ball keeps its line all the way into them. Any
         height his hands could not reach it eases out over the last 0.3 s,
         then it sits in the hand. */
      if (t < F.t) {
        const p = sampleAt(flight, t);
        const k = THREE.MathUtils.smoothstep(t, F.t - 0.3, F.t);
        ball.place({ x: p.x, y: p.y + (F.handRest || 0) * k, z: p.z });
      } else {
        fielders[F.fielder].player.bones.prop_R.getWorldPosition(tmp);
        ball.place(tmp);
      }
      return;
    }
    if (F.kind === "boundary") { ball.place(sampleAt(flight, t)); return; }
    if (!c.throwInfo && t < F.collect + 0.02) {
      /* along its own line until it gets to him; a fumble pops up off his
         hands and drops in front of him; it goes into the hand in the last
         moment (the hand is set to meet it there), not a jump across */
      let p;
      if (t < F.t) p = sampleAt(flight, t);
      else if (F.fumble && F.collect > F.t + 0.05) {
        const u = (t - F.t) / (F.collect - F.t), v = F.vel || { x: 0, z: 0 }, sp = Math.hypot(v.x, v.z) || 1;
        const push = 0.55 * Math.sin(Math.PI * Math.min(1, u * 1.6)) * Math.min(1, u * 2);
        p = { x: F.at.x + (v.x / sp) * push, y: PITCH.ballRadius + 0.45 * Math.sin(Math.PI * Math.min(1, u * 1.4)), z: F.at.z + (v.z / sp) * push };
      } else p = { x: F.at.x, y: PITCH.ballRadius, z: F.at.z };
      fielders[F.fielder].player.bones.prop_R.getWorldPosition(tmp);
      const k = THREE.MathUtils.smoothstep(t, F.collect - 0.1, F.collect);
      ball.place({ x: p.x + (tmp.x - p.x) * k, y: p.y + (tmp.y - p.y) * k, z: p.z + (tmp.z - p.z) * k });
      return;
    }
    if (!c.throwInfo) { fielders[F.fielder].player.bones.prop_R.getWorldPosition(tmp); ball.place(tmp); return; }
    const th = c.throwInfo;
    if (c.overthrow && now >= c.overthrow.t0) {
      const o = c.overthrow, k = Math.min(1, (now - o.t0) / o.dur), e = 1 - (1 - k) * (1 - k);
      ball.place({ x: o.from.x + (o.to.x - o.from.x) * e, y: PITCH.ballRadius, z: o.from.z + (o.to.z - o.from.z) * e });
      return;
    }
    const endZ = ENDS[th.end].stumps;
    const span = Math.max(0.05, th.arriveAbs - 0.22 - th.releaseAbs);
    const k = Math.min(1, (now - th.releaseAbs) / span);
    const to = { x: 0, y: 0.8, z: endZ + (th.end === "A" ? -0.3 : 0.3) };
    const d = Math.hypot(to.x - th.from.x, to.z - th.from.z);
    ball.place({ x: th.from.x + (to.x - th.from.x) * k, y: th.from.y + (to.y - th.from.y) * k + Math.sin(Math.PI * k) * Math.min(6, d * 0.06), z: th.from.z + (to.z - th.from.z) * k });
  }

  /* ---------- players per frame ---------- */
  let clockDt = 0;
  let hitStopUntil = 0;           /* a well-struck ball: time nearly stops for a moment */
  /* idles start at each player's own point in the loop and run at his own
     pace, so eleven fielders don't breathe and shift their weight in step */
  const PHASED = new Set(["field_idle", "field_ready", "keeper_crouch"]);
  function loopClip(e, name, scale = 1) {
    if (e.seed == null) e.seed = Math.random();
    if (e.clip !== name) {
      e.action = e.player.play(name, { fade: 0.18 }); e.clip = name;
      if (PHASED.has(name)) e.action.time = e.seed * e.action.getClip().duration;
    }
    e.action.timeScale = scale * (PHASED.has(name) ? 0.88 + 0.24 * e.seed : 1);
  }
  /* A run from A to B that must arrive at t1: he gets up to speed over the
     first strides and eases down at the end (to a stop, or still moving into
     a pickup or a catch), instead of gliding at one speed from a standing
     start. Returns the fraction of the way covered and the speed now. */
  function runProfile(m, now, endFrac) {
    const T = Math.max(0.05, m.t1 - m.t0), D = m.from.distanceTo(m.to);
    if (!m.prof) {
      const ta = Math.min(0.45, T * 0.35), td = Math.min(0.35, T * 0.3);
      const vmax = D / Math.max(0.05, T - ta / 2 - td * (1 - endFrac) / 2);
      m.prof = { ta, td, vmax, vend: vmax * endFrac };
    }
    const { ta, td, vmax, vend } = m.prof;
    const u = THREE.MathUtils.clamp(now - m.t0, 0, T);
    let d, v;
    if (u < ta) { d = vmax * u * u / (2 * ta); v = vmax * u / ta; }
    else if (u < T - td) { d = vmax * (u - ta / 2); v = vmax; }
    else { const x = u - (T - td); d = vmax * (T - td - ta / 2) + vmax * x - (vmax - vend) * x * x / (2 * td); v = vmax - (vmax - vend) * x / td; }
    return { k: D > 1e-4 ? Math.min(1, d / D) : 1, speed: v, vmax };
  }
  /* The walk-in: as the bowler runs in, everyone fielding away from the bat
     walks a few paces in towards the striker, and strolls back to his mark
     once the ball is dead. Close catchers and the keeper stay put. */
  const WALK_IN_RATE = 1.3;                  /* m/s, a brisk walk */
  function walkInDir(e) {
    const H = strikerHand();
    const dx = BATTER_SPOT.x * H - e.base.x, dz = BATTER_SPOT.z - e.base.z, d = Math.hypot(dx, dz);
    return d > 1e-3 ? { x: dx / d, z: dz / d, d } : { x: 0, z: 0, d: 0 };
  }
  function updateWalkInFielder(e, now, dt) {
    if (e.walkIn == null) e.walkIn = 0;
    if (e.role !== "fielder" || !e.base) { e.walkIn = 0; return 0; }
    const dir = walkInDir(e);
    const c = ballCtx;
    const span = dir.d > 15 ? 1.6 + 1.6 * (e.seed ?? 0.5) : 0;
    let want;
    if ((phase === "runup" || phase === "live") && c) want = span * THREE.MathUtils.smoothstep(now - c.releaseAt, -2.4, -0.3);
    else if (phase === "field") want = e.walkIn;       /* the ball is in play: he stays where he is */
    else want = 0;
    const step = THREE.MathUtils.clamp(want - e.walkIn, -WALK_IN_RATE * dt, WALK_IN_RATE * dt);
    e.walkIn += step;
    return dt > 0 ? step / dt : 0;
  }
  /* the walk-in is only drawn on top of his spot; the moment he has to go
     somewhere (a chase, a catch, a throw to take) it becomes where he is */
  function bakeWalkIn(e) {
    if (!e.walkIn || e.walkIn < 0.01 || !e.base) { e.walkIn = 0; return; }
    const dir = walkInDir(e);
    const off = new THREE.Vector3(dir.x * e.walkIn, 0, dir.z * e.walkIn);
    e.pos.add(off);
    if (e.move && !e.move.baked) e.move.from.add(off);
    e.walkIn = 0;
  }
  function timedClip(e, name, at, now) {
    if (e.clip !== name) { e.action = e.player.play(name, { fade: 0.1, loop: false }); e.clip = name; e.action.timeScale = 0; }
    e.action.time = Math.max(0, Math.min(e.action.getClip().duration, now - at));
  }
  function faceTo(e, p, rate) {
    const want = Math.atan2(p.x - e.pos.x, p.z - e.pos.z);
    let d = want - e.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    e.yaw += d * rate;
  }
  /* who joins an appeal: the keeper and anyone fielding close to the bat */
  function appealsWith(e) {
    if (e.role === "keeper") return true;
    if (e.role !== "fielder") return false;
    return Math.hypot(e.pos.x, e.pos.z) < 16;
  }
  function updateFielder(e, now, dt) {
    const c = ballCtx;
    const ballLive = c && phase !== "setup";
    if (e.move && !e.move.baked) { bakeWalkIn(e); e.move.baked = true; }
    else if ((e.timed || e.override) && e.walkIn) bakeWalkIn(e);
    let gazeAt = null, gazeW = 0;
    /* a wicket: once his own part is done (a catch held, a throw in) each fielder
       within reach of the pitch jumps, punches the air and claps, a beat apart */
    const won = c && c.outcome && c.outcome.wicket && phase === "dead" && c.outcomeAt != null && e.role !== "bowler" && hasClip("field_celebrate");
    const busy = e.timed && now < e.timed.at + (e.action ? e.action.getClip().duration : 1.5);
    const celebrate = won && !busy && !(e.move && now < e.move.t1) && now - c.outcomeAt < 5 &&
      Math.hypot(e.pos.x, e.pos.z - PITCH.length / 2) < 40;
    if (celebrate) {
      const lag = 0.25 + (fielders.indexOf(e) % 5) * 0.12;
      const mid = V3(0, 0, PITCH.length / 2);
      faceTo(e, bowlerW ? bowlerW.root.position : mid, Math.min(1, dt * 5));
      if (e.move && now >= e.move.t1) e.pos.copy(e.move.to);
      if (now >= c.outcomeAt + lag) timedClip(e, "field_celebrate", c.outcomeAt + lag, now);
      else if (e.clip !== "field_celebrate") loopClip(e, "field_idle");
    } else if (e.timed && now >= e.timed.at && e.catchPose && !(e.timed.until && now >= e.timed.until)) {
      /* the catch: on the spot the hands meet the ball, turning square to it */
      const cp = e.catchPose;
      if (cp.startYaw == null) cp.startYaw = e.yaw;
      const k = THREE.MathUtils.smoothstep(now - e.timed.at, 0, cp.turn);
      const d = Math.atan2(Math.sin(cp.yaw - cp.startYaw), Math.cos(cp.yaw - cp.startYaw));
      e.yaw = cp.startYaw + d * k;
      e.pos.copy(cp.root);
      /* the jump: off the ground 0.3 s before the catch, down 0.25 s after */
      if (cp.lift > 0.02) {
        const up = (now - cp.catchAt) / 0.3 + 1, down = (now - cp.catchAt) / 0.25;
        e.pos.y = up <= 0 || down >= 1 ? 0 : cp.lift * (down < 0 ? Math.sin(Math.PI / 2 * up) : Math.cos(Math.PI / 2 * down));
      }
      timedClip(e, e.timed.name, e.timed.at, now);
    } else if (e.timed && now >= e.timed.at && !(e.timed.until && now >= e.timed.until)) {
      timedClip(e, e.timed.name, e.timed.at, now);
      if (e.face) faceTo(e, e.face(), Math.min(1, dt * 8));
    } else if (e.move && now >= e.move.t0 && now < e.move.t1) {
      /* into a pickup or a catch he is still moving at the end; anywhere else he pulls up */
      const { k, speed, vmax } = runProfile(e.move, now, e.timed ? 0.45 : 0);
      e.pos.lerpVectors(e.move.from, e.move.to, k);
      if (e.move.crouch) {
        /* the keeper going across with the line: still down in his crouch, square to the ball */
        loopClip(e, "keeper_crouch");
        if (e.catchPose) { const d = Math.atan2(Math.sin(e.catchPose.yaw - e.yaw), Math.cos(e.catchPose.yaw - e.yaw)); e.yaw += d * Math.min(1, dt * 8); }
        if (ballLive && e.player.setLookAt) e.player.setLookAt(ball.ball.position, 1);
        e.player.update(dt);
        e.player.root.position.copy(e.pos);
        e.player.root.rotation.y = e.yaw;
        e.player.root.scale.x = 1;
        return;
      }
      faceTo(e, e.move.to, Math.min(1, dt * 10));
      /* a short stroll is a walk; anything quicker is a run, its stride matched to the speed */
      if (vmax < 2.4) loopClip(e, "walk", THREE.MathUtils.clamp(speed / 1.2, 0.6, 1.8));
      else loopClip(e, "run", THREE.MathUtils.clamp(speed / 3.2, 0.75, 2.2));
      if (ballLive && phase === "field") { gazeAt = ball.ball.position; gazeW = 0.7; }
    } else if (c && c.appealAt != null && now >= c.appealAt && now - c.appealAt < 3.2 && !c.fielding && appealsWith(e)) {
      /* the appeal: the keeper and the close catchers go up with the bowler,
         each a beat apart, turned to the umpire */
      if (e.move && now >= e.move.t1) e.pos.copy(e.move.to);
      const lag = e.role === "keeper" ? 0.05 : 0.15 + (fielders.indexOf(e) % 4) * 0.08;
      faceTo(e, umpire ? umpire.root.position : V3(0, 0, PITCH.length + 2), Math.min(1, dt * 6));
      if (now >= c.appealAt + lag) timedClip(e, "appeal", c.appealAt + lag, now);
    } else {
      if (e.move && now >= e.move.t1) e.pos.copy(e.move.to);
      /* the batter until he plays it (walking in, they watch him, not the
         ball in the bowler's hand), then the ball */
      const watchBall = ballLive && phase !== "runup" && phase !== "live";
      const look = e.face ? e.face() : (watchBall ? ball.ball.position : { x: BATTER_SPOT.x * strikerHand(), z: BATTER_SPOT.z });
      /* a long way round (just jogged back to his spot, back to the batter):
         he turns briskly, not a slow spin on the spot in his crouch */
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(look.x - e.pos.x, look.z - e.pos.z) - e.yaw), Math.cos(Math.atan2(look.x - e.pos.x, look.z - e.pos.z) - e.yaw)));
      const walkV = updateWalkInFielder(e, now, dt);
      /* the ball in his own hands (the keeper's take of a left ball): it is
         right on top of him, so its bearing swings with his gloves and he spun
         round chasing it. Close in, he keeps the way he faces */
      const near = !e.face && Math.hypot(look.x - e.pos.x, look.z - e.pos.z) < 1.6;
      if (walkV < -0.3 && e.walkIn > 0.4) {
        /* strolling back to his mark: he turns and walks there */
        faceTo(e, { x: e.base.x, z: e.base.z }, Math.min(1, dt * 5));
      } else if (!near) faceTo(e, look, Math.min(1, dt * (off > 1.2 ? 9 : 4)));
      /* the keeper crouches for the ball; between balls he stands up */
      if (e.role === "keeper" && (phase === "setup" || phase === "runup" || phase === "live")) {
        const take = c && c.delivery && !c.fielding && !c.keepOff && !(c.keep && c.keep.name) ? c.releaseAt + keeperTakeTime(c) - 0.4 : null;
        if (take != null && now >= take && c.result && c.result.kind !== "bowled") {
          /* a ball passing well wide of him (down leg, or a thick edge) gets the full-length dive */
          if (c.keeperDive === undefined) {
            const b = sampleAt(c.delivery.samples, take - c.releaseAt + 0.4);
            const lx = (b.x - e.pos.x) * Math.cos(e.yaw) - (b.z - e.pos.z) * Math.sin(e.yaw);
            c.keeperDive = Math.abs(lx) > 0.8 && Math.abs(lx) < 2.4 && b.y < 1.3 && !c.stumpTried && hasClip("keeper_dive") ? { mirror: lx < 0 } : null;
          }
          timedClip(e, c.keeperDive ? "keeper_dive" : c.stumpTried && hasClip("take_break") ? "take_break" : "keeper_take", take, now);
        }
        else loopClip(e, "keeper_crouch");
      } else if (Math.abs(walkV) > 0.3) loopClip(e, "walk", THREE.MathUtils.clamp(Math.abs(walkV) / 1.2, 0.7, 1.3));
      else loopClip(e, phase === "runup" || phase === "live" ? "field_ready" : "field_idle");
      /* eyes on the ball once it's bowled (the keeper from the bowler's hand), on the batter before */
      if (e.role === "keeper" && c && (phase === "runup" || phase === "live")) { gazeAt = ball.ball.position; gazeW = 1; }
      else if (ballLive && phase !== "runup") { gazeAt = ball.ball.position; gazeW = 0.9; }
      else if (!e.face) { gazeAt = { x: look.x, y: 1.1, z: look.z }; gazeW = 0.6; }
    }
    if (gazeAt && e.player.setLookAt) e.player.setLookAt(gazeAt, gazeW);
    e.player.update(dt);
    e.player.root.position.copy(e.pos);
    if (e.walkIn) { const dir = walkInDir(e); e.player.root.position.x += dir.x * e.walkIn; e.player.root.position.z += dir.z * e.walkIn; }
    e.player.root.rotation.y = e.yaw;
    /* a dive to the right is the left one mirrored (the bowler keeps his own arm's mirror) */
    const mirrored = (e.catchPose && e.catchPose.mirror && e.timed && now >= e.timed.at) ||
      (e.role === "keeper" && e.clip === "keeper_dive" && c && c.keeperDive && c.keeperDive.mirror);
    if (e.role !== "bowler") e.player.root.scale.x = mirrored ? -1 : 1;
  }

  /* The non-striker. Between balls he stands easy at his end, bat down,
     facing the striker; as the ball is bowled he backs up a stride or two out
     of his crease, ready to run. */
  function updateNonStriker(model, now, dt) {
    if (!model || !model.manual || (shotActor && shotActor.player === model.player)) return;
    if (phase !== "setup" && phase !== "runup" && phase !== "live") return;
    const c = ballCtx;
    const home = { x: ENDS.B.ground.x * sideSign(), z: ENDS.B.ground.z };
    const p = model.root.position;
    /* he always faces down the pitch towards the striker. He used to turn to
       watch the bowler walk back to his mark, which is behind him, so between
       balls he stood with his back to the striker, facing the camera. */
    const yawWant = Math.PI;
    let clip = "bat_idle", backUp = 0, speed = 1;
    const tau = c ? now - c.releaseAt : null;
    if (c && phase !== "setup") {
      /* backing up: off as the bowler gathers, a couple of walking strides */
      const start = -0.55, dur = 1.0;
      const k = THREE.MathUtils.clamp((tau - start) / dur, 0, 1);
      backUp = 1.1 * k;
      /* the batters' own walk, bat in hand (the fielders' walk has no bat in it,
         so the bat jumped to its rest pose mid-stride) */
      if (k > 0 && k < 1) { clip = "walk_in"; speed = 0.92; }
    }
    p.x += (home.x - p.x) * Math.min(1, dt * 4);
    p.z = home.z - backUp;
    if (c) c.nsBack = backUp;
    const d = Math.atan2(Math.sin(yawWant - model.root.rotation.y), Math.cos(yawWant - model.root.rotation.y));
    model.root.rotation.y += d * Math.min(1, dt * 5);
    if (model._nsClip !== clip || !model.player.action || model.player.action.getClip().name !== clip) {
      model._nsClip = clip;
      model.player.play(clip, { fade: 0.3 }).timeScale = speed;
    }
  }

  /* Who watches what: everyone's head follows the ball once it is bowled
     (rig setLookAt), on top of the clips. A shot clip keeps its own head
     until the ball is hit; then the batter watches where it went. */
  function setGazes(now) {
    const c = ballCtx;
    const seen = c && ball.ball.visible ? ball.ball.position : null;
    if (!seen) return;
    const tau = now - c.releaseAt;
    const afterRelease = (phase === "live" || phase === "field" || phase === "dead") && tau > 0.05;
    /* a cutscene actor (a celebration, raising the bat, walking off) and an appeal keep their own heads */
    const acting = (p) => shotActor && shotActor.player === p;
    const appealing = (c.appealAt != null && now - c.appealAt < APPEAL_HOLD) || (c.reactAt != null && now - c.reactAt < REACT_HOLD);
    if (c.modelA && c.modelA.player.setLookAt && !acting(c.modelA.player)) {
      const ph = c.bat && c.bat.phase;
      let w = 0;
      if (c.modelA.manual) w = phase === "field" ? 0.6 : 0;
      else if (ph === "stance" || ph === "backlift" || ph === "stride") w = phase === "runup" || phase === "live" ? 0.9 : 0;
      else if (ph === "swing") w = c.contactAbs != null && now > c.contactAbs + 0.2 ? 0.85 : 0;
      else if (ph === "leave") w = c.bat.duck ? 0.25 : 0.6;
      if (w) c.modelA.player.setLookAt(seen, w);
    }
    /* the non-striker and the bowler follow the ball only while it is in play:
       once it is dead the non-striker stopped staring down at it by the
       stumps, and the bowler walking back no longer looked over his shoulder */
    const inPlay = (phase === "live" || phase === "field") && !c.outcome;
    if (c.modelB && c.modelB.player.setLookAt && afterRelease && inPlay && !acting(c.modelB.player)) c.modelB.player.setLookAt(seen, 0.8);
    if (bowlerW && bowlerW.player.setLookAt && tau > 0.25 && inPlay && !appealing && !acting(bowlerW.player)) bowlerW.player.setLookAt(seen, 0.8);
    if (afterRelease && clock.game > umpireSignalUntil) {
      if (umpire && umpire.setLookAt) umpire.setLookAt(seen, 0.8);
      if (legUmpire && legUmpire.setLookAt) legUmpire.setLookAt(seen, 0.8);
    }
  }
  /* Every person on the field turns about the vertical only, and all the code
     below sets root.rotation.y alone. If anything leaves a root with pitch or
     roll in its Euler angles (a quaternion put back in the wrong order, as
     replays and reviews used to do), each "rotation.y = ..." after it turns the
     player the opposite way: the bowler ran in and stood at his mark facing
     the camera, the non-striker faced away from the striker and the batter
     took guard facing the keeper, and no fix to their facing ever held.
     This puts it right before anyone is turned this frame. */
  let uprightFixes = 0;
  function keepUpright() {
    const roots = [...batters.map((b) => b.root), ...fielders.map((e) => e.player.root)];
    if (bowlerW) roots.push(bowlerW.root);
    if (umpire) roots.push(umpire.root);
    if (legUmpire) roots.push(legUmpire.root);
    for (const r of roots) if (uprightYaw(r)) uprightFixes += 1;
  }
  function updateFigures(now, dt) {
    const c = ballCtx;
    keepUpright();
    setGazes(now);
    /* Between balls and while a ball is bowled the bowler belongs to his own
       run-up controller, whatever else last drove him: a skipped cutscene's
       celebration, taking a throw at his stumps, a fielding move or an appeal.
       Before, any of those left in charge kept him standing at the crease
       (facing the camera, ball in hand) while the next ball was set up. */
    const bowling = phase === "setup" || phase === "runup" || phase === "live";
    const be = fielders[fielders.length - 1];
    if (bowling) {
      if (be && (be.override || be.timed || be.move || be.catchPose)) { be.override = false; be.timed = null; be.move = null; be.catchPose = null; be.face = null; be.clip = null; }
      if (bowlerW && shotActor && shotActor.player === bowlerW.player) shotActor = null;
    }
    for (const e of fielders) {
      if (e.role === "bowler" && !e.override) continue;
      updateFielder(e, now, dt);
    }
    if (bowling && bowlerW) {
      bowlerW.update(c ? now - c.releaseAt : -99, null);
      if (be) { be.pos.copy(bowlerW.root.position); be.yaw = bowlerW.root.rotation.y; }
    } else if (bowlerW && shotActor && shotActor.player === bowlerW.player) {
      bowlerW.player.update(dt);
    } else if (bowlerW && c && ((c.appealAt != null && now - c.appealAt < APPEAL_HOLD) || (c.reactAt != null && now >= c.reactAt && now - c.reactAt < REACT_HOLD)) && !fielders[fielders.length - 1]?.override) {
      /* the appeal clip turns him from the batter round to the umpire; it is
         made for an unturned root, so a bowler already turned round watching
         the batter (root at PI) would have started it facing the camera */
      if (!c.appealPlayed) { c.appealPlayed = true; bowlerW.root.rotation.y = 0; bowlerW.player.play(c.appealAt != null ? "appeal" : c.reactClip, { fade: 0.2, loop: false }); }
      bowlerW.player.update(dt);
    } else if (bowlerW && !fielders[fielders.length - 1]?.override) {
      /* the appeal is over: he stops facing the umpire and walks back (before,
         he held the appeal pose through the whole review and decision) */
      if (c && c.appealPlayed && !c.appealResumed) { c.appealResumed = true; bowlerW.resume(0); }
      bowlerW.update(c ? now - c.releaseAt : -99, c && c.outcomeAt != null ? c.outcomeAt - c.releaseAt + 0.4 : null);
      const be = fielders[fielders.length - 1];
      if (be) { be.pos.copy(bowlerW.root.position); be.yaw = bowlerW.root.rotation.y; }
    }
    if (!batters.length) { if (umpire) umpire.update(dt); return; }
    /* batters: the striker plays his shot, then both run */
    const running = c && phase === "field" && (c.runner.target > 0 || c.runner.p > 0) && now >= c.contactAbs + RUN_DELAY;
    if (c && c.modelA && c.modelB) {
      if (running) {
        const dv = divers(c);
        for (const [model, startEnd] of [[c.modelA, "A"], [c.modelB, "B"]]) {
          model.setManual(true);
          const pos = runnerZ(c.runner.p, startEnd);
          /* the non-striker was already backing up: no jump back to his crease */
          if (startEnd === "B" && c.nsBack) pos.z -= c.nsBack * (1 - THREE.MathUtils.smoothstep(now - (c.contactAbs + RUN_DELAY), 0, 0.6));
          /* round the wicket the bowler's-end ground is on the other side */
          if (sideSign() < 0) pos.x -= 2 * ENDS.B.ground.x * Math.max(0, Math.min(1, (pos.z - ENDS.A.ground.z) / (ENDS.B.ground.z - ENDS.A.ground.z)));
          const moving = Math.abs(c.runner.p - c.runner.target) > 1e-6;
          model.root.position.set(pos.x, 0, pos.z);
          const goingB = moving ? (c.runner.target > c.runner.p) === (pos.heading === "B") : pos.heading === "B";
          /* once the running stops each batter turns back to face down the
             pitch: the one at the bowler's end looks at the striker's end */
          const yaw = moving ? (goingB ? 0 : Math.PI) : (pos.z > PITCH.length / 2 ? Math.PI : 0);
          model.root.rotation.y += Math.atan2(Math.sin(yaw - model.root.rotation.y), Math.cos(yaw - model.root.rotation.y)) * Math.min(1, dt * 10);
          /* diving: flat out for the crease, and he stays down until the ball is dead */
          if (dv[startEnd]) {
            if (model.player.action !== model._dive) {
              model._dive = model.player.play("batter_dive", { fade: 0.08, loop: false });
              model._dive.timeScale = 1.15;
              model._diveYaw = moving ? yaw : model.root.rotation.y;     /* the way he was running */
            }
            model.root.rotation.y = model._diveYaw;
            model._run = null;
          } else if (moving) { if (model.player.action !== model._run) { model._run = model.player.play("batter_run", { fade: 0.15 }); } model._run.timeScale = 1.8; }
          else if (model._run) { model.player.play("bat_idle", { fade: 0.25 }); model._run = null; }
        }
      }
      /* coming down the track: the striker is carried towards the bowler (and
         back to where the ball is met when he connects) */
      if (c.advOff) c.modelA.root.position.z -= c.advOff;
      unGuard(c.modelA);
      /* a moment after the ball is dead (his finish held first) he relaxes */
      if (phase === "dead" && !running && c.outcomeAt != null && now - c.outcomeAt > 1.2 && !(c.bat && c.bat.phase === "bowled")) {
        if (!c.modelA.manual && !c.advOff) c.modelA.setManual(true);
        relaxStriker(c.modelA, now, dt);
      }
      if (!c.modelA.manual) c.modelA.update(dt, c, now);
      else c.modelA.update(dt);
      if (c.advanced && !running) {
        const go = THREE.MathUtils.smoothstep(now - c.advanceAt, 0, 0.55) * 1.35;
        const r = c.result;
        const met = r && (r.kind === "hit" || r.kind === "edge" || r.kind === "caught");
        const contact = c.releaseAt + c.plan.t;
        let off = met ? go * (1 - THREE.MathUtils.smoothstep(now, contact - 0.35, contact - 0.05)) : go;
        if (c.scramble != null) off = Math.max(0.2, 1.22 - c.scramble - BATTER_SPOT.z);
        c.advOff = off;
        c.modelA.root.position.z += off;
      } else c.advOff = 0;
      /* standing across the crease: eased there, held once the ball is played */
      if (!running) easeGuard(c.modelA, !userBatting() ? 0 : c.press && c.guard != null ? c.guard : guardMetres(), dt);
      else c.modelA._g = c.modelA._gAt = 0;
      if (!running) updateNonStriker(c.modelB, now, dt);
      c.modelB.update(dt);
    } else {
      const inn = match && match.current;
      const ns = inn && modelOf.get(inn.nonStriker);
      updateWalkIn(now);
      if (ns && ns.manual && phase === "setup" && !(walkIn && walkIn.model === ns)) updateNonStriker(ns, now, dt);
      const st = inn && userBatting() && modelOf.get(inn.striker);
      if (st) unGuard(st);
      for (const b of batters) b.update(dt, null, now);
      if (st) easeGuard(st, guardMetres(), dt);
    }
    if (shotActor && shotActor.walk) shotActor.root.position.addScaledVector(shotActor.walk, dt);
    if (umpire) umpire.update(dt);
    if (legUmpire) legUmpire.update(dt);
  }

  function updateTarget(dt) {
    if (!target.visible || userBatting() || phase !== "setup") { if (target.visible) target.position.set(bowlPlan.x, 0.02, bowlPlan.z); return; }
    const aim = currentAim();
    const H = strikerHand();
    bowlPlan.x = THREE.MathUtils.clamp(bowlPlan.x + aim.x * dt * 0.6, H > 0 ? -1.2 : -0.9, H > 0 ? 0.9 : 1.2);
    bowlPlan.z = THREE.MathUtils.clamp(bowlPlan.z - aim.y * dt * 2.4, 0.3, bowlPlan.kind === "spin" ? 6.5 : 10.5);
    target.position.set(bowlPlan.x, 0.02, bowlPlan.z);
    lengthLine.position.x = -bowlPlan.x;
    ringMat.opacity = 0.75 + 0.2 * Math.sin(clock.game * 6);
  }

  const camHips = new THREE.Vector3();
  const CAM_GAP = 40;
  function updateCamera(dt, now) {
    let targetPos, targetLook, targetFov;
    if (cam.mode === "cine") {
      const t = now - cineStart;
      const a = 2.5 + t * 0.11;
      const r = 78 - Math.min(t, 20) * 1.2;
      targetPos = new THREE.Vector3(Math.sin(a) * r, 30 - Math.min(t, 20) * 0.7, 10 + Math.cos(a) * r);
      targetLook = new THREE.Vector3(0, 1.5, 10);
      targetFov = 34;
    } else if (cam.mode === "shot" && cam.shot) {
      const v = cam.shot.at(now);
      targetPos = v.pos; targetLook = v.look; targetFov = v.fov;
    } else if (cam.mode === "replay" && replayView) {
      targetPos = replayView.cam.pos; targetLook = replayView.cam.look; targetFov = replayView.cam.fov;
      if (replayView.follow) {
        /* a high camera at cover keeps the ball in the middle of the frame */
        const b = ball.ball.position;
        targetLook = V3(b.x, Math.max(0.4, b.y * 0.85), b.z);
        targetPos = V3(-22 + b.x * 0.35, 9 + Math.max(0, b.y) * 0.35, 4 + b.z * 0.35);
        targetFov = THREE.MathUtils.radToDeg(2 * Math.atan((7 + Math.max(0, b.y) * 0.4) / targetPos.distanceTo(targetLook)));
      }
    } else if (cam.mode === "stand") {
      const t = now - cam.standAt;
      const a = cam.standA;
      targetPos = V3(Math.sin(a) * 74, 25, PITCH.length / 2 + Math.cos(a) * 74);
      /* the look sweeps slowly from one side of the square to the other and back */
      const sweep = a + Math.PI + Math.sin(t * 0.045) * 0.55;
      /* across the ground at the far stands: the summary sits in the middle
         of the frame, the stands and the roofs round its edges */
      targetLook = V3(Math.sin(sweep) * 40, 9, PITCH.length / 2 + Math.cos(sweep) * 40);
      targetFov = 50;
    } else if (cam.mode === "umpire") {
      /* from the leg side, clear of the non-striker */
      const u = umpire ? umpire.root.position : V3(0.3, 0, PITCH.length + 1.9);
      targetPos = V3(u.x + 3.1, 1.75, u.z - 4.4); targetLook = V3(u.x, 1.4, u.z); targetFov = 20;
    } else if (cam.mode === "screen") {
      /* high enough to see over the roof edge to the whole screen */
      targetPos = new THREE.Vector3(0, 30, 0); targetLook = new THREE.Vector3(0, 54.5, 123); targetFov = 15.5;
    } else if (cam.mode === "follow" && ballCtx) {
      const b = ball.ball.position;
      targetLook = new THREE.Vector3(b.x, Math.max(0.3, b.y * 0.8), b.z);
      targetPos = new THREE.Vector3(b.x * 0.3, 22 + Math.max(0, b.y) * 0.4, 52 + b.z * 0.12);
      const radial = Math.hypot(targetPos.x, targetPos.z);
      if (radial > 58) { targetPos.x *= 58 / radial; targetPos.z *= 58 / radial; }
      const reach = targetPos.distanceTo(targetLook);
      targetFov = THREE.MathUtils.radToDeg(2 * Math.atan((11 + Math.max(0, b.y) * 0.5) / reach));
    } else {
      /* console-style bowler cam: between balls it sits back behind the
         bowler's mark, wide; as he runs in it travels with him, dropping and
         closing in, and settles just over the umpire's head as he lets go */
      /* it rides behind the bowler's body (his hips, not the clip's fixed root),
         a set gap back, so he runs away from it into the frame and is never
         overtaken; wide enough to see the whole approach (the wider, calmer
         default view sports games settled on for batting) */
      const wide = baseFov();
      const hips = bowlerW && bowlerW.player && bowlerW.player.bones && bowlerW.player.bones.hips;
      if (hips) hips.getWorldPosition(camHips); else camHips.set(0, 1, bowlerW ? bowlerW.root.position.z : PITCH.length + 14);
      const running = ballCtx && (phase === "runup" || phase === "live") && hips && !prefs.camFixed;
      /* between balls it holds back at the top of the stand; in the run-up it rides
         a set gap behind the bowler's body, so he is never overtaken */
      const z = !running ? BOWLER_CAM.start.z : THREE.MathUtils.clamp(camHips.z + CAM_GAP, BOWLER_CAM.end.z, BOWLER_CAM.start.z);
      const t = (BOWLER_CAM.start.z - z) / (BOWLER_CAM.start.z - BOWLER_CAM.end.z);
      targetPos = V3(THREE.MathUtils.lerp(BOWLER_CAM.start.x, BOWLER_CAM.end.x, t), THREE.MathUtils.lerp(BOWLER_CAM.start.y, BOWLER_CAM.end.y, t), z);
      /* the frame: the striker in the middle, the far stands across the top and,
         running in, the bowler from his boots up in the bottom */
      const pts = [V3(0, 0, 1.2), V3(0, 2.1, -1), V3(-3, 0, -1.5), V3(3, 0, -1.5), FAR_STAND];
      if (running) pts.push(V3(camHips.x, 0, camHips.z + 0.6), V3(camHips.x, camHips.y + 1.2, camHips.z));
      else pts.push(V3(0, 0, PITCH.length - 2));
      const f = frameOn(targetPos, pts, running ? 1.06 : 1.04);
      targetLook = f.look; targetFov = f.fov;
      if (phase === "setup" && !userBatting() && match) {
        /* bowling: stand over the umpire's shoulder looking down at the target */
        targetPos = V3(0.3, 7.8, 33); targetLook = V3(0.1, 0.3, 5.5); targetFov = wide * 1.2;
      }
    }
    /* the bowler cam glides (slower), the others keep up with the play */
    /* the bowler cam keeps pace with the run-up (a slow glide fell behind and
       then rushed ahead); between balls it eases back to the mark */
    const glide = cam.mode === "broadcast" ? (phase === "runup" || phase === "live" ? 6 : 1.6) : cam.mode === "follow" ? 2.6 : 5;
    let rate = settings.reduceMotion ? 1 : Math.min(1, dt * glide);
    let lookRate = settings.reduceMotion ? 1 : Math.min(1, dt * (cam.mode === "follow" ? 7 : 5));
    if (cam.snap) { rate = lookRate = 1; cam.snap = false; }
    cam.pos.lerp(targetPos, rate);
    cam.look.lerp(targetLook, lookRate);
    cam.fov += (targetFov - cam.fov) * rate;
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
    if (cam.shake > 0.001) {
      camera.rotateX((Math.random() - 0.5) * cam.shake * 0.02);
      camera.rotateY((Math.random() - 0.5) * cam.shake * 0.02);
      cam.shake *= Math.max(0, 1 - dt * 9);
    }
    if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
    const d = camera.position.distanceTo(ball.ball.position);
    /* only far off (a broadcast view of the outfield) is it kept from shrinking to nothing */
    const minSize = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.0055;
    ball.ball.scale.setScalar(Math.max(1, minSize / (PITCH.ballRadius * 2)));
  }

  /* ---------- loop ---------- */
  let raf = 0;
  function frame(real) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    frameWatch.tick((real - clock.frameReal) / 1000);
    /* never backwards: a frame stamped before the last update (a stalled or
       background tab) used to run the game clock back */
    const dtReal = Math.max(0, Math.min(0.05, (real - clock.frameReal) / 1000));
    clock.frameReal = real;
    tick(dtReal);
  }
  function tick(dtReal) {
    pollPad();
    if (performance.now() < hitStopUntil) dtReal *= 0.12;
    if (!paused) clock.game += dtReal;
    const now = clock.game;
    const dt = paused ? 0 : dtReal;
    clockDt = dt;
    /* the batting ring swaps the feet for Go back once the ball is in play */
    const ringPhase = phase === "field" ? "field" : "";
    if (batRing && batRing.dataset.phase !== ringPhase) batRing.dataset.phase = ringPhase;
    if (!paused && batters.length && replayView) {
      pitchCursor.visible = false;
      runTimeouts(now);
      showReplay(now);
      updateWorld(now, dt);
    } else if (!paused && pre.busy) {
      /* before the first ball: the staff, the toss party, the walk out */
      runTimeouts(now);
      pre.update(now, dt);
      updateDugout(dt);
      updateWorld(now, dt);
    } else if (!paused && batters.length) {
      updateLogic(now);
      /* keep the tape running into the first moments of an appeal (the impact, the shout) */
      if (ballCtx && (phase === "runup" || phase === "live" || phase === "field" || (phase === "appeal" && now - ballCtx.appealAt < 1.2))) tape.record(now);
      updateFigures(now, dt);
      updateDugout(dt);
      updateBall(now);
      updateFlying(dt);
      updateWorld(now, dt);
      updateTarget(dt);
      updatePitchCursor(now);
      fieldMap.update(fielders.map((e) => ({ x: e.pos.x, z: e.pos.z, role: e.role })),
        batters.map((b) => ({ x: b.root.position.x, z: b.root.position.z })),
        ball.ball.visible ? { x: ball.ball.position.x, z: ball.ball.position.z } : null);
    }
    updateCamera(dtReal, now);
    renderer.render(scene, camera);
  }
  function onVisibility() { if (document.hidden) pause(); }
  document.addEventListener("visibilitychange", onVisibility);

  function destroy(restarting = false) {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(raf);
    if (outroSong) { outroSong.stop(); outroSong = null; }
    audio.stop();
    if (commentary) commentary.stop();
    if (director) director.destroy();
    cutscenes.destroy();
    pre.destroy();
    input.dispose();
    events.clear();
    document.removeEventListener("visibilitychange", onVisibility);
    resizeObserver.disconnect();
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) [].concat(obj.material).forEach((m) => { if (m.map && !m.map.isCanvasTexture) m.map.dispose(); m.dispose(); });
    });
    renderer.dispose();
    host.innerHTML = "";
    host.hidden = true;
    html.classList.remove("game-on");
    if (!restarting) window.dispatchEvent(new Event("wcc:game-end"));
    if (active && active.destroy === destroy) active = null;
  }

  clock.frameReal = performance.now();
  raf = requestAnimationFrame(frame);
  if (options.resume) { phase = "cinematic"; resumeMatch(options.resume); }
  else if (quick) {
    if (skipIntro || QUICK_TOSS) { phase = "cinematic"; cineStart = clock.game; cam.mode = "cine"; setCastVisible(false); audio.startAmbience(); showToss(); } else startIntro();
  } else {
    const startButtons = [...$("intro").querySelectorAll('[data-act="batFirst"], [data-act="bowlFirst"]')];
    startButtons.forEach((b) => { b.disabled = true; });
    startButtons[0].textContent = "Loading players…";
    playersReady.finally(() => {
      if (destroyed) return;
      startButtons.forEach((b) => { b.disabled = false; });
      startButtons[0].textContent = "Bat first";
      if (!panelOpen() || panelOpen() === $("intro")) startButtons[0].focus();
    });
  }

  return {
    ready: playersReady, destroy, events,
    debug: {
      get match() { return match; }, simulateRest, get outroSong() { return outroSong; }, sessionBreak,
      /* the people and the ball, for the behaviour probe */
      get ballPos() { return ball.ball.position; }, get umpire() { return umpire; }, get legUmpire() { return legUmpire; }, get bowlerW() { return bowlerW; },
      get strikerModel() { return match && match.current ? modelOf.get(match.current.striker) : null; }, get nonStrikerModel() { return match && match.current ? modelOf.get(match.current.nonStriker) : null; },
      get shotActor() { return shotActor; }, get uprightFixes() { return uprightFixes; }, strikerHand: () => strikerHand(), director, cutscenes, chooseBowler, showBowlerPick, switchSide, applyClock, fieldMap, openField, setUserField, get fieldPlan() { return fieldPlan; }, get phase() { return phase; }, commentary, runToss, showToss, get now() { return clock.game; }, get paused() { return paused; }, get timeouts() { return timeouts.length; }, get pending() { return timeouts.map((t) => [+t.at.toFixed(2), String(t.fn).slice(0, 60)]); }, get ballCtx() { return ballCtx; }, fielders, get batters() { return batters; },
      camera, scene, renderer, bowlPlan, begin, callRun, sendBack, bowlPress, lockRelease, startShot, endShot, dugoutCast, reserveCast, handOffset, scenesFor, planFielders, updateFielder, startHighlight, stopReplay, get lastBall() { return lastBall; },
      appealFlow, runOutFlow, padHit, tape, reviews, skipNow, answerReview, autoplay, showBreak, requestDeclare, followOnChoice, startNextDay, get prefs() { return prefs; }, get simRun() { return simRun; }, advanceDown, get replayView() { return replayView; }, get cam() { return cam; }, wicket, breakStumps,
      shotPerfect(shot, offset = 0, aim) { const c = ballCtx; if (aim) { input.state.padAim.x = aim.x; input.state.padAim.y = aim.y; } playShot(shot, c.releaseAt + c.plan.t - SWING_LEAD[shot] + offset); input.state.padAim.x = input.state.padAim.y = 0; },
      advance(seconds) { const p = paused; paused = false; for (let t = 0; t < seconds; t += 1 / 60) tick(1 / 60); paused = p; clock.frameReal = performance.now(); }
    }
  };
}
