/* ==========================================================================
   The news hub: everything you do, as headlines on Home.

   Results, and your players' fifties, hundreds, five-fors and ten-fors from
   each match; series and tournaments won or lost; other screens can post with
   window.dispatchEvent(new CustomEvent("wcc:news", { detail: { title, body,
   kind, key } })) (key: posted once only). Shown on the Home news tile, the
   ticker, and the bell's list.

   The player's own matches on the Home news card.

   Every 3D match ends with "wcc:practice-match-complete" (game/practice-match.js),
   whatever started it: Quick Match, CWC27, a tournament, a series, Story Mode
   or the nets. Each becomes a headline (game/headlines.js), kept newest first
   in localStorage "wcc.recent.v1". The first time (no log yet), matches you
   already played in a series, a tournament or CWC27 are read from their saves.

   window.MatchNews.headlines(n) -> [{ title, body, at }]; pro.js shows the
   newest few on the news card before the regular news.
   ========================================================================== */
import { matchHeadline, standoutFromCompact, featHeadline } from "./game/headlines.js";
import { teamInfo } from "./game/teams.js";
import { createSeries } from "./game/series.js";
import { COMPETITIONS, COMPETITION_IDS, createCompetition } from "./game/competitions.js";

const KEY = "wcc.recent.v1";
const MAX = 40;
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

/* the news after the hub changes: the tile, the ticker and the bell */
function announce() {
  if (typeof window.refreshProNews === "function") window.refreshProNews();
  renderTicker();
  window.dispatchEvent(new Event("wcc:news-updated"));
}
function post(entries) {
  const l = list();
  const fresh = entries.filter((e) => !e.key || !l.some((x) => x.key === e.key));
  if (!fresh.length) return;
  write([...fresh, ...l]);
  announce();
}

window.addEventListener("wcc:practice-match-complete", (e) => {
  const d = e.detail || {};
  if (!Array.isArray(d.teams)) return;
  const names = d.teams.map((n, i) => (d.codes && n === d.codes[i] ? nameOf(n) : n));
  const at = Date.now();
  const result = d.winner == null ? "draw" : d.won ? "won" : "lost";
  const entry = { title: matchHeadline({ teams: names, winner: d.winner, by: d.by, margin: d.margin, label: d.label, kind: d.kind, star: d.star }),
    body: d.label || "", at, kind: result };
  /* each feat as its own story, the biggest first, under the result */
  const rank = { double: 0, tenfor: 1, hundred: 2, fivefor: 3, fifty: 4 };
  const feats = (Array.isArray(d.feats) ? d.feats : []).slice().sort((a, b) => rank[a.type] - rank[b.type])
    .map((f, i) => ({ title: featHeadline(f, d.label, d.kind), body: d.label || "", at: at - 1 - i, kind: f.type }));
  post([entry, ...feats]);
});
/* news from other screens (a series or a title won, ...) */
window.addEventListener("wcc:news", (e) => {
  const d = e.detail || {};
  if (!d.title) return;
  post([{ title: String(d.title), body: String(d.body || ""), at: Date.now(), kind: d.kind || "news", key: d.key || null }]);
});
/* a session in the nets */
window.addEventListener("wcc:nets-complete", (e) => {
  const d = e.detail || {};
  if (!d.balls) return;
  const bowling = d.wickets != null;
  const title = bowling ? `Nets: ${d.wickets} wicket${d.wickets === 1 ? "" : "s"} for ${d.runs} in ${d.balls} balls` : `Nets: ${d.runs} off ${d.balls} balls`;
  post([{ title, body: `Practice nets · ${d.level || ""}`.replace(/ · $/, ""), at: Date.now(), kind: "nets" }]);
});

/* the Home ticker (classic style): your latest stories first */
const tickerBase = [...document.querySelectorAll(".news-track")].map((ul) => ul.innerHTML);
function renderTicker() {
  const mine = list().slice(0, 4).map((x) => x.title);
  document.querySelectorAll(".news-track").forEach((ul, i) => {
    const li = mine.map((t) => { const el = document.createElement("li"); el.className = "news-mine"; el.textContent = t; return el.outerHTML; }).join("");
    ul.innerHTML = li + (tickerBase[i] || "");
  });
}

function when(at) {
  if (!at) return "";
  const days = Math.floor((Date.now() - at) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`;
}
window.MatchNews = {
  headlines(n = 3) {
    return list().slice(0, n).map((x) => ({ title: x.title, body: [x.body.split(" · ")[0], when(x.at)].filter(Boolean).join(" · "), at: x.at, kind: x.kind || "match" }));
  }
};
renderTicker();
if (typeof window.refreshProNews === "function") window.refreshProNews();
