/* ==========================================================================
   Story Mode squads: real clubs and counties, fictional players.

   Every side is built by buildTeam (game/squads.js) in the same shape as the
   international squads, so the match engine and the simulator treat them
   alike. Jake Marlow is put into his side by storyTeam(code, hero): where he
   bats depends on his role, and his ratings come from his career skills.

   Kits are in each club's colours. No player here is a real person.
   ========================================================================== */
import { buildTeam, SKIN_TONES } from "../squads.js?v=4";

export const HERO_NAME = "Jake Marlow";
export const RIVAL_NAME = "Ryan Doherty";

/* role code, bat, bowl, type (p pace / s spin / n none), skin index, hand, arm */
const SIDES = {
  ACC: {
    name: "Accrington", short: "ACC", kit: { shirt: "#1d2b57", trim: "#c8102e", trousers: "#1d2b57", helmet: "#1d2b57" },
    captain: "Martin Hesketh", keeper: "Zeke Mensah",
    rows: [
      ["Tom Barraclough", "bat", 48, 0, "n", 0], ["Zeke Mensah", "wk", 46, 0, "n", 4],
      ["Martin Hesketh", "bat", 50, 18, "s", 0], ["Dwayne Charles", "ar", 64, 62, "p", 5, "R", "R"],
      ["Imran Valli", "bat", 44, 0, "n", 2, "L"], ["Lee Ormerod", "ar", 38, 46, "s", 0],
      ["Sam Duckworth", "bat", 36, 0, "n", 1], ["Kieran Walsh", "bowl", 20, 50, "p", 0],
      ["Asif Patel", "bowl", 16, 48, "s", 3], ["Josh Haworth", "bowl", 12, 46, "p", 1, "R", "L"],
      ["Neil Pickup", "bowl", 10, 44, "p", 0],
      ["Ollie Rushton", "bat", 34, 0, "n", 0], ["Bilal Hussain", "bowl", 12, 42, "s", 3]
    ]
  },
  HAS: {
    name: "Haslingden", short: "HAS", kit: { shirt: "#0f5a3a", trim: "#f2c230", trousers: "#0b3d27", helmet: "#0b3d27" },
    captain: "Gary Ainsworth", keeper: "Paul Entwistle",
    rows: [
      ["Danny Holt", "bat", 46, 0, "n", 0], ["Paul Entwistle", "wk", 42, 0, "n", 0],
      ["Gary Ainsworth", "bat", 50, 20, "s", 1], ["Shane Mitchell", "ar", 62, 60, "p", 0, "L", "R"],
      ["Rizwan Akhtar", "bat", 44, 0, "n", 3], ["Chris Nuttall", "ar", 36, 46, "s", 0],
      ["Andy Kay", "bat", 34, 0, "n", 1], ["Matt Lord", "bowl", 22, 50, "p", 0],
      ["Faisal Qureshi", "bowl", 16, 48, "s", 3], ["Ben Taylor", "bowl", 12, 46, "p", 0],
      ["Ryan Booth", "bowl", 10, 44, "p", 1],
      ["Tim Rigby", "bat", 30, 0, "n", 0]
    ]
  },
  /* Glen Whitlock's trial: two academy sides at Old Trafford */
  LAR: {
    name: "Academy Reds", short: "LAR", kit: { shirt: "#c8102e", trim: "#f4f2ea", trousers: "#1b2a55", helmet: "#1b2a55" },
    captain: "Harvey Lunt", keeper: "Will Greenhalgh",
    rows: [
      ["Harvey Lunt", "bat", 54, 0, "n", 0], ["Will Greenhalgh", "wk", 50, 0, "n", 0],
      ["Arjun Mistry", "bat", 56, 20, "s", 2], ["Corey Fielding", "bat", 52, 0, "n", 1, "L"],
      ["Nathan Crook", "ar", 46, 52, "p", 0], ["Ibrahim Saleem", "ar", 44, 54, "s", 3],
      ["Jordan Platt", "bat", 40, 0, "n", 0], ["Luke Halliwell", "bowl", 20, 56, "p", 0],
      ["Ethan Byrne", "bowl", 16, 54, "p", 1, "R", "L"], ["Rahul Desai", "bowl", 14, 54, "s", 2],
      ["Sean Kirkham", "bowl", 10, 52, "p", 0]
    ]
  },
  LAB: {
    name: "Academy Blues", short: "LAB", kit: { shirt: "#1b2a55", trim: "#c8102e", trousers: "#1b2a55", helmet: "#c8102e" },
    captain: "Owen Clegg", keeper: "Max Fairclough",
    rows: [
      ["Owen Clegg", "bat", 54, 0, "n", 0], ["Max Fairclough", "wk", 50, 0, "n", 1],
      ["Yusuf Bhatti", "bat", 56, 18, "s", 3, "L"], ["Kyle Hindle", "bat", 52, 0, "n", 0],
      ["Aidan Moss", "ar", 46, 52, "p", 0], ["Dev Chauhan", "ar", 44, 54, "s", 2],
      ["Reece Holden", "bat", 40, 0, "n", 0], ["Toby Marsden", "bowl", 20, 56, "p", 0],
      ["Kai Nwosu", "bowl", 16, 56, "p", 5], ["Liam Royle", "bowl", 14, 52, "s", 0, "L", "L"],
      ["Jack Ashworth", "bowl", 10, 52, "p", 1]
    ]
  },
  LAN2: {
    name: "Lancashire Second XI", short: "LAN", kit: { shirt: "#c8102e", trim: "#f2c230", trousers: "#1b2a55", helmet: "#1b2a55" },
    captain: "Adam Hurst", keeper: "Will Greenhalgh",
    rows: [
      ["Harvey Lunt", "bat", 58, 0, "n", 0], ["Owen Clegg", "bat", 58, 0, "n", 0],
      ["Adam Hurst", "bat", 62, 22, "s", 1], ["Arjun Mistry", "bat", 60, 20, "s", 2],
      ["Will Greenhalgh", "wk", 54, 0, "n", 0], ["Nathan Crook", "ar", 50, 56, "p", 0],
      ["Ibrahim Saleem", "ar", 48, 58, "s", 3], ["Luke Halliwell", "bowl", 22, 60, "p", 0],
      ["Kai Nwosu", "bowl", 18, 60, "p", 5], ["Rahul Desai", "bowl", 14, 58, "s", 2],
      ["Sean Kirkham", "bowl", 10, 58, "p", 0],
      ["Kyle Hindle", "bat", 54, 0, "n", 0]
    ]
  },
  LAN: {
    name: "Lancashire", short: "LAN", kit: { shirt: "#c8102e", trim: "#f2c230", trousers: "#1b2a55", helmet: "#1b2a55" },
    captain: "Adam Hurst", keeper: "Rob Whiteley",
    rows: [
      ["Danny Kershaw", "bat", 72, 0, "n", 0], ["Callum Pryce", "bat", 70, 30, "p", 0],
      ["Adam Hurst", "bat", 68, 24, "s", 1], ["Matt Sefton", "bat", 70, 0, "n", 0, "L"],
      ["Rob Whiteley", "wk", 64, 0, "n", 0], ["Hamza Iqbal", "ar", 60, 66, "s", 3],
      ["Tom Wolstenholme", "ar", 56, 64, "p", 0], ["George Atkin", "bowl", 28, 70, "p", 0],
      ["Kai Nwosu", "bowl", 20, 66, "p", 5], ["Nikhil Rao", "bowl", 16, 68, "s", 2, "R", "L"],
      ["Sean Kirkham", "bowl", 12, 64, "p", 0]
    ]
  },
  DUR2: {
    name: "Durham Second XI", short: "DUR", kit: { shirt: "#1c2a5c", trim: "#5fb3e6", trousers: "#1c2a5c", helmet: "#1c2a5c" },
    captain: "Jamie Robson", keeper: "Craig Elliott",
    rows: [
      ["Jamie Robson", "bat", 58, 0, "n", 0], ["Lewis Charlton", "bat", 56, 0, "n", 0, "L"],
      ["Mark Dodds", "bat", 60, 18, "s", 0], ["Ashok Varma", "bat", 58, 0, "n", 2],
      ["Craig Elliott", "wk", 52, 0, "n", 1], ["Ben Hetherington", "ar", 50, 56, "p", 0],
      ["Stuart Milburn", "ar", 46, 56, "s", 0], ["Josh Armstrong", "bowl", 22, 60, "p", 0],
      ["Kofi Asante", "bowl", 18, 60, "p", 5], ["Dale Tweddle", "bowl", 14, 58, "s", 0, "R", "L"],
      ["Gavin Hall", "bowl", 10, 56, "p", 1]
    ]
  },
  DER2: {
    name: "Derbyshire Second XI", short: "DER", kit: { shirt: "#2a6fb0", trim: "#f2c230", trousers: "#1a3a5f", helmet: "#1a3a5f" },
    captain: "Steve Bagshaw", keeper: "Ollie Wragg",
    rows: [
      ["Steve Bagshaw", "bat", 60, 0, "n", 0], ["Ollie Wragg", "wk", 56, 0, "n", 0],
      ["Harpreet Gill", "bat", 60, 20, "s", 2], ["Dan Flint", "bat", 58, 0, "n", 1, "L"],
      ["Joe Slack", "ar", 52, 56, "p", 0], ["Zain Malik", "ar", 48, 58, "s", 3],
      ["Chris Wheeldon", "bat", 44, 0, "n", 0], ["Rory Bramley", "bowl", 22, 62, "p", 0],
      ["Tunde Bello", "bowl", 18, 60, "p", 5], ["Mike Hollis", "bowl", 14, 58, "s", 0],
      ["Pete Swindell", "bowl", 10, 58, "p", 1, "R", "L"]
    ]
  },
  YOR: {
    name: "Yorkshire", short: "YOR", kit: { shirt: "#1c3f94", trim: "#f2c200", trousers: "#14295f", helmet: "#14295f" },
    captain: "Ben Ackroyd", keeper: "Josh Sugden",
    rows: [
      ["Ben Ackroyd", "bat", 72, 0, "n", 0], ["Ryan Doherty", "bat", 66, 34, "p", 0],
      ["Sam Hirst", "bat", 70, 20, "s", 0, "L"], ["Faraz Mahmood", "bat", 68, 0, "n", 3],
      ["Josh Sugden", "wk", 62, 0, "n", 1], ["Liam Brearley", "ar", 58, 66, "p", 0],
      ["Kamran Shah", "ar", 54, 66, "s", 3], ["Will Thackray", "bowl", 26, 70, "p", 0],
      ["Jordan Ibe", "bowl", 20, 68, "p", 5], ["Matty Ramsden", "bowl", 16, 68, "s", 0, "R", "L"],
      ["Tom Firth", "bowl", 12, 66, "p", 1]
    ]
  }
};

const ROLE = { bat: "batter", wk: "keeper", ar: "allrounder", bowl: "bowler" };
const TYPE = { p: "pace", s: "spin", n: "none" };
const HERO_ROLE = { Batter: "batter", Bowler: "bowler", "All-rounder": "allrounder", Wicketkeeper: "keeper" };
/* where he bats: a batter at 3, a keeper at 5, an all-rounder at 6, a bowler at 9 */
/* a batter or keeper opens: with hero-only play he must be sure of a bat (from
   No. 3 a big opening stand would leave him padded up all match). An
   all-rounder or bowler still gets his overs if he never bats. */
const HERO_SLOT = { batter: 0, keeper: 1, allrounder: 5, bowler: 8 };

export const TEAM_IDS = Object.keys(SIDES);
export const teamKit = (code) => (SIDES[code] ? SIDES[code].kit : null);
export const teamName = (code) => (SIDES[code] ? SIDES[code].name : code);

/* the hero's player record from his saved story profile */
export function heroRecord(hero = {}) {
  const role = HERO_ROLE[hero.role] || "batter";
  const skills = hero.skills || {};
  const style = hero.bowling || "Doesn't bowl";
  const bowling = /spin/i.test(style) ? "spin" : /doesn't/i.test(style) ? "none" : "pace";
  const bat = Math.round(Math.max(20, Math.min(95, skills.Batting ?? (role === "bowler" ? 34 : 64))));
  const bowl = bowling === "none" ? 0 : Math.round(Math.max(20, Math.min(95, skills.Bowling ?? (role === "batter" ? 30 : 64))));
  return {
    name: HERO_NAME, role, bat, bowl, bowling, skin: SKIN_TONES[1],
    hand: /left/i.test(hero.hand || "") ? "L" : "R", arm: /left-arm/i.test(style) ? "L" : "R", hero: true
  };
}

/* a story side, with Jake in it when `hero` is given (his slot in the order
   comes from his role; whoever he replaces drops out). A keeper Jake takes
   the gloves. */
export function storyTeam(code, hero = null) {
  const side = SIDES[code];
  if (!side) throw new Error(`Unknown story team ${code}`);
  let players = side.rows.map(([name, role, bat, bowl, type, skin, hand = "R", arm = "R"]) => ({
    name, role: ROLE[role], bat, bowl, bowling: TYPE[type], skin: SKIN_TONES[skin], hand, arm
  }));
  let keeper = side.keeper;
  if (hero) {
    const rec = heroRecord(hero);
    const xi = players.slice(0, 11);
    const bench = players.slice(11);
    /* drop the XI player most like him (same role, weakest), else the last of the XI */
    const same = xi.filter((p) => p.role === rec.role && p.name !== RIVAL_NAME && p.name !== side.captain)
      .sort((a, b) => (a.bat + a.bowl) - (b.bat + b.bowl));
    const out = same[0] || xi[xi.length - 1];
    const rest = xi.filter((p) => p !== out);
    rest.splice(Math.min(HERO_SLOT[rec.role], rest.length), 0, rec);
    players = [...rest, out, ...bench];
    if (rec.role === "keeper") keeper = HERO_NAME;
  }
  const team = buildTeam(side.short, side.name, players, { captain: side.captain, keeper });
  return { ...team, storyCode: code, kit: side.kit };
}

/* every fictional name, for tests: none may be a real international player */
export function allStoryNames() {
  return Object.values(SIDES).flatMap((s) => s.rows.map((r) => r[0]));
}
