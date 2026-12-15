/* ==========================================================================
   The player's own matches on the Home news card.

   Every 3D match ends with "wcc:practice-match-complete" (game/practice-match.js),
   whatever started it: Quick Match, CWC27, a tournament, a series, Story Mode
   or the nets. Each becomes a headline (game/headlines.js), kept newest first
   in localStorage "wcc.recent.v1". The first time (no log yet), matches you
   already played in a series, a tournament or CWC27 are read from their saves.

   window.MatchNews.headlines(n) -> [{ title, body, at }]; pro.js shows the
   newest few on the news card before the regular news.
   ========================================================================== */
import { matchHeadline, standoutFromCompact } from "./game/headlines.js";
import { teamInfo } from "./game/teams.js";
import { createSeries } from "./game/series.js";
import { COMPETITIONS, COMPETITION_IDS, createCompetition } from "./game/competitions.js";

const KEY = "wcc.recent.v1";
const MAX = 12;
const readOnly = (key) => ({ get() { try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; } }, set() {} });
const nameOf = (code) => teamInfo(code).name;

function read() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) ? v : null; } catch (_) { return null; }
}
function write(list) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch (_) { /* private mode */ } }

/* a saved compact result as a headline entry */
function fromCompact(r, label, kind) {
  if (!r || !r.played || !Array.isArray(r.innings)) return null;
  const codes = [...new Set(r.innings.map((i) => i.team))];
  if (codes.length < 2) return null;
  const w = r.winner == null ? null : codes.indexOf(r.winner);
  return { title: matchHeadline({ teams: codes.map(nameOf), winner: w < 0 ? null : w, by: r.by, margin: r.margin, label, kind, star: standoutFromCompact(r) }), body: label, at: 0 };
}
/* the matches you already played, from the saves (once, when there is no log) */
function backfill() {
  const out = [];
  try {
    const s = createSeries({ store: readOnly("wcc.series.v1") });
    for (const f of s.fixtures().reverse()) { const e = fromCompact(f.result, f.label, "series"); if (e) out.push(e); }
  } catch (_) { /* no series */ }
  for (const id of COMPETITION_IDS) {
    if (!localStorage.getItem(`wcc.comp.${id}.v1`)) continue;
    try {
      const c = createCompetition(id, { store: readOnly(`wcc.comp.${id}.v1`) });
      for (const f of c.fixtures().reverse()) { const e = fromCompact(f.result, `${COMPETITIONS[id].short} · ${f.label || ""}`, "comp"); if (e) out.push(e); }
    } catch (_) { /* not started */ }
  }
  try {
    const season = JSON.parse(localStorage.getItem("wcc.cwc27.season.v1") || "null");
    const results = season && season.results ? Object.entries(season.results).sort((a, b) => b[0] - a[0]) : [];
    for (const [, r] of results) { const e = fromCompact(r, "CWC27", "cwc"); if (e) out.push(e); }
  } catch (_) { /* no season */ }
  return out.slice(0, MAX);
}
function list() {
  let l = read();
  if (!l) { l = backfill(); write(l); }
  return l;
}

window.addEventListener("wcc:practice-match-complete", (e) => {
  const d = e.detail || {};
  if (!Array.isArray(d.teams)) return;
  const names = d.teams.map((n, i) => (d.codes && n === d.codes[i] ? nameOf(n) : n));
  const entry = { title: matchHeadline({ teams: names, winner: d.winner, by: d.by, margin: d.margin, label: d.label, kind: d.kind, star: d.star }),
    body: d.label || "", at: Date.now() };
  write([entry, ...list()]);
  if (typeof window.refreshProNews === "function") window.refreshProNews();
});

function when(at) {
  if (!at) return "";
  const days = Math.floor((Date.now() - at) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}
window.MatchNews = {
  headlines(n = 3) {
    return list().slice(0, n).map((x) => ({ title: x.title, body: [x.body.split(" · ")[0], when(x.at)].filter(Boolean).join(" · "), at: x.at }));
  }
};
if (typeof window.refreshProNews === "function") window.refreshProNews();
