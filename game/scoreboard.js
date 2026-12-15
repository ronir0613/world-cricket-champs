/* ==========================================================================
   The scoreboard system: one set of pieces, four looks.

   The look comes from the match (matchTheme): a Test is Heritage Green, a
   World Cup campaign (CWC27, the ICC events) Royal Violet, a franchise league
   Electric Sport, anything else (bilateral series, Quick Match, practice)
   Broadcast Blue. The colours, type and corners live in game.css as tokens
   on .m-root[data-theme]; this file only builds markup from match data, so
   the same markup wears all four.

   matchTheme(options, teams)     -> "wc" | "league" | "test" | "regular"
   matchBrand(options)            -> { name, short, stage, knockout, final }
   crestHtml(team, cls)           -> the flag, or a kit-colour badge with the code
   bugHtml(match, inn, teams, cfg)-> the live bar's inner markup
   presentHtml(match, teams, cfg) -> the innings break / stumps / result card
   playerOfMatch(match, winner)   -> { name, team, line } or null
   Pure: no three.js, no globals beyond the DOM-free data it is given.
   ========================================================================== */
import { NATIONS } from "./teams.js";
import { COMPETITIONS } from "./competitions.js";

const compOf = (options) => (options.comp && options.comp.kind === "comp" ? COMPETITIONS[options.comp.id] || null : null);

export function matchTheme(options = {}, teams = []) {
  if (options.format === "Test") return "test";
  const comp = compOf(options);
  if (options.cwc || (comp && comp.kind === "icc")) return "wc";
  if ((comp && comp.kind === "league") || teams.some((t) => t && t.league)) return "league";
  return "regular";
}

/* the competition's name and this match's place in it, from the label the
   menus pass ("CWC27 · Match 12 · Group A", "PTL · League stage · Round 3") */
export function matchBrand(options = {}) {
  const comp = compOf(options);
  const label = options.label || "";
  const parts = label.split(" · ").map((s) => s.trim()).filter(Boolean);
  const name = options.cwc ? "Cricket World Cup 2027" : comp ? comp.name
    : options.comp && options.comp.kind === "series" ? "Bilateral series" : options.story ? "Story Mode"
    : options.mode === "quick" ? "Quick Match" : "Practice match";
  const short = options.cwc ? "CWC27" : comp ? comp.short : "";
  /* the label less the competition's own short name */
  const stage = (parts[0] === short || parts[0] === "CWC27" ? parts.slice(1) : parts).join(" · ");
  const final = /\bfinal\b/i.test(label) && !/semi|quarter/i.test(label);
  return { name, short, stage, knockout: !!options.knockout || final || /semi/i.test(label), final };
}

/* ---------- small pieces ---------- */
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lastName = (n) => String(n).split(" ").slice(-1)[0];
const oversOf = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
const hexLight = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return false;
  const v = parseInt(m[1], 16);
  return 0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255) > 150;
};
/* a team's own colour, kept apart from the format's theme: the kit's shirt,
   or its trim when the shirt is white (a Test's whites) */
export function teamColor(t) {
  const k = (t && t.kit) || {};
  const white = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); if (!m) return false; const v = parseInt(m[1], 16); return ((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255) > 640; };
  const nation = t && NATIONS[t.code] || NATIONS[t && t.short];
  if (!white(k.shirt) && k.shirt) return k.shirt;
  if (k.trim && !white(k.trim)) return k.trim;
  return nation ? nation.colour : "#2855a6";
}
const flagOf = (t) => { const n = t && (NATIONS[t.code] || NATIONS[t.short]); return n && n.flag ? `assets/flags/${n.flag}` : ""; };
export function crestHtml(t, cls = "") {
  const c = teamColor(t);
  const flag = flagOf(t);
  return `<span class="sb-crest${cls ? ` ${cls}` : ""}${hexLight(c) ? " is-light" : ""}" style="--team:${c}" aria-hidden="true">${flag
    ? `<img src="${flag}" alt="" draggable="false">` : `<b>${esc(t.short || String(t.name).slice(0, 3))}</b>`}</span>`;
}
const ballClass = (v) => (v === "W" ? "is-out" : v === "4" || v === "6" ? "is-boundary" : v === "0" ? "is-dot" : /wd|nb/.test(v) ? "is-extra" : "");
export const ballsHtml = (list) => list.map((v) => `<i class="${ballClass(v)}">${v === "0" ? "•" : esc(v)}</i>`).join("");
/* the last six balls bowled, across the overs */
const lastSix = (inn) => inn.overs.flat().slice(-6);

/* ---------- the live bar ----------
   cfg: { overs (the limit, or null in a Test), need ("Need 23 off 15"), info
   (the Test's "Day 2 · Session 1"), brand, theme, shortName } */
export function bugHtml(match, inn, teams, cfg = {}) {
  const t = teams[inn.bat], o = teams[inn.bowl];
  const nm = cfg.shortName || ((n) => n);
  const live = !inn.done;
  const s = live ? inn.batters[inn.striker] : null, n = live ? inn.batters[inn.nonStriker] : null;
  const bw = live ? inn.bowler : null;
  const rr = inn.legal ? (inn.runs * 6 / inn.legal).toFixed(2) : "0.00";
  const left = inn.target != null && !match.test ? match.ballsIn(inn) - inn.legal : 0;
  const rrr = inn.target != null && left > 0 ? ((inn.target - inn.runs) * 6 / left).toFixed(2) : null;
  const p = inn.partnership || { runs: 0, balls: 0 };
  const recent = cfg.theme === "league" ? lastSix(inn) : inn.overs[inn.overs.length - 1] || [];
  /* powerplay: the first sixth of a limited-overs innings (6 of 20, 10 of 50) */
  const ppOvers = cfg.overs ? (cfg.overs >= 40 ? 10 : cfg.overs >= 10 ? Math.round(cfg.overs * 0.3) : 0) : 0;
  const pp = ppOvers && live && !inn.super && inn.legal < ppOvers * 6;
  const facts = [
    cfg.info,
    `CRR ${rr}`,
    rrr ? `RRR ${rrr}` : "",
    pp ? `<em class="sb-pp">Powerplay</em>` : "",
    live && p.balls >= 6 ? `P'ship ${p.runs} (${p.balls})` : ""
  ].filter(Boolean);
  return `
    <div class="sb-main">
      <div class="sb-team">${crestHtml(t)}<b>${esc(t.short || t.name)}</b></div>
      <div class="sb-score"><b>${inn.runs}<span>/</span>${inn.wkts}${inn.declared ? "d" : ""}</b><small>${match.oversText(inn)}${cfg.overs ? `<span>/${inn.super ? 1 : cfg.overs}</span>` : ""} ov</small></div>
      ${s ? `<div class="sb-bat">
        <p class="is-strike"><span>${esc(nm(s.name))}</span><b>${s.runs}</b><small>${s.balls}</small></p>
        ${n ? `<p><span>${esc(nm(n.name))}</span><b>${n.runs}</b><small>${n.balls}</small></p>` : ""}
      </div>` : ""}
      ${bw ? `<div class="sb-bowl"><span>${esc(nm(bw.name))}</span><b>${bw.wkts}-${bw.runs}</b><small>${oversOf(bw.balls)}</small></div>` : ""}
      ${recent.length ? `<div class="sb-balls" aria-label="${cfg.theme === "league" ? "Last six balls" : "This over"}">${ballsHtml(recent)}</div>` : ""}
      <div class="sb-vs">${crestHtml(o, "is-small")}<span>v ${esc(o.short || o.name)}</span></div>
    </div>
    <div class="sb-foot">
      ${cfg.brand ? `<span class="sb-brand">${esc(cfg.brand)}</span>` : ""}
      ${cfg.need ? `<b class="sb-need">${esc(cfg.need)}</b>` : ""}
      ${facts.map((f) => `<span>${f}</span>`).join("")}
    </div>`;
}

/* ---------- the figures ---------- */
function battingTop(inns, n = 3) {
  return inns.flatMap((x) => x.batters).filter((b) => b.balls || b.out)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, n);
}
function bowlingTop(inns, n = 3) {
  const all = {};
  for (const x of inns) for (const b of x.bowling || []) {
    const s = all[b.name] || (all[b.name] = { name: b.name, wkts: 0, runs: 0, balls: 0 });
    s.wkts += b.wkts; s.runs += b.runs; s.balls += b.balls;
  }
  return Object.values(all).filter((b) => b.balls).sort((a, b) => b.wkts - a.wkts || a.runs - b.runs || b.balls - a.balls).slice(0, n);
}
/* the match's best: runs, wickets at twenty runs each, a touch for a quick
   fifty and for being on the winning side */
export function playerOfMatch(match, winner) {
  const inns = match.innings.filter((x) => x.legal || x.done);
  const pts = new Map();
  const add = (name, team, k, v) => {
    const p = pts.get(name) || { name, team, runs: 0, balls: 0, wkts: 0, conc: 0, bb: 0, out: true, score: 0 };
    p[k] += v; pts.set(name, p);
  };
  for (const x of inns) {
    for (const b of x.batters) if (b.balls || b.out) { add(b.name, x.bat, "runs", b.runs); add(b.name, x.bat, "balls", b.balls); if (!b.out) pts.get(b.name).out = false; }
    for (const b of x.bowling || []) if (b.balls) { add(b.name, x.bowl, "wkts", b.wkts); add(b.name, x.bowl, "conc", b.runs); add(b.name, x.bowl, "bb", b.balls); }
  }
  let best = null;
  for (const p of pts.values()) {
    const sr = p.balls ? p.runs / p.balls : 0;
    const econ = p.bb ? p.conc * 6 / p.bb : 0;
    p.score = p.runs * (1 + Math.min(0.3, Math.max(0, sr - 1) * 0.3)) + p.wkts * 22 + (p.bb >= 12 ? Math.max(0, 8 - econ) * 2 : 0);
    if (winner != null && p.team === winner) p.score *= 1.15;
    if (!best || p.score > best.score) best = p;
  }
  if (!best || best.score <= 0) return null;
  const bits = [];
  if (best.balls) bits.push(`${best.runs}${best.out ? "" : "*"} (${best.balls})`);
  if (best.bb) bits.push(`${best.wkts}/${best.conc} (${oversOf(best.bb)})`);
  return { name: best.name, team: best.team, line: bits.join(" & ") };
}

/* ---------- the presentation card ----------
   The innings break, stumps and the result all build from this.
   cfg: { stage, note, won (true/false/null), brand, extra (story goals),
          potm, body (in place of the figures: the full card) } */
function inningsBlock(match, teams, list, label) {
  const bat = list[0].bat;
  const t = teams[bat];
  const score = list.map((x) => `${x.runs}${x.wkts < 10 || x.declared ? `/${x.wkts}` : ""}${x.declared ? "d" : ""}`).join(" & ");
  const overs = list.map((x) => match.oversText(x)).join(" & ");
  const batters = battingTop(list).map((b, i) => `<li style="--i:${i}"><span>${esc(b.name)}</span><b>${b.runs}${b.out ? "" : "*"}</b><small>${b.balls}</small></li>`).join("");
  const bowlers = bowlingTop(list).map((b, i) => `<li style="--i:${i + 3}"><span>${esc(b.name)}</span><b>${b.wkts}-${b.runs}</b><small>${oversOf(b.balls)}</small></li>`).join("");
  return `<section class="pr-inn">
      <header class="pr-inn-head">${crestHtml(t)}<h3>${esc(t.name)}${label ? ` <small>${label}</small>` : ""}</h3><p><b>${score}</b><small>${overs} ov</small></p></header>
      <div class="pr-inn-cols">
        <div><h4>Batting</h4><ol class="pr-list">${batters || `<li class="is-none">Yet to bat</li>`}</ol></div>
        <div><h4>Bowling · ${esc(teams[1 - bat].short || teams[1 - bat].name)}</h4><ol class="pr-list">${bowlers || `<li class="is-none">-</li>`}</ol></div>
      </div>
    </section>`;
}
export function presentHtml(match, teams, cfg = {}) {
  const main = match.innings.filter((x) => !x.super && (x.legal || x.done));
  const first = match.innings[0] ? match.innings[0].bat : 0;
  const order = [first, 1 - first];
  /* the header: each side's total(s), the side yet to bat shows the target */
  const totals = order.map((tm) => {
    const list = main.filter((x) => x.bat === tm);
    if (!list.length) return cfg.target != null ? `<b class="is-target"><small>Target</small>${cfg.target}</b>` : `<b class="is-target">-</b>`;
    return `<b>${list.map((x) => `${x.runs}${x.wkts < 10 || x.declared ? `/${x.wkts}` : ""}${x.declared ? "d" : ""}`).join(" & ")}</b>`;
  });
  const head = `
    <header class="pr-head">
      <div class="pr-side">${crestHtml(teams[order[0]], "is-big")}<h2>${esc(teams[order[0]].name)}</h2></div>
      <div class="pr-score">${totals[0]}<i aria-hidden="true">v</i>${totals[1]}</div>
      <div class="pr-side is-r">${crestHtml(teams[order[1]], "is-big")}<h2>${esc(teams[order[1]].name)}</h2></div>
    </header>`;
  /* the innings shown: a limited-overs match one block per side; a Test the
     last two innings (the full card has all four behind a tab) */
  const ord = ["1st", "2nd", "3rd", "4th"];
  const list = match.test
    ? main.slice(-2).map((x) => inningsBlock(match, teams, [x], `${ord[main.indexOf(x)]} innings`))
    : order.map((tm) => main.filter((x) => x.bat === tm)).filter((l) => l.length).map((l) => inningsBlock(match, teams, l, ""));
  const blocks = list.join("");
  const potm = cfg.potm ? `<div class="pr-potm">${crestHtml(teams[cfg.potm.team])}<p><small>Player of the match</small><b>${esc(cfg.potm.name)}</b><span>${esc(cfg.potm.line)}</span></p></div>` : "";
  return `
    ${cfg.brand ? `<p class="pr-brand"><span class="pr-mark" aria-hidden="true"></span><b>${esc(cfg.brand.name)}</b>${cfg.brand.stage ? `<span>${esc(cfg.brand.stage)}</span>` : ""}</p>` : ""}
    ${head}
    <p class="pr-stage${cfg.won === true ? " is-won" : cfg.won === false ? " is-lost" : ""}"><b>${esc(cfg.stage || "")}</b>${cfg.note ? `<span>${esc(cfg.note)}</span>` : ""}</p>
    ${cfg.extra || ""}
    ${cfg.body != null ? cfg.body : `<div class="pr-body">${potm}<div class="pr-blocks${list.length < 2 ? " is-one" : ""}">${blocks}</div></div>`}`;
}

/* the innings tabs over the full card: 1st Innings | 2nd Innings | ... */
export function inningsTabsHtml(match, teams, inns, current) {
  if (inns.length < 2) return "";
  const ord = ["1st", "2nd", "3rd", "4th"];
  let n = 0;
  return `<div class="pr-tabs" role="group" aria-label="Innings">${inns.map((x, i) => {
    const label = x.super ? `Super over${x.super > 1 ? ` ${x.super}` : ""}` : `${ord[n++] || ""} innings`;
    return `<button type="button" data-act="sumView" data-view="card" data-inn="${i}" aria-pressed="${i === current}"><small>${label}</small>${esc(teams[x.bat].short || teams[x.bat].name)} ${x.runs}/${x.wkts}${x.declared ? "d" : ""}</button>`;
  }).join("")}</div>`;
}
