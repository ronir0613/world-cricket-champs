/* ==========================================================================
   Career Mode mock repository. Every piece of sample content lives here, so
   a schedule engine, a selection model or a match feed can replace it later
   without touching the UI.

   Nothing in this file is a real fixture, offer or selection. Sample events
   are labelled provisional or not yet announced, and organisations are
   generic ("District association", "Club coach").
   ========================================================================== */
import { CAREER_START, addDays, createDocument, createEvent, createMessage, weekday, eligibleGroups, seasonOf } from "./models.js";

export const EVENT_TYPES = {
  training: { label: "Training / nets", short: "Nets" },
  rest: { label: "Rest / recovery", short: "Rest" },
  match: { label: "Local or district match", short: "Match" },
  trial: { label: "Trial / selection camp", short: "Trial" },
  squad: { label: "Squad announcement", short: "Squad" },
  tournament: { label: "Domestic tournament window", short: "Window" },
  franchise: { label: "Franchise scouting / trial", short: "Franchise" },
  ipl: { label: "IPL auction / season", short: "IPL" },
  media: { label: "Media / sponsor / social", short: "Media" },
  deadline: { label: "Decision or deadline", short: "Deadline" }
};
export const EVENT_STATUS = {
  confirmed: "Confirmed", provisional: "Provisional", tba: "Not yet announced", declined: "Declined", done: "Done"
};

export const MESSAGE_CATEGORIES = {
  club: { label: "Club", empty: "No messages from your club." },
  selection: { label: "Selection and squads", empty: "No squad news yet. Selectors announce squads; you can't apply for a place." },
  trial: { label: "Trials", empty: "No trial invitations yet." },
  registration: { label: "Registration", empty: "No registration paperwork." },
  tournament: { label: "Tournaments and availability", empty: "No availability requests." },
  franchise: { label: "Franchise scouting", empty: "No franchise has contacted you. Interest, if any, shows up here first." },
  ipl: { label: "IPL agreements", empty: "Only after an IPL auction or another permitted squad process." },
  central: { label: "BCCI central contract", empty: "Only for players the BCCI selects for an annual retainer." },
  media: { label: "Media and social", empty: "No media requests." }
};

/* BCCI central-contract grades: configuration, not a hard rule. The BCCI can
   change its categories between seasons; the 2025-26 men's list was reported
   with Grades A, B and C. Verify before a season relies on this. */
export const CENTRAL_CONTRACT_GRADES = { season: "2025–26 (reported)", grades: ["Grade A", "Grade B", "Grade C"], configurable: true };

/* ---------- documents ---------- */
function registrationDoc(save) {
  const p = save.profile;
  return createDocument({
    id: "doc-registration-2026", type: "registration", issuer: `${save.pathwayLabel} · registration desk (placeholder)`,
    title: "Player Registration and Consent Acknowledgement", issueDate: CAREER_START, playerName: p.name,
    ref: "REG/2026-27/0417", subject: "Registration for the 2026–27 domestic season",
    recipient: [p.name, p.hometown || null, save.pathwayLabel].filter(Boolean),
    signatory: { name: "Registration Officer", designation: "Registration desk (placeholder)" },
    clauses: [
      `I confirm that my date of birth is ${new Date(`${p.dob}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} and that the details on this form are correct.`,
      "I consent to the association keeping my registration and age records for the 2026–27 season.",
      "I understand that registration makes me eligible to be considered. It is not selection, and it is not a playing contract."
    ]
  });
}
function trialDoc(save, date) {
  return createDocument({
    id: "doc-trial-2026", type: "trial-confirmation", issuer: "District association (placeholder)",
    title: "District Trial Attendance Confirmation", issueDate: date, playerName: save.profile.name,
    ref: "TRL/2026-27/0112", subject: "Confirmation of attendance at the open district trial",
    recipient: [save.profile.name, save.profile.hometown || null, "c/o your club"].filter(Boolean),
    signatory: { name: "Trials Coordinator", designation: "District association (placeholder)" },
    clauses: [
      "I will attend the district trial on the date shown and bring my own kit.",
      "I understand a trial is an assessment. Squads are chosen by selectors after it."
    ]
  });
}

/* ---------- the opening weeks: sample content for a new save ----------
   A 15-year-old starts locally. The district trial is for the U16 age group
   (born on or after 1 September 2010 in 2026-27). All of it is simulation:
   placeholder bodies, provisional dates. */
export function seedCareer(save) {
  const d = (n) => addDays(CAREER_START, n);
  const groups = eligibleGroups(save.profile.dob, CAREER_START);
  const ag = groups[0] || "Senior";
  const P = (e) => createEvent({ status: "provisional", calendars: ["career", "state"], ...e });
  const events = [
    createEvent({ id: "ev-nets-intro", date: d(2), type: "training", title: "Club nets with your coach", description: "An evening session to show the coach where your game is.", status: "personal", source: "Club coach", calendars: ["career", "active"], hours: 2, participation: "accepted" }),
    createEvent({ id: "ev-registration", date: d(5), type: "deadline", title: "Registration deadline", description: "Sign your season registration before the end of the day. Without it you can't be considered for trials.", status: "personal", source: "Registration desk", calendars: ["career", "state"], action: { kind: "message", id: "msg-registration" } }),
    P({ id: "ev-local-match", date: d(9), type: "match", title: "Local league fixture", description: "Your club's weekend fixture in the local league. The club secretary asks for availability first.", source: "Club secretary", calendars: ["career", "active", "state"], hours: 8, participation: "invited", action: { kind: "message", id: "msg-availability" } }),
    P({ id: "ev-district-trial", date: d(13), type: "trial", title: `District ${ag} trial`, description: "An open trial run by the district association. Invitation pending.", status: "tbc", source: "District association", ageGroup: ag, hours: 6, participation: "none", action: { kind: "message", id: "msg-trial" } }),
    P({ id: "ev-media", date: d(19), type: "media", title: "Local newspaper feature", description: "A short interview about young players in your district.", status: "tbc", source: "Local press", calendars: ["career"], hours: 1, action: { kind: "message", id: "msg-media" } }),
    P({ id: "ev-squad", date: d(27), type: "squad", title: `District ${ag} squad announcement`, description: "Selectors publish the district squad. Date not yet confirmed.", status: "tbc", source: "District association", ageGroup: ag }),
    P({ id: "ev-camp", date: d(45), endDate: d(52), type: "trial", title: `State ${ag} probables camp`, description: "Only players named by selectors attend. Placeholder for the selection system.", status: "tbc", source: "Placeholder", ageGroup: ag, calendars: ["state"] }),
    createEvent({ id: "ev-birthday-2026", date: "2026-06-01", type: "personal", title: "Your 15th birthday", description: "Born 1 June 2011.", status: "personal", calendars: ["career"] })
  ];
  const messages = [
    createMessage({ id: "msg-welcome", arrives: d(0), sender: "Club coach", category: "club", subject: "Welcome to the season", body: "Good to have you with us. Nets are Tuesday and Thursday evenings, and the first one is this week. Show me what you can do.", actions: ["acknowledge"] }),
    createMessage({ id: "msg-registration", arrives: d(0), sender: `${save.pathwayLabel} · registration desk (placeholder)`, category: "registration", important: true, subject: "Register for the 2026–27 season", body: "Every player must register before they can be considered for district trials. Under-16 players also go through age verification. Please review and sign the registration and consent form by the deadline.", actions: ["sign"], deadline: d(5), blocking: true, document: "doc-registration-2026" }),
    createMessage({ id: "msg-availability", arrives: d(3), sender: "Club secretary", category: "tournament", subject: "Are you available for the weekend fixture?", body: "We're picking the side for the local league game. Let me know if you can play.", actions: ["confirm", "decline"], deadline: d(8), blocking: true }),
    createMessage({ id: "msg-trial", arrives: d(7), sender: "District association (placeholder)", category: "trial", important: true, subject: `Invitation: district ${ag} trial`, body: "Your club has put your name forward. You're invited to an open trial. Accepting means you'll attend; it does not mean you are selected.", actions: ["accept", "decline"], deadline: d(11), blocking: true, opportunity: "opp-district-trial" }),
    createMessage({ id: "msg-media", arrives: d(14), sender: "Local press", category: "media", subject: "Interview request", body: "We're writing about young cricketers in the district and would like a short chat with you.", actions: ["accept", "decline"], deadline: d(18) }),
    createMessage({ id: "msg-squad-date", arrives: d(20), sender: "District association (placeholder)", category: "selection", subject: "Squad announcement: date to follow", body: "Selectors will publish the district squad after the trials. We'll confirm the date here. There is nothing you need to do.", actions: ["acknowledge"] })
  ];
  const opportunities = [
    { id: "opp-district-trial", type: "trial", organisation: "District association (placeholder)", eligibility: [`${ag} age group`, "Registered for 2026–27"], deadline: d(11), status: "open", outcome: null }
  ];
  return { events, messages, opportunities, documents: [registrationDoc(save)], chats: seedChats(save) };
}
export const makeTrialDocument = trialDoc;

/* ---------- generated, endless placeholders ----------
   Routine and season markers are worked out for any date, so the calendar
   never runs out. Exact dates are unknown, so they carry "tba". */
export function routineFor(iso) {
  const w = weekday(iso);
  if (w === 2 || w === 4) return createEvent({ id: `rt-${iso}`, date: iso, type: "training", title: "Club nets (optional)", description: "Your regular evening session. Plan a session to go.", status: "personal", source: "Club routine", calendars: ["career", "active"] });
  if (w === 0) return createEvent({ id: `rt-${iso}`, date: iso, type: "rest", title: "Rest day", description: "Recovery and time off.", status: "personal", source: "Club routine", calendars: ["career"] });
  return null;
}
/* The season itself starts on 1 June in this game; real tournament windows
   come from schedule.js, so the old placeholder markers are gone. */
export function seasonMarkersFor(iso) {
  if (iso.slice(5) !== "06-01") return null;
  const { start } = seasonOf(iso);
  return createEvent({ id: `sm-${iso}`, date: iso, type: "window", title: `${start}–${String(start + 1).slice(2)} season begins`, description: "The domestic year runs June to May in this game.", status: "personal", source: "Season outline", calendars: ["career", "state"] });
}

/* ---------- news and media samples ---------- */
export const SAMPLE_HEADLINES = [
  { id: "hl-1", kind: "sample", title: "Young batter makes an impression with a composed innings", body: "An example of the coverage a strong innings could earn once matches are played.", tag: "Sample" },
  { id: "hl-2", kind: "sample", title: "Local fast bowler draws attention after an impressive spell", body: "An example of a bowling headline. Not about a real player.", tag: "Sample" },
  { id: "hl-3", kind: "sample", title: "Selectors expected to keep an eye on emerging talent", body: "An example of a selection preview story.", tag: "Sample" }
];
/* What a match report will feed the News page. Empty until matches exist. */
export const PERFORMANCE_TEMPLATE = {
  match: { result: null, competition: null },
  batting: { runs: null, balls: null, fours: null, sixes: null, strikeRate: null },
  bowling: { overs: null, maidens: null, runs: null, wickets: null, economy: null },
  fielding: { catches: null, stumpings: null, runOuts: null },
  flags: { playerOfMatch: false, keyContribution: false },
  story: { headline: null, article: null, reaction: null }
};

export const SAMPLE_POSTS = [
  { id: "sp-1", author: "Your club", handle: "@yourclub", text: "Nets are back on Tuesday. New faces welcome.", reactions: 24, sample: true },
  { id: "sp-2", author: "District cricket (sample)", handle: "@districtcricket", text: "Trial dates for the season will be shared with clubs soon.", reactions: 61, sample: true }
];

export const SCOUTING_LEVELS = [
  { label: "No current scouting information", copy: "Nobody has told you they're watching. Perform and it may change." },
  { label: "Performance noticed locally", copy: "People at your club and district are talking about your cricket." },
  { label: "State selectors monitoring", copy: "State-level selectors are following your performances." },
  { label: "Junior national scouting attention", copy: "National age-group scouts have your name." },
  { label: "Franchise scouting attention", copy: "At least one franchise is monitoring you. It is not an offer." },
  { label: "Trial invitation received", copy: "A trial invitation is in your inbox." }
];

/* ---------- Messages: chats with family, friends and cricket people ----------
   A chat line can link to an inbox message or a calendar day; the chat never
   carries the decision itself, so there's one version of each fact. */
export const CONTACTS = {
  mum: { name: "Mum", role: "Family" }, dad: { name: "Dad", role: "Family" }, friend: { name: "Kabir", role: "Friend from school" },
  coach: { name: "Coach", role: "Club coach" }, secretary: { name: "Club secretary", role: "Club" }
};
function seedChats(save) {
  const first = save.profile.name.split(/\s+/)[0];
  const line = (from, text, extra = {}) => ({ from, text, date: CAREER_START, time: extra.time || "07:05", ...extra });
  return [
    { id: "mum", unread: 1, lines: [line("them", `Happy birthday, ${first}! Fifteen. Breakfast is on the table, then go and enjoy the first day of the season.`, { time: "06:50" })],
      replies: [{ id: "mum-thanks", label: "Thanks, Mum", text: "Thanks, Mum. Saving you a seat for my first match.", effects: { relationships: 2, morale: 2 } }] },
    { id: "coach", unread: 1, lines: [line("them", "Welcome note is in your inbox. First nets on Wednesday, bring your whites.", { link: { kind: "msg", id: "msg-welcome", label: "Open in Inbox" } })],
      replies: [{ id: "coach-ok", label: "See you Wednesday", text: "See you Wednesday, coach.", effects: { morale: 1 } }] },
    { id: "friend", unread: 0, lines: [line("them", "Season's started then. Don't forget us when you're famous.", { time: "07:20" })], replies: [{ id: "fr-ha", label: "Never", text: "Never. Same time at the ground on Sunday?", effects: { relationships: 2 } }] },
    { id: "dad", unread: 0, lines: [line("them", "Registration form needs signing this week. Don't leave it.", { time: "06:58", link: { kind: "msg", id: "msg-registration", label: "Open in Inbox" } })], replies: [] }
  ];
}

/* ---------- invitations from friends and family ----------
   Worked out for any date, so life keeps happening across the whole career.
   Optional: accept or decline. Accepting takes the hours on that day. */
const INVITES = [
  ["friend", "Friend's birthday", "Kabir's birthday at the café after school.", 3, { relationships: 6, morale: 6 }],
  ["mum", "Family dinner at your grandparents'", "The whole family, Sunday evening.", 4, { relationships: 8, morale: 4 }],
  ["friend", "Watching the big match with friends", "Big screen, too much food.", 3, { relationships: 5, morale: 6, sleep: -8 }],
  ["dad", "Cousin's wedding", "A long day, a late night.", 8, { relationships: 10, morale: 6, sleep: -15 }],
  ["friend", "School friends' football game", "A kickabout, nothing serious.", 2, { relationships: 4, morale: 4 }]
];
export function inviteFor(iso, seed) {
  /* roughly one every ten days, mostly on evenings and weekends */
  const n = Math.floor((new Date(`${iso}T00:00:00Z`).getTime() / 86400000 + seed) % 10);
  if (n !== 3 || iso < addDays(CAREER_START, 6)) return null;
  const pick = INVITES[Math.floor((new Date(`${iso}T00:00:00Z`).getTime() / 86400000 + seed) / 10) % INVITES.length];
  const [who, title, description, hours, effects] = pick;
  return createEvent({ id: `inv-${iso}`, date: iso, type: "social", title, description, status: "personal", calendars: ["career"], hours, participation: "invited", source: CONTACTS[who].name, action: { kind: "invite", who, effects } });
}

export const TRAINING_TYPES = [
  { id: "batting", label: "Batting nets", copy: "Throwdowns and net bowlers. Work on timing and shot range.", minutes: 90 },
  { id: "bowling", label: "Bowling nets", copy: "Spells at a single stump. Line, length and variation.", minutes: 75 },
  { id: "keeping", label: "Wicketkeeping", copy: "Catches standing up and back, and stumpings.", minutes: 60, keeperOnly: true },
  { id: "fielding", label: "Fielding", copy: "High catches, ground fielding and throws at the stumps.", minutes: 60 },
  { id: "fitness", label: "Fitness and conditioning", copy: "Running between wickets, strength and endurance.", minutes: 60 },
  { id: "recovery", label: "Recovery", copy: "Mobility, ice bath and sleep. Keeps you fresh.", minutes: 45 }
];
