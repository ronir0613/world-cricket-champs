/* ==========================================================================
   Every side the game can field, by code: the national squads
   (game/squads.js) and the fictional franchise sides of the T20 leagues.

   resolveTeam(code) -> a team for createMatch / simulateMatch / the 3D match
                        ({ code, name, short, players, squad, bowl, kit? })
   teamInfo(code)    -> { code, name, short, flag, colour } for menus
   leagueTeams(id)   -> the codes of a league's franchises

   Franchise codes are "<league>-<club>" (PTL-HAW). Each franchise is drafted
   from the national squads, the same every time: a keeper, five batters,
   three all-rounders and six bowlers, best first in a snake draft. Names are
   made up; no real league or club.
   Pure data, no DOM, no three.js: safe to import in Node.
   ========================================================================== */
import { SQUADS, buildTeam } from "./squads.js";

/* the countries: flag file (assets/flags) and a colour for menus */
export const NATIONS = {
  IND: { name: "India", flag: "IN.svg", colour: "#1f5fbf" },
  AUS: { name: "Australia", flag: "AU.svg", colour: "#f2c230" },
  ENG: { name: "England", flag: "ENG.svg", colour: "#2a5bd7" },
  PAK: { name: "Pakistan", flag: "PK.svg", colour: "#1d7a44" },
  NZ: { name: "New Zealand", flag: "NZ.svg", colour: "#1d1f24" },
  SA: { name: "South Africa", flag: "ZA.svg", colour: "#1f6b3a" },
  SL: { name: "Sri Lanka", flag: "LK.svg", colour: "#24459a" },
  BAN: { name: "Bangladesh", flag: "BD.svg", colour: "#1d7a44" },
  AFG: { name: "Afghanistan", flag: "AF.svg", colour: "#2a5bd7" },
  ZIM: { name: "Zimbabwe", flag: "ZW.svg", colour: "#d43c3c" }
};
export const NATION_CODES = Object.keys(NATIONS);

/* the leagues' clubs: name, short code and kit (shirt, trim, trousers, helmet) */
export const LEAGUES = {
  PTL: {
    name: "Premier Twenty League", seed: 3,
    clubs: [
      ["HAW", "Harbour Hawks", "#0f4c81", "#f2c230"], ["CAP", "Capital Comets", "#c8102e", "#f4f2ea"],
      ["RIV", "Riverside Royals", "#5b2a86", "#f2c230"], ["HIG", "Highland Lions", "#1f6b3a", "#f08a3c"],
      ["CST", "Coastal Strikers", "#0a8fa0", "#1b2a55"], ["DES", "Desert Falcons", "#c9791a", "#3a1f0f"],
      ["MET", "Metro Titans", "#2a2d34", "#e63946"], ["VAL", "Valley Warriors", "#2a5bd7", "#f4f2ea"]
    ]
  },
  CTC: {
    name: "Continental T20 Cup", seed: 11,
    clubs: [
      ["SUM", "Summit Stallions", "#7a1f3d", "#f2c230"], ["BAY", "Bayside Breakers", "#1d8fd1", "#f4f2ea"],
      ["IRO", "Ironvale Giants", "#4a4f57", "#f08a3c"], ["LAK", "Lakeside Lynx", "#15945e", "#1d1f24"],
      ["RED", "Redcliff Rangers", "#b3261e", "#1b2a55"], ["SOU", "Southport Sharks", "#14213d", "#7fd1c7"]
    ]
  }
};
export const leagueTeams = (id) => (LEAGUES[id] ? LEAGUES[id].clubs.map(([c]) => `${id}-${c}`) : []);

function darker(hex, k = 0.55) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s) => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, "0");
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/* the national players, every squad, as one pool */
function pool() {
  const out = [];
  for (const [code, t] of Object.entries(SQUADS)) {
    if (t.placeholder) continue;
    for (const p of t.squad) out.push({ ...p, nation: code });
  }
  return out;
}
const value = (p) => (p.role === "allrounder" ? (p.bat + p.bowl) / 1.6 : p.role === "bowler" ? p.bowl : p.role === "keeper" ? p.bat + 4 : p.bat);
/* a seeded shuffle so two leagues don't end up with the same sides */
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const built = new Map();
function draftLeague(id) {
  if (built.has(id)) return built.get(id);
  const L = LEAGUES[id];
  const n = L.clubs.length;
  const rng = seeded(L.seed);
  /* a little noise in the order so each league drafts differently */
  const players = pool().map((p) => ({ p, v: value(p) + rng() * 6 })).sort((a, b) => b.v - a.v).map((x) => x.p);
  const rosters = L.clubs.map(() => []);
  const taken = new Set();
  const QUOTA = [["keeper", 1], ["batter", 5], ["allrounder", 3], ["bowler", 6]];
  for (const [role, count] of QUOTA) {
    let list = players.filter((p) => p.role === role && !taken.has(p.name));
    for (let round = 0; round < count; round++) {
      const order = round % 2 ? [...rosters.keys()].reverse() : [...rosters.keys()];
      for (const i of order) {
        if (!list.length) list = players.filter((p) => !taken.has(p.name));      /* short of a role: best left */
        const pick = list.shift();
        if (!pick) break;
        taken.add(pick.name);
        rosters[i].push(pick);
      }
    }
  }
  const teams = L.clubs.map(([club, name, shirt, trim], i) => {
    const code = `${id}-${club}`;
    const r = rosters[i];
    const keeper = r.find((p) => p.role === "keeper") || r[0];
    const by = (role) => r.filter((p) => p.role === role && p !== keeper);
    const bat = by("batter").sort((a, b) => b.bat - a.bat), ar = by("allrounder").sort((a, b) => b.bat + b.bowl - a.bat - a.bowl), bowl = by("bowler").sort((a, b) => b.bowl - a.bowl);
    const xi = [keeper, ...bat.slice(0, 4), ...ar.slice(0, 2), ...bowl.slice(0, 4)];
    const order = [...xi.filter((p) => p.role !== "bowler").sort((a, b) => b.bat - a.bat), ...xi.filter((p) => p.role === "bowler").sort((a, b) => b.bat - a.bat)];
    const bench = r.filter((p) => !xi.includes(p));
    const captain = [...xi].sort((a, b) => b.bat + b.bowl / 2 - a.bat - a.bowl / 2)[0].name;
    const players = [...order, ...bench].map((p) => ({ name: p.name, role: p.role, bat: p.bat, bowl: p.bowl, bowling: p.bowling, skin: p.skin, hand: p.hand, arm: p.arm }));
    const t = buildTeam(code, name, players, { captain, keeper: keeper.name });
    t.short = club;
    t.kit = { shirt, trim, trousers: darker(shirt), helmet: darker(shirt, 0.45) };
    t.league = id;
    return t;
  });
  const map = new Map(teams.map((t) => [t.code, t]));
  built.set(id, map);
  return map;
}

/* a team for a match, by code */
export function resolveTeam(code) {
  if (SQUADS[code]) return { ...SQUADS[code], short: code };
  const league = String(code).split("-")[0];
  if (LEAGUES[league]) {
    const t = draftLeague(league).get(code);
    if (t) return { ...t };
  }
  throw new Error(`Unknown team ${code}`);
}
export function isTeam(code) {
  try { resolveTeam(code); return true; } catch (_) { return false; }
}

/* name, short code, flag and colour for menus */
export function teamInfo(code) {
  if (NATIONS[code]) return { code, short: code, ...NATIONS[code] };
  if (SQUADS[code]) return { code, short: code, name: SQUADS[code].name, flag: "", colour: "#6b7280" };
  const [league, club] = String(code).split("-");
  const row = LEAGUES[league] && LEAGUES[league].clubs.find(([c]) => c === club);
  if (row) return { code, short: club, name: row[1], flag: "", colour: row[2], trim: row[3], league };
  return { code, short: code, name: code, flag: "", colour: "#6b7280" };
}

/* a white Test kit in the team's colours: cap, helmet and trim */
export function whitesKit(kit = {}) {
  const team = kit.helmet || kit.trousers || kit.shirt || "#1c2541";
  return { shirt: "#f4f2ea", trousers: "#f1efe6", helmet: team, trim: kit.shirt && kit.shirt.toLowerCase() !== "#f4f2ea" ? kit.shirt : team };
}
