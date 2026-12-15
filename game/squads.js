/* ==========================================================================
   Squads: a playing XI (in batting order) plus 4 bench players per team.

   Every player: { name, role, bat, bowl, bowling, keeper, skin, hand, arm }
     role:    "batter" | "keeper" | "allrounder" | "bowler"
     bat:     batting rating 0–100; bowl: bowling rating 0–100
     bowling: "pace" | "spin" | "none"
     skin:    one of SKIN_TONES
     hand:    "R" | "L", the hand he bats with; arm: "R" | "L", the arm he bowls with
              (checked against player profiles, November 2026)
   Each team: { code, name, players (XI names), bench (names), squad (all 15
   player objects), captain, keeper, bowl, rating, placeholder? }
     bowl: [[name, "pace" | "spin"], ...], the bowlers in the order they take
           overs; game/match-rules.js uses it for the automatic rotation.

   The four Qualifier slots (QF1–QF3, Q-A, per CWC27_SPEC.md) hold fictional
   placeholder squads until the real teams are named (nameQualifier).
   ========================================================================== */

export const SKIN_TONES = ["#e0b48f", "#d9a882", "#c99a76", "#a8774f", "#8a5a3c", "#6f4a33"];

/* left-handed batters and left-arm bowlers; everyone else is right-handed */
const LEFT_BAT = new Set([
  "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav", "Rishabh Pant", "Yashasvi Jaiswal", "Arshdeep Singh", "Washington Sundar",
  "Travis Head", "Mitchell Starc", "Josh Hazlewood", "Alex Carey", "Cooper Connolly",
  "Saim Ayub", "Fakhar Zaman", "Hussain Talat", "Mohammad Nawaz", "Shaheen Shah Afridi", "Faheem Ashraf", "Sufyan Muqeem",
  "Sediqullah Atal", "Hashmatullah Shahidi", "Ikram Alikhil",
  "Ben Curran", "Craig Ervine", "Sean Williams", "Wellington Masakadza", "Richard Ngarava",
  "Rachin Ravindra", "Tom Latham", "Michael Bracewell", "Mitchell Santner", "Kyle Jamieson", "Devon Conway", "Mark Chapman",
  "Quinton de Kock", "Marco Jansen", "Kagiso Rabada", "Nandre Burger", "Ryan Rickelton", "Senuran Muthusamy",
  "Ben Duckett", "Jacob Bethell",
  "Charith Asalanka", "Kamindu Mendis", "Dunith Wellalage",
  "Tanzid Hasan", "Najmul Hossain Shanto", "Mustafizur Rahman", "Soumya Sarkar", "Nasum Ahmed", "Shoriful Islam", "Taskin Ahmed"
]);
const LEFT_ARM = new Set([
  "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav", "Arshdeep Singh",
  "Mitchell Starc", "Cooper Connolly",
  "Fakhar Zaman", "Mohammad Nawaz", "Shaheen Shah Afridi", "Sufyan Muqeem",
  "Noor Ahmad", "Fazalhaq Farooqi",
  "Sean Williams", "Wellington Masakadza", "Richard Ngarava",
  "Rachin Ravindra", "Mitchell Santner", "Mark Chapman",
  "Marco Jansen", "Keshav Maharaj", "Nandre Burger", "Senuran Muthusamy",
  "Jacob Bethell",
  "Dunith Wellalage", "Dilshan Madushanka",
  "Mustafizur Rahman", "Nasum Ahmed", "Shoriful Islam"
]);
/* a custom player's hands (Story Mode's fictional squads) */
export function registerHands(name, hand = "R", arm = "R") {
  if (hand === "L") LEFT_BAT.add(name); else LEFT_BAT.delete(name);
  if (arm === "L") LEFT_ARM.add(name); else LEFT_ARM.delete(name);
}
export const batHand = (name) => (LEFT_BAT.has(name) ? "L" : "R");
export const bowlArm = (name) => (LEFT_ARM.has(name) ? "L" : "R");

/* How a bowler bowls, for the animation, his run-up and his stock deliveries.
   One action per type: pace "fast" | "medium" (fast-medium), spin "off"
   (finger spin) | "leg" (wrist spin). A left-armer bowls the same action
   mirrored. It comes from who he is, so it never changes ball to ball.
   Pace: the genuine quicks by name; any other specialist bowler rated 78 or
   more is fast too, everyone else (all-rounders, part-timers) fast-medium. */
const WRIST_SPIN = new Set(["Kuldeep Yadav", "Adam Zampa", "Rashid Khan", "Noor Ahmad", "Adil Rashid", "Wanindu Hasaranga",
  "Abrar Ahmed", "Rishad Hossain", "Ravi Bishnoi", "Ish Sodhi", "Tabraiz Shamsi", "Shadab Khan", "Usama Mir", "Yuzvendra Chahal"]);
const FAST = new Set(["Jasprit Bumrah", "Mohammed Siraj", "Pat Cummins", "Mitchell Starc", "Josh Hazlewood",
  "Shaheen Shah Afridi", "Naseem Shah", "Haris Rauf", "Kagiso Rabada", "Lungi Ngidi", "Nandre Burger", "Marco Jansen",
  "Jofra Archer", "Mark Wood", "Brydon Carse", "Saqib Mahmood", "Matt Henry", "Kyle Jamieson", "Will O'Rourke",
  "Lockie Ferguson", "Matheesha Pathirana", "Taskin Ahmed", "Nahid Rana", "Blessing Muzarabani", "Fazalhaq Farooqi"]);
const MEDIUM = new Set(["Arshdeep Singh", "Hasan Ali", "Mustafizur Rahman", "Naveen-ul-Haq"]);
let ratingOf = null;
function paceRating(name) {
  if (!ratingOf) {
    ratingOf = new Map();
    for (const s of Object.values(SQUADS)) for (const p of s.squad || []) ratingOf.set(p.name, p);
  }
  return ratingOf.get(name) || null;
}
export function bowlStyle(name, kind = "pace") {
  if (kind === "spin") {
    if (WRIST_SPIN.has(name)) return "leg";
    let h = 2166136261;
    for (const ch of String(name)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return (h >>> 8) / 16777216 < 0.18 ? "leg" : "off";
  }
  if (FAST.has(name)) return "fast";
  if (MEDIUM.has(name)) return "medium";
  const p = paceRating(name);
  return p && p.role === "bowler" && p.bowl >= 78 ? "fast" : "medium";
}

const ROLE = { bat: "batter", wk: "keeper", ar: "allrounder", bowl: "bowler" };
const TYPE = { p: "pace", s: "spin", n: "none" };

/* [name, role, bat, bowl, type, skin index]; first 11 are the XI */
const DATA = {
  IND: {
    name: "India", captain: "Shubman Gill", keeper: "KL Rahul",
    rows: [
      ["Rohit Sharma", "bat", 86, 10, "s", 2], ["Shubman Gill", "bat", 88, 0, "n", 2],
      ["Virat Kohli", "bat", 91, 12, "p", 1], ["Shreyas Iyer", "bat", 82, 0, "n", 2],
      ["KL Rahul", "wk", 82, 0, "n", 3], ["Hardik Pandya", "ar", 74, 70, "p", 3],
      ["Ravindra Jadeja", "ar", 66, 78, "s", 3], ["Axar Patel", "ar", 62, 76, "s", 3],
      ["Kuldeep Yadav", "bowl", 20, 85, "s", 3], ["Jasprit Bumrah", "bowl", 16, 94, "p", 3],
      ["Mohammed Siraj", "bowl", 12, 80, "p", 4],
      ["Rishabh Pant", "wk", 78, 0, "n", 2], ["Yashasvi Jaiswal", "bat", 80, 15, "s", 3],
      ["Arshdeep Singh", "bowl", 14, 80, "p", 2], ["Washington Sundar", "ar", 58, 72, "s", 3]
    ]
  },
  AUS: {
    name: "Australia", captain: "Pat Cummins", keeper: "Josh Inglis",
    rows: [
      ["Travis Head", "bat", 87, 35, "s", 0], ["Mitchell Marsh", "ar", 80, 55, "p", 0],
      ["Matthew Short", "bat", 74, 45, "s", 0], ["Cameron Green", "ar", 76, 66, "p", 0],
      ["Marnus Labuschagne", "bat", 77, 35, "s", 0], ["Josh Inglis", "wk", 79, 0, "n", 0],
      ["Aaron Hardie", "ar", 62, 62, "p", 0], ["Pat Cummins", "bowl", 36, 88, "p", 0],
      ["Mitchell Starc", "bowl", 28, 88, "p", 0], ["Adam Zampa", "bowl", 14, 84, "s", 0],
      ["Josh Hazlewood", "bowl", 12, 87, "p", 0],
      ["Alex Carey", "wk", 72, 0, "n", 0], ["Cooper Connolly", "ar", 62, 58, "s", 0],
      ["Xavier Bartlett", "bowl", 24, 74, "p", 0], ["Nathan Ellis", "bowl", 18, 76, "p", 0]
    ]
  },
  PAK: {
    name: "Pakistan", captain: "Shaheen Shah Afridi", keeper: "Mohammad Rizwan",
    rows: [
      ["Saim Ayub", "bat", 76, 40, "s", 2], ["Fakhar Zaman", "bat", 78, 0, "n", 1],
      ["Babar Azam", "bat", 85, 0, "n", 1], ["Mohammad Rizwan", "wk", 80, 0, "n", 2],
      ["Salman Ali Agha", "ar", 72, 55, "s", 1], ["Hussain Talat", "ar", 60, 52, "p", 2],
      ["Mohammad Nawaz", "ar", 55, 70, "s", 2], ["Shaheen Shah Afridi", "bowl", 24, 86, "p", 1],
      ["Naseem Shah", "bowl", 20, 82, "p", 1], ["Haris Rauf", "bowl", 12, 80, "p", 2],
      ["Abrar Ahmed", "bowl", 8, 80, "s", 3],
      ["Abdullah Shafique", "bat", 72, 0, "n", 1], ["Hasan Ali", "bowl", 22, 76, "p", 2],
      ["Faheem Ashraf", "ar", 52, 68, "p", 2], ["Sufyan Muqeem", "bowl", 8, 76, "s", 2]
    ]
  },
  AFG: {
    name: "Afghanistan", captain: "Hashmatullah Shahidi", keeper: "Rahmanullah Gurbaz",
    rows: [
      ["Rahmanullah Gurbaz", "wk", 78, 0, "n", 2], ["Ibrahim Zadran", "bat", 80, 0, "n", 2],
      ["Sediqullah Atal", "bat", 70, 20, "s", 2], ["Rahmat Shah", "bat", 72, 20, "s", 2],
      ["Hashmatullah Shahidi", "bat", 72, 0, "n", 2], ["Azmatullah Omarzai", "ar", 70, 74, "p", 2],
      ["Mohammad Nabi", "ar", 64, 74, "s", 3], ["Gulbadin Naib", "ar", 56, 60, "p", 2],
      ["Rashid Khan", "bowl", 44, 90, "s", 3], ["Noor Ahmad", "bowl", 12, 82, "s", 2],
      ["Fazalhaq Farooqi", "bowl", 8, 80, "p", 2],
      ["Ikram Alikhil", "wk", 60, 0, "n", 2], ["Naveen-ul-Haq", "bowl", 16, 76, "p", 2],
      ["Mujeeb Ur Rahman", "bowl", 14, 78, "s", 2], ["Darwish Rasooli", "bat", 62, 30, "s", 2]
    ]
  },
  ZIM: {
    name: "Zimbabwe", captain: "Craig Ervine", keeper: "Tafadzwa Tsiga",
    rows: [
      ["Brian Bennett", "bat", 70, 35, "s", 5], ["Ben Curran", "bat", 64, 0, "n", 0],
      ["Craig Ervine", "bat", 68, 0, "n", 0], ["Sean Williams", "ar", 70, 60, "s", 0],
      ["Sikandar Raza", "ar", 74, 70, "s", 2], ["Wessly Madhevere", "ar", 58, 50, "s", 5],
      ["Tafadzwa Tsiga", "wk", 54, 0, "n", 5], ["Wellington Masakadza", "bowl", 28, 66, "s", 5],
      ["Richard Ngarava", "bowl", 16, 70, "p", 5], ["Blessing Muzarabani", "bowl", 12, 74, "p", 5],
      ["Tendai Chatara", "bowl", 8, 68, "p", 5],
      ["Clive Madande", "wk", 52, 0, "n", 5], ["Brad Evans", "ar", 42, 62, "p", 0],
      ["Trevor Gwandu", "bowl", 14, 64, "p", 5], ["Dion Myers", "bat", 58, 30, "p", 0]
    ]
  },
  NZ: {
    name: "New Zealand", captain: "Mitchell Santner", keeper: "Tom Latham",
    rows: [
      ["Will Young", "bat", 74, 0, "n", 0], ["Rachin Ravindra", "ar", 80, 58, "s", 2],
      ["Kane Williamson", "bat", 86, 30, "s", 0], ["Daryl Mitchell", "bat", 82, 40, "p", 0],
      ["Tom Latham", "wk", 76, 0, "n", 0], ["Glenn Phillips", "ar", 76, 55, "s", 0],
      ["Michael Bracewell", "ar", 62, 66, "s", 0], ["Mitchell Santner", "ar", 50, 78, "s", 0],
      ["Matt Henry", "bowl", 22, 84, "p", 0], ["Kyle Jamieson", "bowl", 30, 78, "p", 0],
      ["Will O'Rourke", "bowl", 6, 78, "p", 0],
      ["Devon Conway", "bat", 76, 0, "n", 0], ["Mark Chapman", "bat", 68, 20, "s", 1],
      ["Lockie Ferguson", "bowl", 12, 80, "p", 0], ["Jacob Duffy", "bowl", 14, 74, "p", 0]
    ]
  },
  SA: {
    name: "South Africa", captain: "Temba Bavuma", keeper: "Quinton de Kock",
    rows: [
      ["Quinton de Kock", "wk", 84, 0, "n", 0], ["Aiden Markram", "bat", 80, 50, "s", 0],
      ["Temba Bavuma", "bat", 76, 0, "n", 5], ["Matthew Breetzke", "bat", 74, 0, "n", 0],
      ["Tristan Stubbs", "bat", 74, 30, "s", 0], ["Dewald Brevis", "bat", 74, 25, "s", 0],
      ["Marco Jansen", "ar", 60, 80, "p", 0], ["Keshav Maharaj", "bowl", 30, 80, "s", 2],
      ["Kagiso Rabada", "bowl", 22, 87, "p", 5], ["Lungi Ngidi", "bowl", 10, 80, "p", 5],
      ["Nandre Burger", "bowl", 8, 76, "p", 0],
      ["Ryan Rickelton", "wk", 76, 0, "n", 0], ["Corbin Bosch", "ar", 52, 68, "p", 0],
      ["Wiaan Mulder", "ar", 64, 62, "p", 0], ["Senuran Muthusamy", "ar", 46, 66, "s", 2]
    ]
  },
  ENG: {
    name: "England", captain: "Harry Brook", keeper: "Jos Buttler",
    rows: [
      ["Jamie Smith", "bat", 74, 0, "n", 0], ["Ben Duckett", "bat", 78, 0, "n", 0],
      ["Joe Root", "bat", 86, 45, "s", 0], ["Harry Brook", "bat", 84, 20, "p", 0],
      ["Jos Buttler", "wk", 82, 0, "n", 0], ["Jacob Bethell", "ar", 70, 55, "s", 0],
      ["Will Jacks", "ar", 68, 58, "s", 0], ["Brydon Carse", "bowl", 36, 76, "p", 0],
      ["Jofra Archer", "bowl", 26, 86, "p", 4], ["Adil Rashid", "bowl", 24, 82, "s", 2],
      ["Saqib Mahmood", "bowl", 10, 74, "p", 2],
      ["Phil Salt", "wk", 76, 0, "n", 0], ["Jamie Overton", "ar", 50, 72, "p", 0],
      ["Mark Wood", "bowl", 16, 80, "p", 0], ["Rehan Ahmed", "ar", 40, 66, "s", 2]
    ]
  },
  SL: {
    name: "Sri Lanka", captain: "Charith Asalanka", keeper: "Kusal Mendis",
    rows: [
      ["Pathum Nissanka", "bat", 80, 0, "n", 3], ["Avishka Fernando", "bat", 70, 0, "n", 3],
      ["Kusal Mendis", "wk", 78, 0, "n", 3], ["Sadeera Samarawickrama", "bat", 68, 0, "n", 3],
      ["Charith Asalanka", "bat", 76, 40, "s", 3], ["Kamindu Mendis", "ar", 72, 50, "s", 3],
      ["Janith Liyanage", "ar", 62, 55, "p", 3], ["Wanindu Hasaranga", "ar", 44, 84, "s", 3],
      ["Dunith Wellalage", "ar", 46, 74, "s", 3], ["Maheesh Theekshana", "bowl", 22, 80, "s", 3],
      ["Asitha Fernando", "bowl", 8, 74, "p", 4],
      ["Nishan Madushka", "wk", 60, 0, "n", 3], ["Eshan Malinga", "bowl", 10, 72, "p", 3],
      ["Dilshan Madushanka", "bowl", 10, 76, "p", 3], ["Matheesha Pathirana", "bowl", 6, 78, "p", 3]
    ]
  },
  BAN: {
    name: "Bangladesh", captain: "Mehidy Hasan Miraz", keeper: "Litton Das",
    rows: [
      ["Tanzid Hasan", "bat", 68, 0, "n", 3], ["Saif Hassan", "bat", 64, 30, "s", 3],
      ["Najmul Hossain Shanto", "bat", 72, 30, "s", 3], ["Towhid Hridoy", "bat", 72, 0, "n", 3],
      ["Litton Das", "wk", 72, 0, "n", 3], ["Mehidy Hasan Miraz", "ar", 64, 76, "s", 3],
      ["Jaker Ali", "bat", 62, 0, "n", 3], ["Rishad Hossain", "bowl", 30, 74, "s", 3],
      ["Taskin Ahmed", "bowl", 18, 78, "p", 3], ["Mustafizur Rahman", "bowl", 8, 80, "p", 3],
      ["Tanzim Hasan Sakib", "bowl", 22, 72, "p", 3],
      ["Soumya Sarkar", "ar", 62, 45, "p", 3], ["Nasum Ahmed", "bowl", 18, 72, "s", 3],
      ["Shoriful Islam", "bowl", 12, 74, "p", 3], ["Nahid Rana", "bowl", 6, 76, "p", 4]
    ]
  }
};

/* ---- Qualifier placeholders: fictional names, associate-level ratings ---- */
export const QUALIFIER_SLOTS = ["QF1", "QF2", "QF3", "Q-A"];
const Q_NAMES = { QF1: "Qualifier 1", QF2: "Qualifier 2", QF3: "Qualifier 3", "Q-A": "Qualifier Champion" };
const FIRST = ["Aaron", "Bilal", "Callum", "Dev", "Elias", "Faisal", "Gareth", "Hamid", "Ivan", "Jonah",
  "Kofi", "Liam", "Marco", "Nikhil", "Owen", "Pieter", "Rafael", "Sami", "Tomas", "Yusuf"];
const LAST = ["Ardent", "Brightwater", "Calder", "Dunmore", "Ellery", "Fairholm", "Garvey", "Halloran", "Ingram", "Jessop",
  "Kestrel", "Lowther", "Marlow", "Norcott", "Okafor", "Penrose", "Quill", "Ravensby", "Selwyn", "Thorne"];
/* role, bat, bowl, type: an associate side's shape */
const Q_TEMPLATE = [["wk", 60, 0, "n"], ["bat", 62, 0, "n"], ["bat", 64, 20, "s"], ["bat", 60, 30, "p"],
  ["ar", 56, 58, "s"], ["ar", 52, 60, "p"], ["bat", 50, 0, "n"], ["bowl", 26, 64, "s"], ["bowl", 18, 66, "p"],
  ["bowl", 12, 64, "p"], ["bowl", 8, 62, "s"],
  ["wk", 48, 0, "n"], ["bat", 54, 0, "n"], ["bowl", 14, 60, "p"], ["ar", 44, 54, "s"]];
const Q_STRENGTH = { QF1: 4, QF2: 2, QF3: 0, "Q-A": 8 };
QUALIFIER_SLOTS.forEach((code, t) => {
  const rows = Q_TEMPLATE.map(([role, bat, bowl, type], i) => {
    const name = `${FIRST[(i * 7 + t * 3) % FIRST.length]} ${LAST[(i * 11 + t * 5) % LAST.length]}`;
    const adj = (r) => (r ? Math.max(5, r + Q_STRENGTH[code]) : 0);
    /* about one in four of a side bats left-handed, as in most teams */
    if ((i * 3 + t) % 4 === 1) LEFT_BAT.add(name);
    if (type !== "n" && (i + t) % 4 === 2) LEFT_ARM.add(name);
    return [name, role, adj(bat), adj(bowl), type, (i * 5 + t * 2) % SKIN_TONES.length];
  });
  DATA[code] = { name: Q_NAMES[code], captain: rows[2][0], keeper: rows[0][0], rows, placeholder: true };
});

/* the bowlers who'd take the overs: the XI's five or six best, opening pace first */
export function bowlingOrder(players) {
  const bowlers = players.filter((p) => p.bowling !== "none" && p.bowl >= 40 && !p.keeper)
    .sort((a, b) => b.bowl - a.bowl).slice(0, 6);
  if (bowlers.length < 5) {
    const more = players.filter((p) => !bowlers.includes(p) && !p.keeper).sort((a, b) => b.bowl - a.bowl);
    bowlers.push(...more.slice(0, 5 - bowlers.length));
  }
  const pace = bowlers.filter((p) => p.bowling === "pace");
  const openers = pace.slice(0, 2);
  const order = [...openers, ...bowlers.filter((p) => !openers.includes(p))];
  return order.map((p) => [p.name, p.bowling === "spin" ? "spin" : "pace"]);
}

function expand(code, d) {
  const squad = d.rows.map(([name, role, bat, bowl, type, skin]) => ({
    name, role: ROLE[role], bat, bowl, bowling: TYPE[type], keeper: name === d.keeper, skin: SKIN_TONES[skin],
    hand: batHand(name), arm: bowlArm(name)
  }));
  return team(code, d.name, squad, squad.slice(0, 11).map((p) => p.name), d);
}
function team(code, name, squad, xi, d) {
  const byName = new Map(squad.map((p) => [p.name, p]));
  const xiPlayers = xi.map((n) => byName.get(n));
  const bat = xiPlayers.map((p) => p.bat).sort((a, b) => b - a).slice(0, 7);
  const bowl = xiPlayers.map((p) => p.bowl).sort((a, b) => b - a).slice(0, 5);
  const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  return {
    code, name, players: xi, bench: squad.map((p) => p.name).filter((n) => !xi.includes(n)), squad,
    captain: d.captain, keeper: d.keeper, bowl: bowlingOrder(xiPlayers),
    rating: Math.round((avg(bat) + avg(bowl)) / 2), ...(d.placeholder ? { placeholder: true } : {})
  };
}

export const SQUADS = Object.fromEntries(Object.entries(DATA).map(([code, d]) => [code, expand(code, d)]));
export const TEAM_CODES = Object.keys(SQUADS);

/* a player's record by team code and name */
export function playerInfo(code, name) {
  const t = SQUADS[code];
  return t ? t.squad.find((p) => p.name === name) || null : null;
}

/* a team for createMatch / simulateMatch, optionally with a chosen XI
   (11 names from the squad, in batting order) and keeper/captain */
export function makeTeam(code, { xi, keeper, captain } = {}) {
  const base = SQUADS[code];
  if (!base) throw new Error(`Unknown team ${code}`);
  if (!xi) return { ...base, short: code };
  const squad = base.squad.map((p) => ({ ...p, keeper: p.name === (keeper || (xi.includes(base.keeper) ? base.keeper : null)) }));
  const k = (squad.find((p) => p.keeper) || squad.find((p) => xi.includes(p.name) && p.role === "keeper") || {}).name || null;
  squad.forEach((p) => { p.keeper = p.name === k; });
  const d = { captain: captain || (xi.includes(base.captain) ? base.captain : xi[0]), keeper: k, placeholder: base.placeholder };
  return { ...team(code, base.name, squad, xi, d), short: code };
}

/* give a Qualifier slot its real team name (and optionally real players:
   [{ name, role, bat, bowl, bowling, skin }], 15 of them, XI first) */
export function nameQualifier(slot, { name, players, captain, keeper } = {}) {
  const base = SQUADS[slot];
  if (!base || !QUALIFIER_SLOTS.includes(slot)) throw new Error(`${slot} is not a Qualifier slot`);
  const squad = players ? players.map((p) => ({ bat: 40, bowl: 0, bowling: "none", role: "batter", skin: SKIN_TONES[2], hand: "R", arm: "R", ...p })) : base.squad;
  const k = keeper || (squad.find((p) => p.role === "keeper") || squad[0]).name;
  squad.forEach((p) => { p.keeper = p.name === k; });
  SQUADS[slot] = team(slot, name || base.name, squad, squad.slice(0, 11).map((p) => p.name),
    { captain: captain || (players ? squad[0].name : base.captain), keeper: k, placeholder: !players });
  return SQUADS[slot];
}

/* a team from any 11+ player records (Story Mode's club and county sides):
   players [{ name, role, bat, bowl, bowling, skin, hand, arm }], XI first */
export function buildTeam(code, name, players, { captain, keeper } = {}) {
  const squad = players.map((p) => ({ bat: 40, bowl: 0, bowling: "none", role: "batter", skin: SKIN_TONES[2], hand: "R", arm: "R", ...p }));
  squad.forEach((p) => registerHands(p.name, p.hand, p.arm));
  const k = keeper || (squad.find((p) => p.role === "keeper") || squad[0]).name;
  squad.forEach((p) => { p.keeper = p.name === k; });
  return { ...team(code, name, squad, squad.slice(0, 11).map((p) => p.name), { captain: captain || squad[0].name, keeper: k }), short: code };
}

/* "Virat Kohli" -> "V. Kohli" for tight spaces on the HUD */
export function shortName(name) {
  const parts = name.split(" ");
  return parts.length < 2 ? name : `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}
