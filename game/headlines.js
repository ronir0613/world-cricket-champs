/* ==========================================================================
   Headlines about the player's own matches, for the Home news card:
     "India beat Australia by 2 runs in the CWC27 Final: Siraj 3/7"

   matchHeadline({ teams: [name, name], winner (0 | 1 | null), by, margin,
     label, kind, star: { name, line } })   -> the headline (pure, tested)
   standoutFromCompact(result)              -> { name, line } from a saved result
   contextOf(label, kind)                   -> "in the CWC27 Final", ...
   ========================================================================== */

const surname = (name) => { const parts = String(name || "").trim().split(/\s+/); return parts[parts.length - 1] || ""; };

/* "in the CWC27 Final", "in the 2nd ODI", "in IPL Match 12", "in a Quick Match" */
export function contextOf(label = "", kind = "") {
  if (kind === "quick" || /^Quick Match/.test(label)) return "in a Quick Match";
  if (kind === "practice" || /^Practice match/.test(label)) return "in a practice match";
  if (kind === "story" || /^Story Mode/.test(label)) return "in Story Mode";
  const parts = String(label).split(" · ").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return "";
  if (kind !== "series" && parts.length === 1) return `at ${parts[0]}`;
  if (kind === "series" || parts.length === 1) {
    /* "2nd ODI v Australia" -> "in the 2nd ODI" */
    const game = parts[parts.length - 1].replace(/\s+v\s+.*$/, "");
    return `in the ${game}`;
  }
  const comp = parts[0];
  let stage = parts[parts.length - 1].replace(/^Semi-Finals$/, "Semi-Final").replace(/^Quarter-Finals$/, "Quarter-Final");
  if (/^(Final|Semi-Final|Quarter-Final|Eliminator|Qualifier \d|Qualifier)$/.test(stage)) return `in the ${comp} ${stage}`;
  return `in ${comp} ${stage}`;
}

/* the standout's short figures: "3/7" for a bowler, "84*" for a batter */
export function shortFigures(line = "") {
  const parts = String(line).split(" & ");
  const bat = parts.map((p) => p.match(/^(\d+)(\*?) \(\d+\)$/)).find(Boolean);
  const bowl = parts.map((p) => p.match(/^(\d+)\/(\d+)/)).find(Boolean);
  if (bowl && (!bat || Number(bowl[1]) * 22 >= Number(bat[1]))) return `${bowl[1]}/${bowl[2]}`;
  if (bat) return `${bat[1]}${bat[2]}`;
  return "";
}

export function matchHeadline({ teams = ["", ""], winner = null, by = "", margin = 0, label = "", kind = "", star = null }) {
  const [a, b] = teams;
  const where = contextOf(label, kind);
  let lead;
  if (winner === 0 || winner === 1) {
    const w = teams[winner], l = teams[1 - winner];
    const m = Number(margin) || 0;
    const how = by === "runs" ? ` by ${m} run${m === 1 ? "" : "s"}`
      : by === "wickets" ? ` by ${m} wicket${m === 1 ? "" : "s"}`
      : by === "innings" ? ` by an innings and ${m} run${m === 1 ? "" : "s"}`
      : by === "super over" ? " in a super over" : "";
    lead = `${w} beat ${l}${how}`;
  } else lead = by === "draw" ? `${a} and ${b} draw` : `${a} and ${b} tie`;
  const fig = star && star.name ? shortFigures(star.line) : "";
  return `${lead}${where ? ` ${where}` : ""}${fig ? `: ${surname(star.name)} ${fig}` : ""}`;
}

/* the standout from a saved compact result (competitions, series, CWC27):
   innings[].bat [name, runs, balls, out], innings[].bowl [name, balls, runs, wkts] */
export function standoutFromCompact(r) {
  if (!r || !Array.isArray(r.innings)) return null;
  const pts = new Map();
  const get = (name) => pts.get(name) || pts.set(name, { name, runs: 0, balls: 0, out: 1, wkts: 0, conc: 0, bb: 0 }).get(name);
  for (const inn of r.innings) {
    for (const [name, runs, balls, out] of inn.bat || []) { const p = get(name); p.runs += runs; p.balls += balls; p.out = out; }
    for (const [name, balls, runs, wkts] of inn.bowl || []) { const p = get(name); p.wkts += wkts; p.conc += runs; p.bb += balls; }
  }
  let best = null, top = 0;
  for (const p of pts.values()) {
    const s = p.runs + p.wkts * 22;
    if (s > top) { top = s; best = p; }
  }
  if (!best) return null;
  const bits = [];
  if (best.balls) bits.push(`${best.runs}${best.out ? "" : "*"} (${best.balls})`);
  if (best.bb) bits.push(`${best.wkts}/${best.conc} (${Math.floor(best.bb / 6)}.${best.bb % 6})`);
  return { name: best.name, line: bits.join(" & ") };
}
