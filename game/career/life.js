/* ==========================================================================
   Career Mode daily life: time, condition, training, workload and injury.
   Pure functions over the save; the store calls them, the UI reads them.

   A day has waking hours. School (weekdays in term), matches and other
   compulsory events take their share; the rest is the player's to plan:
   training for their own role, recovery, family, friends, the feed.

   Hidden state (0-100) drives everything; the UI shows only a few readable
   signals (freshness, readiness, mood, workload, relationships).
   Probabilities live in TUNING so they can be changed without code.
   ========================================================================== */
import { addDays, daysBetween, weekday, toDate } from "./models.js";

export const TUNING = {
  wakingHours: 15,
  schoolHours: 7,
  /* injuries: a small chance per session or match, independent of workload,
     plus extra risk only when the recent load spikes on a tired body */
  incidentPerSession: 0.0025, incidentPerMatch: 0.006,
  spikeRisk: 0.025,            /* added at the worst spike and fatigue */
  severity: { minor: 0.74, moderate: 0.23, severe: 0.03 }
};

/* ---------- random numbers that repeat for the same save and day ---------- */
export function rngFor(seed, iso, salt = 0) {
  let a = (seed ^ (toDate(iso).getTime() / 86400000) * 2654435761 ^ salt * 40503) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- attributes: the player's own role is trainable; the other drifts ---------- */
const PACE = /fast|medium/i;
export function bowlingStyle(type) {
  if (!type) return null;
  if (/fast-medium|fast/i.test(type) && !/medium \//i.test(type)) return "pace";
  if (PACE.test(type)) return "seam";
  if (/off-spin/i.test(type)) return "offspin";
  if (/leg-spin/i.test(type)) return "legspin";
  if (/wrist/i.test(type)) return "wristspin";
  return "orthodox";
}
const SKILLS = {
  batting: [["technique", "Technique"], ["vsPace", "Against pace"], ["vsSpin", "Against spin"], ["power", "Power"], ["running", "Strike rotation"], ["temperament", "Temperament"]],
  pace: [["rhythm", "Run-up rhythm"], ["pace", "Pace"], ["accuracy", "Line and length"], ["movement", "Seam and swing"], ["variations", "Yorkers and bouncers"], ["death", "Death bowling"]],
  seam: [["accuracy", "Line and length"], ["movement", "Seam and swing"], ["cutters", "Cutters"], ["variations", "Variations"], ["control", "Control"]],
  offspin: [["revs", "Revolutions"], ["flight", "Flight and dip"], ["drift", "Drift"], ["turn", "Turn"], ["paceVar", "Pace variation"], ["control", "Control"]],
  legspin: [["revs", "Revolutions"], ["googly", "Googly"], ["flipper", "Flipper"], ["flight", "Flight and dip"], ["drift", "Drift"], ["control", "Control"]],
  orthodox: [["revs", "Revolutions"], ["flight", "Flight and dip"], ["arm", "Arm ball"], ["turn", "Turn"], ["paceVar", "Pace variation"], ["control", "Control"]],
  wristspin: [["revs", "Revolutions"], ["wrong", "Wrong'un"], ["flight", "Flight and dip"], ["drift", "Drift"], ["turn", "Turn"], ["control", "Control"]],
  keeping: [["gloves", "Glove work"], ["standUp", "Standing up"], ["standBack", "Standing back"]],
  universal: [["fielding", "Ground fielding"], ["catching", "Catching"], ["throwing", "Throwing accuracy"], ["fitness", "Strength"], ["endurance", "Endurance"], ["mobility", "Mobility"]]
};
export function skillGroups(profile) {
  const groups = [];
  if (profile.role === "Batter") groups.push(["Batting", "batting", SKILLS.batting]);
  else groups.push([`Bowling · ${profile.bowlingType}`, bowlingStyle(profile.bowlingType), SKILLS[bowlingStyle(profile.bowlingType)]]);
  if (profile.keeps) groups.push(["Wicketkeeping", "keeping", SKILLS.keeping]);
  groups.push(["Fielding and fitness", "universal", SKILLS.universal]);
  return groups;
}
export function createAttributes(profile, seed) {
  const r = rngFor(seed, "2026-06-01", 7);
  const out = { primary: {}, keeping: {}, universal: {}, secondary: 0 };
  const [, key, list] = skillGroups(profile)[0];
  list.forEach(([k]) => { out.primary[k] = Math.round(34 + r() * 12); });
  out.primaryKey = key;
  if (profile.keeps) SKILLS.keeping.forEach(([k]) => { out.keeping[k] = Math.round(30 + r() * 10); });
  SKILLS.universal.forEach(([k]) => { out.universal[k] = Math.round(30 + r() * 12); });
  /* the other discipline: one slow-moving number, never trained directly */
  out.secondary = Math.round(14 + r() * 8);
  out.secondaryCap = 38;
  return out;
}
export const secondaryLabel = (profile) => (profile.role === "Batter" ? "Bowling (secondary)" : "Batting (secondary)");

/* ---------- the session catalogue, filtered by role ---------- */
const S = (id, label, copy, hours, intensity, trains, parts, extra = {}) => ({ id, label, copy, hours, intensity, trains, parts, kind: "training", ...extra });
const BATTING = [
  S("bat-nets", "Batting nets", "Technical batting against net bowlers.", 2, 6, ["technique", "vsPace", "vsSpin"], ["hand", "back"]),
  S("bat-footwork", "Footwork and balance", "Front and back foot, playing late, head still.", 1.5, 4, ["technique", "vsSpin"], ["ankle"]),
  S("bat-pace", "Pace bowling practice", "Bowling machine and quicks off a shortened run.", 1.5, 6, ["vsPace", "temperament"], ["hand"]),
  S("bat-spin", "Spin bowling practice", "Using the feet, sweeping and playing with soft hands.", 1.5, 5, ["vsSpin"], ["hand"]),
  S("bat-short", "Short ball and movement", "Leaving, ducking and playing late off the seam.", 1, 6, ["vsPace", "temperament"], ["hand", "head"]),
  S("bat-power", "Power hitting", "Range hitting and boundary options.", 1.5, 8, ["power"], ["back", "hand"]),
  S("bat-running", "Strike rotation and running", "Calling, turning and running hard between wickets.", 1, 6, ["running"], ["leg", "ankle"]),
  S("bat-scenario", "Building an innings", "Match scenarios: seeing off a new ball, finishing a chase.", 2, 5, ["temperament", "technique"], ["back"])
];
const PACE_BOWL = [
  S("bowl-rhythm", "Run-up and rhythm", "Smooth approach, strong gather.", 1, 6, ["rhythm"], ["leg", "back"]),
  S("bowl-length", "Line and length", "A single stump and target areas.", 1.5, 6, ["accuracy"], ["shoulder", "back"]),
  S("bowl-swing", "Seam and swing", "Seam position, wobble seam and conventional swing.", 1.5, 6, ["movement"], ["shoulder"]),
  S("bowl-yorkers", "Yorkers and bouncers", "Hitting the base of the stumps and the surprise short ball.", 1, 8, ["variations"], ["shoulder", "back", "side"]),
  S("bowl-slower", "Slower balls", "Off-cutters, knuckle balls and back-of-the-hand.", 1, 5, ["variations"], ["shoulder"]),
  S("bowl-death", "Death bowling", "Executing under pressure at the end of an innings.", 1.5, 8, ["death", "variations"], ["shoulder", "back", "side"])
];
const SEAM_BOWL = [
  S("bowl-length", "Line and length", "A single stump and target areas.", 1.5, 6, ["accuracy"], ["shoulder", "back"]),
  S("bowl-swing", "Seam and swing", "Seam position and swing both ways.", 1.5, 6, ["movement"], ["shoulder"]),
  S("bowl-cutters", "Cutters", "Rolling the fingers across the seam.", 1, 5, ["cutters"], ["shoulder"]),
  S("bowl-variations", "Variations and control", "Changes of pace and hitting the plan.", 1.5, 6, ["variations", "control"], ["shoulder", "back"])
];
const SPIN = (style) => {
  const common = [
    S("spin-grip", "Grip and revolutions", "Spinning hard; a ball that dips and bites.", 1, 5, ["revs"], ["hand", "shoulder"]),
    S("spin-flight", "Flight and dip", "Above the eyeline, landing short of driving length.", 1.5, 5, ["flight", "drift"].filter((k) => SKILLS[style].some(([x]) => x === k)), ["shoulder"]),
    S("spin-control", "Accuracy and control", "Six balls on the spot, over after over.", 1.5, 5, ["control"], ["shoulder", "back"])
  ];
  const own = {
    offspin: [S("spin-turn", "Turn and drift", "Using the crease and the breeze.", 1, 5, ["turn", "drift"], ["shoulder"]), S("spin-pace", "Pace variation", "Quicker, flatter and slower through the air.", 1, 5, ["paceVar"], ["shoulder"])],
    legspin: [S("spin-wrist", "Wrist position", "Leg-break shape every time.", 1, 6, ["revs"], ["hand", "shoulder"]), S("spin-googly", "Googly", "Disguising the wrong'un.", 1, 6, ["googly"], ["shoulder", "back"]), S("spin-flipper", "Flipper", "Underneath the hand, skidding on.", 1, 6, ["flipper"], ["shoulder", "hand"])],
    orthodox: [S("spin-turn", "Turn and drift", "Away from the right-hander, into the left-hander.", 1, 5, ["turn"], ["shoulder"]), S("spin-arm", "Arm ball", "The one that goes straight on.", 1, 5, ["arm"], ["shoulder"]), S("spin-pace", "Pace variation", "Quicker, flatter and slower through the air.", 1, 5, ["paceVar"], ["shoulder"])],
    wristspin: [S("spin-wrist", "Wrist position", "Seam up, wrist cocked, every ball.", 1, 6, ["revs"], ["hand", "shoulder"]), S("spin-wrong", "Wrong'un", "Hiding the one that turns the other way.", 1, 6, ["wrong"], ["shoulder", "back"]), S("spin-turn", "Turn and drift", "Big turn without losing control.", 1, 5, ["turn", "drift"], ["shoulder"])]
  }[style];
  return [...common, ...own];
};
const KEEPING = [
  S("keep-gloves", "Glove work and takes", "Soft hands, clean takes, both sides.", 1, 5, ["gloves"], ["hand"], { group: "Wicketkeeping" }),
  S("keep-up", "Standing up to spin", "Stumpings and staying low.", 1, 5, ["standUp"], ["hand", "back"], { group: "Wicketkeeping" }),
  S("keep-back", "Standing back to pace", "Footwork, diving and carry.", 1, 6, ["standBack"], ["hand", "back"], { group: "Wicketkeeping" }),
  S("keep-fitness", "Keeper's fitness", "Squats, agility and endurance for a long day.", 1, 6, ["standBack", "endurance"], ["leg", "back"], { group: "Wicketkeeping" })
];
const UNIVERSAL = [
  S("u-fielding", "Fielding and catching", "High catches, slip cordon and ground fielding.", 1.5, 5, ["fielding", "catching"], ["hand", "ankle"], { group: "Fielding and fitness" }),
  S("u-throwing", "Throwing accuracy", "Flat throws to the keeper and direct hits.", 1, 5, ["throwing"], ["shoulder"], { group: "Fielding and fitness" }),
  S("u-strength", "Fitness and strength", "Gym work with the club trainer.", 1.5, 6, ["fitness"], ["back", "leg"], { group: "Fielding and fitness" }),
  S("u-cardio", "Cardio and endurance", "Intervals and a long run.", 1, 6, ["endurance"], ["leg", "ankle"], { group: "Fielding and fitness" }),
  S("u-mobility", "Mobility and flexibility", "Stretching, yoga and hips.", 1, 2, ["mobility"], [], { group: "Fielding and fitness" }),
  S("u-recovery", "Recovery session", "Ice bath, physio and an early night.", 1, 0, [], [], { group: "Recovery", recovery: 18 })
];
export function trainingFor(profile) {
  let primary;
  if (profile.role === "Batter") primary = BATTING.map((s) => ({ ...s, group: "Batting" }));
  else {
    const style = bowlingStyle(profile.bowlingType);
    primary = (style === "pace" ? PACE_BOWL : style === "seam" ? SEAM_BOWL : SPIN(style)).map((s) => ({ ...s, group: `Bowling · ${profile.bowlingType}` }));
  }
  return [...primary, ...(profile.keeps ? KEEPING : []), ...UNIVERSAL];
}

/* ---------- life outside cricket ---------- */
export const LIFE = [
  { id: "l-family", label: "Dinner with family", copy: "A proper meal and time at home.", hours: 2, kind: "life", effects: { relationships: 6, morale: 4 } },
  { id: "l-friends", label: "Time with friends", copy: "Cricket on TV, food, an evening out.", hours: 3, kind: "life", effects: { relationships: 5, morale: 6, stress: -4 } },
  { id: "l-late", label: "Late night", copy: "Gaming or a film that runs past midnight.", hours: 3, kind: "life", effects: { morale: 5, sleep: -22 } },
  { id: "l-study", label: "Homework and revision", copy: "School still counts.", hours: 2, kind: "life", effects: { stress: -3 } },
  { id: "l-rest", label: "Early night", copy: "Phone away by nine.", hours: 1, kind: "rest", effects: { sleep: 14, fatigue: -6 } },
  { id: "l-social", label: "Time on World Social", copy: "Scroll, reply, post.", hours: 1, kind: "life", effects: { morale: 2, stress: 2 } }
];
export const activityById = (profile, id) => trainingFor(profile).find((a) => a.id === id) || LIFE.find((a) => a.id === id) || null;

/* ---------- condition ---------- */
export const createCondition = () => ({ fatigue: 18, fitness: 40, sleep: 72, morale: 64, stress: 22, relationships: 70, fame: 2, lastSocial: "2026-06-01" });
const clamp = (v) => Math.max(0, Math.min(100, v));
export function readiness(c) { return Math.round(clamp(0.35 * c.fitness + 0.3 * (100 - c.fatigue) + 0.2 * c.sleep + 0.15 * c.morale)); }

/* rolling load: acute = last 7 days, chronic = weekly average of the last 28 */
export function workload(save, iso) {
  const sum = (n) => save.workload.filter((w) => daysBetween(w.date, iso) >= 0 && daysBetween(w.date, iso) < n).reduce((a, w) => a + w.load, 0);
  const acute = sum(7), chronic = sum(28) / 4;
  const ratio = acute / Math.max(chronic, 300); /* a youth player's ordinary week is the floor, so one match isn't a "spike" */
  const band = ratio < 0.8 ? "Low" : ratio <= 1.3 ? "Steady" : ratio <= 1.6 ? "High" : "Spike";
  return { acute: Math.round(acute), chronic: Math.round(chronic), ratio: Math.round(ratio * 100) / 100, band };
}
export function signals(save, iso = save.currentDate) {
  const c = save.condition;
  const word = (v, words) => words[Math.min(words.length - 1, Math.floor(v / (101 / words.length)))];
  return {
    freshness: 100 - c.fatigue, readiness: readiness(c), mood: c.morale,
    moodWord: word(c.morale, ["Low", "Flat", "Settled", "Good", "Buzzing"]),
    relationships: word(c.relationships, ["Strained", "Distant", "Fine", "Close", "Very close"]),
    sleepWord: word(c.sleep, ["Poor", "Broken", "Okay", "Good", "Great"]),
    load: workload(save, iso)
  };
}

/* ---------- the day's budget ---------- */
export const inTerm = (iso) => { const m = Number(iso.slice(5, 7)), d = Number(iso.slice(8, 10)); return !(m === 5 || (m === 6 && d <= 14)); };
export function fixedHours(eventsToday, iso) {
  const items = [];
  const w = weekday(iso);
  if (w >= 1 && w <= 5 && inTerm(iso)) items.push({ label: "School", hours: TUNING.schoolHours, compulsory: true });
  for (const e of eventsToday) if (e.hours && (e.compulsory || e.participation === "accepted")) items.push({ label: e.title, hours: e.hours, compulsory: e.compulsory, id: e.id });
  return items;
}
export function dayBudget(save, eventsToday, iso = save.currentDate) {
  const fixed = fixedHours(eventsToday, iso);
  const planned = (save.plans[iso] || []).map((id) => activityById(save.profile, id)).filter(Boolean);
  const used = fixed.reduce((a, f) => a + f.hours, 0) + planned.reduce((a, p) => a + p.hours, 0);
  return { fixed, planned, used, free: Math.max(0, TUNING.wakingHours - used), total: TUNING.wakingHours };
}

/* what stops a session today: injury, no time, or already done twice */
export function blockedBy(save, activity, eventsToday, iso = save.currentDate) {
  const inj = save.injury;
  if (activity.kind === "training" && inj && inj.stage !== "cleared") {
    if (inj.severity === "severe" || inj.stage === "assessment" || inj.stage === "rest") return "Not allowed while injured";
    if (activity.intensity >= 6 && inj.stage === "rehab") return "Too intense during rehab";
    if (activity.parts.includes(inj.part) && inj.stage !== "return") return `Rests your ${inj.part}`;
  }
  const b = dayBudget(save, eventsToday, iso);
  if (activity.hours > b.free) return "Not enough time today";
  if ((save.plans[iso] || []).filter((x) => x === activity.id).length >= 1) return "Already planned";
  return null;
}

/* advice that shows before it happens */
export function warnings(save, eventsToday, eventsTomorrow, iso = save.currentDate) {
  const out = [];
  const plan = save.plans[iso] || [];
  const big = eventsTomorrow.find((e) => e.compulsory || ["match", "trial"].includes(e.type));
  if (big && plan.includes("l-late")) out.push(`Late night before ${big.title}: expect less sleep and lower readiness.`);
  const load = workload(save, iso);
  const hard = plan.map((id) => activityById(save.profile, id)).filter((a) => a && a.kind === "training" && a.intensity >= 6).length;
  if (load.band === "Spike" || (load.band === "High" && hard >= 2)) out.push("Workload is spiking. Another hard session raises injury risk; a recovery day helps.");
  if (save.condition.fatigue > 70) out.push("You're tired. Recovery or an early night will help more than extra nets.");
  if (daysBetween(save.condition.lastSocial, iso) >= 10) out.push("You haven't seen friends or family for a while.");
  return out;
}

/* ---------- the night: apply the day ---------- */
const INJURIES = {
  minor: [["Bruised hand", "hand", "Took one on the glove in the nets.", [2, 5]], ["Stiff back", "back", "Tightness after a long session.", [2, 4]], ["Sore shoulder", "shoulder", "Aching after bowling.", [3, 6]], ["Rolled ankle", "ankle", "Landed awkwardly in the field.", [3, 6]]],
  moderate: [["Side strain", "side", "Felt a sharp pull while bowling.", [14, 28]], ["Hamstring strain", "leg", "Pulled up sprinting for a quick single.", [10, 21]], ["Sprained ankle", "ankle", "Turned the ankle diving in the deep.", [10, 21]], ["Finger injury", "hand", "Hit on the finger by a short ball.", [10, 18]]],
  severe: [["Broken finger", "hand", "A fracture from a full-blooded catch.", [35, 56]], ["Stress injury, lower back", "back", "Scans show a stress reaction in the back.", [60, 100]], ["Ankle ligament tear", "ankle", "A bad landing in the field.", [42, 70]]]
};
export function rollInjury(save, iso, { session = null, match = false } = {}) {
  if (save.injury && save.injury.stage !== "cleared") return null;
  const r = rngFor(save.seed, iso, session ? session.length : 99);
  const load = workload(save, iso);
  const spike = Math.max(0, Math.min(1, (load.ratio - 1.3) / 0.6)) * Math.max(0, (save.condition.fatigue - 50) / 50);
  const p = (match ? TUNING.incidentPerMatch : TUNING.incidentPerSession) + TUNING.spikeRisk * spike;
  if (r() >= p) return null;
  const x = r();
  const sev = x < TUNING.severity.severe ? "severe" : x < TUNING.severity.severe + TUNING.severity.moderate ? "moderate" : "minor";
  const pool = INJURIES[sev];
  const [name, part, context, [lo, hi]] = pool[Math.floor(r() * pool.length)];
  return { id: `inj-${iso}`, name, part, severity: sev, context: match ? context.replace(/in the nets|in the field|while bowling/, "during the match") : context, date: iso, range: [lo, hi], cause: spike > 0.3 ? "workload" : "incident" };
}
/* rehab stages by share of the recovery estimate */
export function injuryStage(inj, iso) {
  const day = daysBetween(inj.date, iso), est = inj.estimate;
  if (day <= 0) return "assessment";
  if (day >= est) return "cleared";
  const k = day / est;
  if (k < 0.3) return "rest";
  if (k < 0.75) return "rehab";
  return "return";
}
export const STAGE_LABEL = { assessment: "Medical assessment", rest: "Rest and treatment", rehab: "Rehabilitation", return: "Return to training", cleared: "Cleared to play" };

/* apply the planned day and the night after it; returns what happened */
export function liveDay(save, iso, eventsToday) {
  const c = save.condition;
  const happened = { injury: null, trained: [] };
  const plan = (save.plans[iso] || []).map((id) => activityById(save.profile, id)).filter(Boolean);
  let load = 0;
  let social = false;
  for (const a of plan) {
    if (a.kind === "training") {
      const sessionLoad = Math.round(a.hours * 60 * a.intensity / 10 * 10) / 10;
      load += sessionLoad;
      c.fatigue = clamp(c.fatigue + a.intensity * a.hours * 2.2 - (a.recovery || 0));
      if (a.recovery) c.sleep = clamp(c.sleep + 6);
      improve(save, a);
      happened.trained.push(a.id);
      if (a.intensity > 0 && !happened.injury) happened.injury = rollInjury(save, iso, { session: a.id });
    } else {
      const e = a.effects || {};
      for (const [k, v] of Object.entries(e)) c[k] = clamp(c[k] + v);
      if (a.id === "l-family" || a.id === "l-friends") { social = true; c.lastSocial = iso; }
    }
  }
  /* matches and trials the player takes part in */
  for (const e of eventsToday) {
    if (e.type === "social" && e.participation === "accepted" && e.action && e.action.effects) {
      for (const [k, v] of Object.entries(e.action.effects)) c[k] = clamp(c[k] + v);
      social = true; c.lastSocial = iso;
    }
    if (["match", "trial"].includes(e.type) && (e.participation === "accepted" || e.compulsory)) {
      load += e.type === "match" ? 300 : 180;
      c.fatigue = clamp(c.fatigue + (e.type === "match" ? 22 : 14));
      c.stress = clamp(c.stress + 6);
      if (!happened.injury) happened.injury = rollInjury(save, iso, { match: true });
    }
    if (e.type === "deadline" || e.type === "trial") c.stress = clamp(c.stress + 3);
  }
  if (load) save.workload.push({ date: iso, load: Math.round(load) });
  save.workload = save.workload.filter((w) => daysBetween(w.date, iso) < 35);
  /* the night */
  const lateNight = plan.some((a) => a.id === "l-late");
  const earlyNight = plan.some((a) => a.id === "l-rest");
  c.sleep = clamp((lateNight ? 46 : earlyNight ? 86 : 72) - c.stress * 0.2 + (c.sleep - 70) * 0.2);
  c.fatigue = clamp(c.fatigue - (8 + c.sleep * 0.12));
  c.fitness = clamp(c.fitness + (load > 0 ? 0.25 : -0.05));
  c.morale = clamp(c.morale + (64 - c.morale) * 0.08);
  c.stress = clamp(c.stress - 2.5);
  if (!social && daysBetween(c.lastSocial, iso) > 7) c.relationships = clamp(c.relationships - 0.8);
  if (save.injury && save.injury.stage !== "cleared") c.morale = clamp(c.morale - 0.6);
  return happened;
}

/* small, earned gains in the player's own role; nothing else trains directly */
function improve(save, a) {
  const at = save.attributes;
  const fresh = 1 - save.condition.fatigue / 160;
  for (const k of a.trains) {
    const bucket = k in at.primary ? at.primary : k in at.keeping ? at.keeping : k in at.universal ? at.universal : null;
    if (!bucket) continue;
    const v = bucket[k];
    bucket[k] = Math.round((v + 0.35 * fresh * (1 - v / 105)) * 100) / 100;
  }
}
/* once a month: the other discipline moves a little, within a cap */
export function monthlyDrift(save, iso) {
  const at = save.attributes;
  const r = rngFor(save.seed, iso, 3);
  at.secondary = Math.min(at.secondaryCap, Math.round((at.secondary + 0.1 + r() * 0.3) * 100) / 100);
}
export const rating = (v) => Math.round(v);
export function startInjury(save, inj) {
  const r = rngFor(save.seed, inj.date, 11);
  const estimate = Math.round(inj.range[0] + r() * (inj.range[1] - inj.range[0]));
  save.injury = { ...inj, estimate, clearOn: addDays(inj.date, estimate), stage: "assessment" };
  save.injuries.push({ id: inj.id, name: inj.name, date: inj.date, severity: inj.severity, estimate });
  save.condition.morale = clamp(save.condition.morale - (inj.severity === "minor" ? 4 : 12));
  return save.injury;
}
