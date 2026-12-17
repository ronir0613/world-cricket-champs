/* ==========================================================================
   Career Mode data models. Plain objects, no UI. Every factory returns data
   that can be saved as JSON and replaced later by a real simulation.

   Nothing here has an end year: the calendar, chapters and ambitions keep
   going for as long as the player keeps playing.
   ========================================================================== */

/* The 2026 IPL final was played on 31 May 2026; every new career starts the
   day after. This is the one fixed date in the mode. */
export const CAREER_START = "2026-06-01";
/* Every career starts with a 15-year-old born on 1 June 2011. The age is
   worked out from this date, never stored as a label. */
export const FIXED_DOB = "2011-06-01";
export const SAVE_VERSION = 2;

/* ---------- dates: ISO strings, UTC arithmetic, no time zones ---------- */
const MS_DAY = 86400000;
export const toDate = (iso) => new Date(`${iso}T00:00:00Z`);
export const toIso = (d) => d.toISOString().slice(0, 10);
export const addDays = (iso, n) => toIso(new Date(toDate(iso).getTime() + n * MS_DAY));
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / MS_DAY);
export const weekday = (iso) => toDate(iso).getUTCDay();             /* 0 = Sunday */
export const startOfWeek = (iso) => addDays(iso, -((weekday(iso) + 6) % 7)); /* Monday */
export const monthKey = (iso) => iso.slice(0, 7);

export function ageOn(dob, iso) {
  const b = toDate(dob), d = toDate(iso);
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) age -= 1;
  return age;
}

/* An Indian domestic season is labelled from June to May: 2026-27. */
export function seasonOf(iso) {
  const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7));
  const start = m >= 6 ? y : y - 1;
  return { start, label: `${start}–${String(start + 1).slice(2)}` };
}

/* ---------- age groups (configurable; verify the cut-off each season) ----------
   A player is eligible for an Under-N group in the season starting in year Y
   when born on or after 1 September of (Y - N). For 2026-27 that gives the
   published BCCI boys' U16 window from 1 September 2010 (the circular's
   upper limit, 31 August 2012, only matters for younger players). U16 age
   verification still applies. */
export const AGE_GROUPS = [
  { id: "U16", limit: 16, cutoffMonthDay: "09-01" },
  { id: "U19", limit: 19, cutoffMonthDay: "09-01" },
  { id: "U23", limit: 23, cutoffMonthDay: "09-01" }
];
export function eligibleGroups(dob, iso) {
  const { start } = seasonOf(iso);
  return AGE_GROUPS.filter((g) => dob >= `${start - g.limit}-${g.cutoffMonthDay}`).map((g) => g.id);
}

/* ---------- player ---------- */
export const BOWLING_TYPES = [
  "Right-arm fast", "Left-arm fast", "Right-arm fast-medium", "Left-arm fast-medium",
  "Right-arm medium / seam", "Left-arm medium / seam", "Right-arm off-spin", "Right-arm leg-spin",
  "Left-arm orthodox spin", "Left-arm wrist spin"
];
export const BATTING_POSITIONS = ["Top order", "Middle order", "Lower order"];

export function createPlayerProfile(input) {
  return {
    name: input.name.trim(),
    dob: FIXED_DOB,                               /* fixed: every career starts at 15 */
    homeRegion: input.homeRegion,                 /* REGIONS id */
    pathway: input.pathway,                       /* pathwayFor(): provisional mapping */
    hometown: (input.hometown || "").trim(),
    role: input.role,                             /* "Batter" | "Bowler" */
    battingHand: input.battingHand,               /* "Right-handed" | "Left-handed" */
    keeps: input.role === "Batter" ? !!input.keeps : false,
    bowlingType: input.role === "Bowler" ? input.bowlingType : null,
    battingPosition: input.battingPosition || null,
    shirtPreference: input.shirtPreference || null /* a wish, not a promise */
  };
}

export const createStatistics = () => ({
  batting: { matches: 0, innings: 0, runs: 0, balls: 0, highest: null, fifties: 0, hundreds: 0, fours: 0, sixes: 0 },
  bowling: { matches: 0, overs: 0, maidens: 0, runs: 0, wickets: 0, best: null },
  fielding: { catches: 0, stumpings: 0, runOuts: 0 }
});

/* Visibility, 0-100. Placeholder fields; no formulas yet. */
export const createReputation = () => ({ domestic: 0, t20: 0, national: 0, publicAttention: 0 });

/* ---------- chapters and ambitions ----------
   A chapter is a stretch of career with its own focus. The list is open: new
   chapters can be appended in any year. */
export const CHAPTER_TYPES = [
  { id: "breakthrough", label: "Breakthrough", copy: "Get noticed in local, district, state or age-group cricket." },
  { id: "establishment", label: "Establishment", copy: "Earn regular domestic cricket. The IPL may follow." },
  { id: "contention", label: "National contention", copy: "Push for India A and senior India selection." },
  { id: "peak", label: "Peak years", copy: "Hold your place, chase ICC trophies and records." },
  { id: "veteran", label: "Veteran years", copy: "Adapt your role, choose formats, pass it on." },
  { id: "legacy", label: "Retirement and legacy", copy: "Choose when to finish, and look back." }
];
export function createChapter(type, startDate) {
  return { type, startDate, endCondition: null, objective: null, completed: false };
}

/* The long-term ambition shown on the hub. 2031 is the first horizon only;
   after it, the same panel moves on to the next ODI World Cup cycle. Future
   cycles are assumed four-yearly and flagged as unconfirmed. */
const FIRST_HORIZON = { year: 2031, event: "ICC Men's Cricket World Cup 2031", label: "Road to 2031", confirmed: true };
export function ambitionFor(iso) {
  const year = Number(iso.slice(0, 4));
  if (year <= FIRST_HORIZON.year) return { ...FIRST_HORIZON, years: FIRST_HORIZON.year - year };
  let next = FIRST_HORIZON.year;
  while (next < year) next += 4;
  return { year: next, event: `Next ICC Men's Cricket World Cup (${next}, not yet confirmed)`, label: `Road to ${next}`, confirmed: false, years: next - year, after: FIRST_HORIZON.year };
}

/* ---------- calendar, inbox, documents, opportunities ---------- */
/* One event record, shown in every calendar it belongs to (never copied).
   status is how sure the schedule is:
     confirmed   exact date in the game's schedule or an official source
     window      the tournament window is known, the fixtures are not
     provisional a planning placeholder
     tbc         expected, dates not announced (date may be null)
     personal    generated by the career simulation (training, rest, life)
   participation is the player's own part in it, kept apart from status:
     none | invited | accepted | declined | done */
export function createEvent(e) {
  return {
    id: e.id, date: e.date ?? null, endDate: e.endDate || null, type: e.type, title: e.title, description: e.description || "",
    status: e.status || "provisional", participation: e.participation || "none", source: e.source || "Career simulation",
    calendars: e.calendars || ["career"], competition: e.competition || null, format: e.format || null, ageGroup: e.ageGroup || null,
    teams: e.teams || null, venue: e.venue || null, start: e.start ?? null, compulsory: !!e.compulsory, hours: e.hours ?? null,
    action: e.action || null
  };
}

/* category: selection | trial | registration | tournament | franchise | ipl | central | media */
export function createMessage(m) {
  return {
    id: m.id, sender: m.sender, arrives: m.arrives, category: m.category, subject: m.subject, body: m.body,
    important: !!m.important, read: false, delivered: false,
    actions: m.actions || ["acknowledge"], deadline: m.deadline || null, blocking: !!m.blocking,
    document: m.document || null, opportunity: m.opportunity || null, decision: null, decidedOn: null
  };
}

export function createOpportunity(o) {
  return { id: o.id, type: o.type, organisation: o.organisation, eligibility: o.eligibility || [], deadline: o.deadline || null, status: "open", outcome: null };
}

/* type: registration | trial-confirmation | ipl-agreement | central-notification */
export function createDocument(d) {
  return {
    id: d.id, type: d.type, title: d.title, issuer: d.issuer, issueDate: d.issueDate, clauses: d.clauses || [], playerName: d.playerName,
    ref: d.ref || d.id.toUpperCase(), subject: d.subject || d.title, recipient: d.recipient || null,
    signatory: d.signatory || { name: "", designation: "" }, opened: false,
    signature: { status: "unsigned", signedOn: null }
  };
}

export const createRetirementState = () => ({ context: null, decision: null, retirementDate: null, legacySummary: null });

/* ---------- the save ---------- */
export function createCareerSave(profile) {
  return {
    version: SAVE_VERSION,
    startDate: CAREER_START,
    currentDate: CAREER_START,
    status: "Active",                                  /* Active | Considering Retirement | Retired */
    section: "home",
    profile,
    careerStatus: "Local prospect · unattached youth player",
    team: null,                                         /* { competition, name } once selected */
    chapters: [createChapter("breakthrough", CAREER_START)],
    reputation: createReputation(),
    scouting: { level: 0, confirmed: [] },
    statistics: createStatistics(),
    history: { seasons: [], milestones: [], decisions: [] },
    retirement: createRetirementState(),
    events: [], messages: [], documents: [], opportunities: [],
    training: [], social: { handle: "", followers: 0, posts: [], likes: {} },
    seed: 0, plans: {}, invites: {}, workload: [], condition: null, attributes: null, injury: null, injuries: [],
    chats: [], music: { playlist: "home", track: 0, volume: 0.6 }, feedRead: {}
  };
}
