/* ==========================================================================
   Tournaments and series: the menus for game/competitions.js and
   game/series.js. One page (#compPage) with five views:
     hub     every competition by kind, the series, the trophy cabinet
     setup   pick your team (and the WTC opponent), match length, difficulty
     comp    your next match (play in 3D or simulate), tables, fixtures, stats
     series-setup / series   a bilateral series and its score
   Your matches are played through window.startCompMatch (features.js); the
   result comes back to the competition or series by onComplete.
   ========================================================================== */
import { COMPETITIONS, COMPETITION_IDS, KINDS, createCompetition, pickableTeams, readCabinet } from "./game/competitions.js";
import { createSeries, SERIES_FORMATS, SERIES_SHAPES, FORMAT_ORDER } from "./game/series.js";
import { teamInfo, NATION_CODES } from "./game/teams.js";

const page = document.querySelector("#compPage");
const body = page.querySelector("#compBody");
const titleEl = page.querySelector("#compTitle");
const eyebrowEl = page.querySelector("#compEyebrow");
const backBtn = page.querySelector("[data-comp-back]");

const comps = {};
const comp = (id) => (comps[id] = comps[id] || createCompetition(id));
let series = createSeries();

/* match lengths you can pick for your own matches: [value, label] */
const LENGTHS = {
  T20: [["20", "20 overs"], ["10", "10 overs"], ["5", "5 overs"]],
  ODI: [["50", "50 overs"], ["20", "20 overs"], ["10", "10 overs"]],
  Test: [["5x90", "5 days · 90 overs"], ["5x30", "5 days · 30 overs"], ["3x15", "3 days · 15 overs"]]
};
const FORMAT_NAME = { T20: "T20", ODI: "One-day", Test: "Test" };

let view = { name: "hub" };
const pick = {};   /* the choices on a setup view */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function badge(code, cls = "") {
  const t = teamInfo(code);
  if (t.flag) return `<span class="comp-badge ${cls}" aria-hidden="true"><img src="assets/flags/${t.flag}" alt=""></span>`;
  return `<span class="comp-badge comp-crest ${cls}" style="--crest:${t.colour};--crest-ink:${t.trim || "#fff"}" aria-hidden="true">${esc(t.short)}</span>`;
}
const name = (code) => teamInfo(code).name;
const dateText = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");
const hourText = (h) => `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;
function defaultDifficulty() {
  try { const s = JSON.parse(localStorage.getItem("wcc-settings") || "{}"); return ["Easy", "Medium", "Hard"].includes(s.difficulty) ? s.difficulty : "Medium"; } catch (_) { return "Medium"; }
}
function segmented(nameAttr, options, value, legend) {
  return `<fieldset class="choice-group"><legend>${legend}</legend><div class="segmented">${options.map(([v, l]) =>
    `<label><input type="radio" name="${nameAttr}" value="${v}"${String(v) === String(value) ? " checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>`;
}
function teamGrid(codes, chosen, slot, taken) {
  return `<div class="qm-team-grid comp-team-grid" role="group" aria-label="${slot === "opp" ? "Opponent" : "Your team"}">${codes.map((c) => {
    const on = c === chosen, off = c === taken;
    return `<button class="qm-team${on ? " is-picked" : ""}" type="button" data-pick-team="${c}" data-slot="${slot}" aria-pressed="${on}"${off ? " disabled" : ""}>
      <span class="qm-team-flag">${badge(c)}</span><span>${esc(name(c))}</span>${off ? '<span class="qm-team-taken">Picked</span>' : ""}</button>`;
  }).join("")}</div>`;
}
const lengthOpts = (format, v) => {
  if (format === "Test") { const [days, oversPerDay] = String(v).split("x").map(Number); return { days, oversPerDay }; }
  return { overs: Number(v) };
};

/* ------------------------------------------------------------- views */
function render() {
  const v = view.name;
  backBtn.querySelector("[data-comp-back-label]").textContent = v === "hub" ? "Home" : "Tournaments";
  if (v === "hub") renderHub();
  else if (v === "setup") renderSetup();
  else if (v === "comp") renderComp();
  else if (v === "series-setup") renderSeriesSetup();
  else if (v === "series") renderSeries();
}
function go(next) {
  view = next;
  render();
  page.scrollTop = 0;
  const first = body.querySelector("[data-focus-first]") || body.querySelector("button:not([disabled])");
  if (first) first.focus({ preventScroll: true });
}

function compStatus(c) {
  if (!c.started) return "Not started";
  const ch = c.champion();
  if (ch) return ch.codes.includes(c.team) ? (ch.shared ? "Title shared" : "Champions") : "Finished";
  if (c.eliminated()) return `${name(c.team)} · knocked out`;
  return `${name(c.team)} · ${c.played()} of ${c.total()} played`;
}
function renderHub() {
  titleEl.textContent = "Tournaments";
  eyebrowEl.textContent = "Play";
  const groups = Object.entries(KINDS).map(([kind, label]) => {
    const rows = COMPETITION_IDS.filter((id) => COMPETITIONS[id].kind === kind).map((id) => {
      const def = COMPETITIONS[id], c = comp(id);
      const teams = def.teams.length;
      return `<li><button type="button" class="comp-row${c.started ? " is-live" : ""}" data-open-comp="${id}">
        <span class="comp-row-main"><b>${esc(def.name)}</b><span>${FORMAT_NAME[def.format]} · ${def.pickOpponent ? "one Test, you pick both finalists" : `${teams} teams · ${c.total()} matches`}</span></span>
        <span class="comp-row-status">${esc(compStatus(c))}</span></button></li>`;
    }).join("");
    return `<section class="comp-group" aria-labelledby="comp-k-${kind}"><h2 id="comp-k-${kind}" class="settings-section-label">${label}</h2><ul class="comp-list">${rows}</ul></section>`;
  }).join("");
  const sm = series.summary();
  const seriesRow = `<section class="comp-group" aria-labelledby="comp-k-series"><h2 id="comp-k-series" class="settings-section-label">Bilateral series</h2><ul class="comp-list"><li>
    <button type="button" class="comp-row${sm ? " is-live" : ""}" data-open-series>
      <span class="comp-row-main"><b>${sm ? esc(sm.title) : "Play a series"}</b><span>${sm ? `${esc(sm.kind)} · ${esc(sm.detail)}${sm.next ? ` · Next: ${esc(sm.next)}` : ""}` : "Any country · one format, two, or a full tour"}</span></span>
      <span class="comp-row-status">${sm ? esc(sm.status) : "Not started"}</span></button></li></ul></section>`;
  const cab = readCabinet();
  const cabinet = `<section class="comp-group" aria-labelledby="comp-k-cab"><h2 id="comp-k-cab" class="settings-section-label">Trophy cabinet</h2>${cab.length
    ? `<ul class="comp-cabinet">${cab.map((t) => `<li><span class="trophy-figure comp-trophy-small" aria-hidden="true"></span><span><b>${esc(t.title)}</b><span>${esc(t.teamName)}${t.shared ? " · shared" : ""}${t.detail ? ` · ${esc(t.detail)}` : ""}</span></span></li>`).join("")}</ul>`
    : `<p class="comp-empty">Win a tournament or a series and the trophy goes here.</p>`}</section>`;
  body.innerHTML = `<div class="comp-hub">${groups}${seriesRow}${cabinet}</div>`;
}

function renderSetup() {
  const def = COMPETITIONS[view.id];
  titleEl.textContent = def.name;
  eyebrowEl.textContent = "New tournament";
  const teams = pickableTeams(view.id);
  pick.team = pick.team && teams.includes(pick.team) ? pick.team : null;
  const needOpp = !!def.pickOpponent;
  const lengths = LENGTHS[def.format];
  pick.len = lengths.some(([v]) => v === pick.len) ? pick.len : lengths[0][0];
  pick.diff = pick.diff || defaultDifficulty();
  const ready = pick.team && (!needOpp || (pick.opp && pick.opp !== pick.team));
  body.innerHTML = `<div class="comp-setup">
    <p class="comp-lede">${esc(def.blurb)}</p>
    <section class="comp-panel"><h2 class="qm-panel-title">Your team</h2>${teamGrid(teams, pick.team, "team", needOpp ? pick.opp : null)}</section>
    ${needOpp ? `<section class="comp-panel"><h2 class="qm-panel-title">Opponent in the final</h2>${teamGrid(teams, pick.opp, "opp", pick.team)}</section>` : ""}
    <section class="comp-panel comp-panel-row">
      ${segmented("compLen", lengths, pick.len, "Your matches")}
      ${segmented("compDiff", [["Easy", "Easy"], ["Medium", "Medium"], ["Hard", "Hard"]], pick.diff, "Difficulty")}
    </section>
    <p class="settings-hint">Your matches are played at the length you pick. The others are simulated at full length.</p>
    <div class="comp-actions"><button type="button" class="cwc-primary" data-start-comp${ready ? "" : " disabled"}>${ready ? `Start as ${esc(name(pick.team))}` : needOpp ? "Pick both teams" : "Pick your team"}</button></div>
  </div>`;
}

function fixtureLine(c, f, mine) {
  const home = f.homeTeam || null, away = f.awayTeam || null;
  const side = (code, label) => (code ? `${badge(code, "is-small")}<span>${esc(name(code))}</span>` : `<span class="comp-tbd">${esc(label)}</span>`);
  const r = f.result;
  return `<li class="comp-fixture${mine ? " is-mine" : ""}">
    <span class="comp-fixture-when">${dateText(f.date)}<small>${esc(f.label)}</small></span>
    <span class="comp-fixture-teams"><span class="comp-side">${side(home, f.homeLabel)}</span><span class="comp-v">v</span><span class="comp-side">${side(away, f.awayLabel)}</span></span>
    <span class="comp-fixture-result">${r ? esc(r.text || "No result") : esc(f.venueName || "")}</span></li>`;
}
function tableHtml(c, stage, group) {
  const rows = c.table(stage.id, group);
  const done = c.stageDone(stage.id);
  const label = `${stage.name}${group ? ` · Group ${group}` : ""}`;
  return `<div class="comp-table-wrap"><table class="comp-table"><caption>${esc(label)}</caption>
    <thead><tr><th scope="col">Team</th><th scope="col" title="Played">P</th><th scope="col" title="Won">W</th><th scope="col" title="Lost">L</th><th scope="col" title="Tied or drawn">T</th><th scope="col" title="Points">Pts</th>${c.def.format === "Test" ? "" : '<th scope="col" title="Net run rate">NRR</th>'}</tr></thead>
    <tbody>${rows.map((row, i) => `<tr class="${done && i < (stage.advance || 0) ? "is-through" : ""}${row.code === c.team ? " is-mine" : ""}">
      <th scope="row"><span class="comp-pos">${i + 1}</span>${badge(row.code, "is-small")}<span>${esc(name(row.code))}</span></th>
      <td>${row.p}</td><td>${row.w}</td><td>${row.l}</td><td>${row.t}</td><td><b>${row.pts}</b></td>${c.def.format === "Test" ? "" : `<td>${row.nrr > 0 ? "+" : ""}${row.nrr.toFixed(3)}</td>`}</tr>`).join("")}</tbody></table></div>`;
}
function renderComp() {
  const c = comp(view.id), def = c.def;
  titleEl.textContent = def.name;
  eyebrowEl.textContent = `${name(c.team)} · ${c.played()} of ${c.total()} played`;
  const champ = c.champion();
  const mineNext = c.nextUserFixture();
  const nextAny = c.nextUnplayed();
  let lead = "";
  if (champ) {
    const won = champ.codes.includes(c.team);
    /* the news hub: once per finished tournament */
    window.dispatchEvent(new CustomEvent("wcc:news", { detail: { key: `comp:${view.id}:${champ.text}:${c.total()}`, kind: won ? "title" : "comp",
      title: won ? `${name(c.team)} are ${def.name} champions` : `${def.name} over: ${champ.text}`, body: def.name } }));
    lead = `<section class="comp-banner${won ? " is-won" : ""}"><span class="trophy-figure comp-trophy" aria-hidden="true"></span>
      <div><p class="eyebrow">${won ? "Champions" : "Tournament over"}</p><h2>${esc(champ.text)}</h2>
      <p>${won ? "The trophy is in your cabinet." : `${esc(name(c.team))} finished the tournament.`}</p>
      <div class="comp-actions"><button type="button" class="cwc-primary" data-restart-comp>Play it again</button></div></div></section>`;
  } else if (mineNext) {
    const opp = mineNext.homeTeam === c.team ? mineNext.awayTeam : mineNext.homeTeam;
    const before = c.fixtures().filter((f) => !f.result && f.no < mineNext.no).length;
    lead = `<section class="comp-next" aria-labelledby="compNextTitle"><p class="eyebrow">Your next match · ${esc(mineNext.label)}</p>
      <h2 id="compNextTitle" class="comp-matchup">${badge(c.team)}<span>${esc(name(c.team))}</span><span class="comp-v">v</span><span>${esc(name(opp))}</span>${badge(opp)}</h2>
      <p class="comp-next-meta">${dateText(mineNext.date)} · ${esc(mineNext.venueName || "")} · ${hourText(mineNext.start)}${before ? ` · ${before} other match${before > 1 ? "es" : ""} to sim first` : ""}</p>
      <div class="comp-actions"><button type="button" class="cwc-primary" data-play-comp data-focus-first>Play match</button><button type="button" class="cwc-secondary" data-sim-comp>Simulate it</button></div></section>`;
  } else if (nextAny) {
    lead = `<section class="comp-next"><p class="eyebrow">${c.eliminated() ? "Knocked out" : "Waiting"}</p><h2>${c.eliminated() ? `${esc(name(c.team))} are out of the ${esc(def.name)}` : "The other matches come first"}</h2>
      <div class="comp-actions"><button type="button" class="cwc-primary" data-sim-rest data-focus-first>${c.eliminated() ? "Simulate the rest" : "Simulate to my next match"}</button></div></section>`;
  }
  const groupStages = def.stages.filter((s) => s.type === "groups");
  const tabs = [...(groupStages.length ? [["table", "Table"]] : []), ["fixtures", "Fixtures"], ["stats", "Stats"]];
  const tab = tabs.some(([t]) => t === view.tab) ? view.tab : tabs[0][0];
  let panel = "";
  if (tab === "table") panel = groupStages.map((s) => Object.keys(s.groups).map((g) => tableHtml(c, s, g)).join("")).join("") + `<p class="settings-hint">The top ${groupStages[0].advance} go through, marked once the stage ends. Win 2 points, tie or no result 1.${def.format === "Test" ? "" : " Level on points: wins, then net run rate."}</p>`;
  if (tab === "fixtures") {
    const byStage = {};
    for (const f of c.fixtures()) (byStage[f.stageName] = byStage[f.stageName] || []).push(f);
    panel = Object.entries(byStage).map(([stage, list]) => `<h3 class="comp-sub">${esc(stage)}</h3><ul class="comp-fixtures">${list.map((f) => fixtureLine(c, f, f.homeTeam === c.team || f.awayTeam === c.team)).join("")}</ul>`).join("");
  }
  if (tab === "stats") {
    const st = c.stats();
    const list = (rows, fmt) => (rows.length ? `<ol class="comp-stats">${rows.slice(0, 8).map(fmt).join("")}</ol>` : `<p class="comp-empty">No matches played yet.</p>`);
    panel = `<div class="comp-stats-grid"><section><h3 class="comp-sub">Most runs</h3>${list(st.runs, (r) => `<li><span>${badge(r.team, "is-small")}${esc(r.name)}</span><b>${r.runs}</b><small>HS ${r.high}</small></li>`)}</section>
      <section><h3 class="comp-sub">Most wickets</h3>${list(st.wickets, (r) => `<li><span>${badge(r.team, "is-small")}${esc(r.name)}</span><b>${r.wkts}</b><small>${r.runs} runs</small></li>`)}</section></div>`;
  }
  body.innerHTML = `<div class="comp-view">${lead}
    <div class="comp-tabs" role="tablist" aria-label="${esc(def.name)}">${tabs.map(([t, l]) => `<button type="button" role="tab" aria-selected="${t === tab}" data-comp-tab="${t}">${l}</button>`).join("")}</div>
    <div class="comp-tab-panel" role="tabpanel">${panel}</div>
    <div class="comp-footer"><button type="button" class="btn-link" data-abandon-comp>Abandon this tournament</button></div></div>`;
}

const FORMAT_PLURAL = { Test: "Tests", ODI: "ODIs", T20: "T20Is" };
/* the formats the setup has picked, in tour order */
function seriesFormats() {
  if (pick.shape === "tour") return FORMAT_ORDER.slice();
  if (pick.shape === "two") return FORMAT_ORDER.filter((f) => pick.two.includes(f));
  return [pick.format];
}
function renderSeriesSetup() {
  titleEl.textContent = "New series";
  eyebrowEl.textContent = "Bilateral series";
  pick.shape = SERIES_SHAPES[pick.shape] ? pick.shape : "single";
  pick.format = pick.format || "Test";
  pick.two = Array.isArray(pick.two) ? pick.two.filter((f) => SERIES_FORMATS[f]).slice(-2) : ["ODI", "T20"];
  pick.slen = pick.slen && typeof pick.slen === "object" ? pick.slen : {};
  pick.len = pick.len && typeof pick.len === "object" ? pick.len : {};
  for (const f of FORMAT_ORDER) {
    const F = SERIES_FORMATS[f];
    if (!F.lengths.includes(Number(pick.slen[f]))) pick.slen[f] = f === "Test" || pick.shape === "single" ? F.fallback : 3;
    if (!LENGTHS[f].some(([v]) => v === pick.len[f])) pick.len[f] = LENGTHS[f][0][0];
  }
  pick.diff = pick.diff || defaultDifficulty();
  const formats = seriesFormats();
  const teamsReady = pick.team && pick.opp && pick.team !== pick.opp;
  const formatsReady = pick.shape !== "two" || formats.length === 2;
  const ready = teamsReady && formatsReady;
  let which;
  if (pick.shape === "single") which = segmented("seriesFormat", [["Test", "Test"], ["ODI", "ODI"], ["T20", "T20I"]], pick.format, "Format");
  else if (pick.shape === "two") which = `<fieldset class="choice-group"><legend>Formats <span class="comp-legend-note">pick two</span></legend><div class="segmented">${FORMAT_ORDER.map((f) =>
    `<label><input type="checkbox" name="seriesTwo" value="${f}"${pick.two.includes(f) ? " checked" : ""}><span>${SERIES_FORMATS[f].label}</span></label>`).join("")}</div></fieldset>`;
  else which = `<div class="choice-group"><p class="comp-legend">Formats</p><p class="comp-tour-note">Tests first, then the ODIs, then the T20Is</p></div>`;
  const legRows = formats.map((f) => `<section class="comp-panel comp-panel-row comp-leg-row" aria-label="${FORMAT_PLURAL[f]}">
      ${segmented(`seriesLen-${f}`, SERIES_FORMATS[f].lengths.map((n) => [n, `${n} ${n > 1 ? FORMAT_PLURAL[f] : SERIES_FORMATS[f].label}`]), pick.slen[f], formats.length > 1 ? `${FORMAT_PLURAL[f]}: matches` : "Series length")}
      ${segmented(`compLen-${f}`, LENGTHS[f], pick.len[f], formats.length > 1 ? `Each ${SERIES_FORMATS[f].label}` : "Each match")}
    </section>`).join("");
  const label = !teamsReady ? "Pick both teams" : !formatsReady ? "Pick two formats" : `Start the ${pick.shape === "tour" ? "tour" : "series"} v ${esc(name(pick.opp))}`;
  body.innerHTML = `<div class="comp-setup">
    <section class="comp-panel"><h2 class="qm-panel-title">Your country</h2>${teamGrid(NATION_CODES, pick.team, "team", pick.opp)}</section>
    <section class="comp-panel"><h2 class="qm-panel-title">Touring side</h2>${teamGrid(NATION_CODES, pick.opp, "opp", pick.team)}</section>
    <section class="comp-panel comp-panel-row">
      ${segmented("seriesShape", Object.entries(SERIES_SHAPES).map(([k, v]) => [k, v.label]), pick.shape, "Series")}
      ${which}
    </section>
    ${legRows}
    <section class="comp-panel comp-panel-row">
      ${segmented("compDiff", [["Easy", "Easy"], ["Medium", "Medium"], ["Hard", "Hard"]], pick.diff, "Difficulty")}
    </section>
    <div class="comp-actions"><button type="button" class="cwc-primary" data-start-series${ready ? "" : " disabled"}>${label}</button></div>
  </div>`;
}
function scoreBoard(s, a, b, text, aria) {
  const draws = s.draws ? `<small>${s.draws} drawn${s.ties ? `, ${s.ties} tied` : ""}</small>` : s.ties ? `<small>${s.ties} tied</small>` : "";
  return `<section class="comp-scoreboard" aria-label="${aria}">
    <span class="comp-score-team">${badge(a)}<b>${esc(name(a))}</b></span>
    <span class="comp-score"><b>${s[a]}</b><span aria-hidden="true">–</span><b>${s[b]}</b></span>
    <span class="comp-score-team">${badge(b)}<b>${esc(name(b))}</b></span>
    <p class="comp-score-text">${esc(text)} ${draws}</p></section>`;
}
function renderSeries() {
  const s = series.state;
  if (!s) { go({ name: "series-setup" }); return; }
  const o = series.outcome(), sm = series.summary();
  titleEl.textContent = sm.title;
  eyebrowEl.textContent = `${sm.kind} · ${sm.detail}`;
  const next = series.next();
  const word = s.legs.length > 2 ? "Tour" : "Series";
  const board = scoreBoard(o.score, s.team, s.opponent, o.text, o.multi ? "Formats won" : "Series score");
  /* each format's own score, under the overall one */
  const legs = o.multi ? `<ul class="comp-legs" aria-label="Each format">${o.legs.map((l) => `<li class="${l.outcome.over ? (l.outcome.winner === s.team ? "is-won" : l.outcome.winner ? "is-lost" : "") : ""}">
      <span class="comp-leg-name">${esc(FORMAT_PLURAL[l.format])}</span><span class="comp-leg-score">${l.outcome.score[s.team]}–${l.outcome.score[s.opponent]}</span><span class="comp-leg-text">${esc(l.outcome.text)}</span></li>`).join("")}</ul>` : "";
  let lead = "";
  if (o.over) {
    const won = o.winner === s.team;
    const legsWon = o.multi ? o.legs.filter((l) => l.outcome.winner === s.team).length : 0;
    window.dispatchEvent(new CustomEvent("wcc:news", { detail: { key: `series:${s.seed}:${o.text}`, kind: won ? "title" : "series",
      title: `${word} ${won ? "won" : o.winner ? "lost" : "drawn"}: ${o.text}`, body: sm.title } }));
    lead = `<section class="comp-banner${won ? " is-won" : ""}"><span class="trophy-figure comp-trophy" aria-hidden="true"></span>
      <div><p class="eyebrow">${won ? `${word} won` : o.winner ? `${word} lost` : o.multi ? `${word} shared` : "Series drawn"}</p><h2>${esc(o.text)}</h2>
      <p>${won ? "The trophy is in your cabinet." : legsWon ? `Your ${legsWon > 1 ? "series wins are" : "series win is"} in the cabinet.` : "Pick a new opponent and go again."}</p>
      <div class="comp-actions"><button type="button" class="cwc-primary" data-new-series>New series</button></div></div></section>`;
  } else if (next) {
    lead = `<section class="comp-next" aria-labelledby="seriesNextTitle"><p class="eyebrow">${esc(next.label)}</p>
      <h2 id="seriesNextTitle" class="comp-matchup">${badge(s.team)}<span>${esc(name(s.team))}</span><span class="comp-v">v</span><span>${esc(name(s.opponent))}</span>${badge(s.opponent)}</h2>
      <p class="comp-next-meta">${dateText(next.date)} · ${esc(next.venueName)} · ${hourText(next.start)}</p>
      <div class="comp-actions"><button type="button" class="cwc-primary" data-play-series data-focus-first>Play match</button><button type="button" class="cwc-secondary" data-sim-series>Simulate it</button></div></section>`;
  }
  const all = series.fixtures();
  const lists = s.legs.map((leg, li) => `<h3 class="comp-sub">${o.multi ? esc(FORMAT_PLURAL[leg.format]) : "Matches"}</h3><ul class="comp-fixtures">${all.filter((f) => f.leg === li).map((f) => fixtureLine(null, { ...f, homeLabel: "", awayLabel: "" }, true)).join("")}</ul>`).join("");
  body.innerHTML = `<div class="comp-view">${board}${legs}${lead}
    ${lists}
    ${o.over ? "" : `<div class="comp-footer"><button type="button" class="btn-link" data-abandon-series>Abandon this series</button></div>`}</div>`;
}
/* ------------------------------------------------------------ matches */
function backTo(next) {
  return () => {
    open(null);
    go(next);
  };
}
function playComp(id) {
  const c = comp(id);
  c.simulateToUser();
  const f = c.nextUserFixture();
  if (!f) { render(); return; }
  launchComp(c, f);
}
function launchComp(c, f, resume) {
  const opp = f.homeTeam === c.team ? f.awayTeam : f.homeTeam;
  const o = c.matchOpts(f, true);
  window.startCompMatch({
    teamCode: c.team, oppCode: opp, ...o, startHour: o.format === "Test" ? 10.5 : f.start,
    label: `${c.def.short} · ${f.label}`, difficulty: c.state.difficulty, venue: f.venue,
    comp: { kind: "comp", id: c.id, no: f.no }, backLabel: c.def.short, resume,
    onComplete(match) { c.record(f.no, match); },
    onExit: backTo({ name: "comp", id: c.id })
  });
}
function playSeries(resume) {
  const f = series.next();
  if (!f) { render(); return; }
  const s = series.state;
  const o = series.matchOpts(true, f);
  window.startCompMatch({
    teamCode: s.team, oppCode: s.opponent, ...o, startHour: f.start,
    label: `${f.label} v ${name(s.opponent)}`, difficulty: s.difficulty, venue: f.venue,
    comp: { kind: "series", no: f.no, seed: s.seed }, backLabel: "the series", resume,
    onComplete(match) { series.record(f.no, match); refreshPlayTile(); },
    onExit: backTo({ name: "series" })
  });
}
/* a 3D match left part-way (Continue on Home) */
async function resume(saved) {
  const k = saved.options.comp;
  if (k.kind === "series") {
    series = createSeries();
    const f = series.next();
    if (!f || f.no !== k.no || series.state.seed !== k.seed) return false;
    playSeries(saved);
    return true;
  }
  if (!COMPETITIONS[k.id]) return false;
  const c = comp(k.id);
  if (!c.started) return false;
  c.simulateToUser();
  const f = c.nextUserFixture();
  if (!f || f.no !== k.no) return false;
  launchComp(c, f, saved);
  return true;
}

/* ------------------------------------------------------------- events */
body.addEventListener("change", (e) => {
  const t = e.target;
  if (t.name === "compLen") pick.len = t.value;
  if (t.name.startsWith("compLen-")) pick.len[t.name.slice(8)] = t.value;
  if (t.name.startsWith("seriesLen-")) pick.slen[t.name.slice(10)] = Number(t.value);
  if (t.name === "seriesShape") { pick.shape = t.value; render(); body.querySelector(`input[name=seriesShape][value="${t.value}"]`).focus(); }
  if (t.name === "seriesTwo") {
    /* keep two: a third tick drops the oldest */
    pick.two = pick.two.filter((f) => f !== t.value);
    if (t.checked) pick.two.push(t.value);
    if (pick.two.length > 2) pick.two.shift();
    render(); body.querySelector(`input[name=seriesTwo][value="${t.value}"]`).focus();
  }
  if (t.name === "compDiff") pick.diff = t.value;
  if (t.name === "seriesFormat") { pick.format = t.value; render(); body.querySelector(`input[name=seriesFormat][value="${t.value}"]`).focus(); }
});
body.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.openComp) { const c = comp(d.openComp); Object.keys(pick).forEach((k) => delete pick[k]); go(c.started ? { name: "comp", id: d.openComp } : { name: "setup", id: d.openComp }); return; }
  if ("openSeries" in d) { Object.keys(pick).forEach((k) => delete pick[k]); go({ name: series.active ? "series" : "series-setup" }); return; }
  if (d.pickTeam) {
    pick[d.slot === "opp" ? "opp" : "team"] = d.pickTeam;
    render();
    const again = body.querySelector(`[data-pick-team="${d.pickTeam}"][data-slot="${d.slot}"]`);
    if (again) again.focus({ preventScroll: true });
    return;
  }
  if ("startComp" in d) {
    const c = comp(view.id);
    const def = c.def;
    c.start(pick.team, { opponent: def.pickOpponent ? pick.opp : null, difficulty: pick.diff, ...lengthOpts(def.format, pick.len) });
    go({ name: "comp", id: view.id });
    return;
  }
  if (d.compTab) { view.tab = d.compTab; render(); body.querySelector(`[data-comp-tab="${d.compTab}"]`).focus(); return; }
  if ("playComp" in d) { playComp(view.id); return; }
  if ("simComp" in d) { const c = comp(view.id); c.simulateToUser(); const f = c.nextUserFixture(); if (f) c.simulateFixture(f.no); go(view); return; }
  if ("simRest" in d) { const c = comp(view.id); c.simulateToUser({ includeUser: c.eliminated() }); go(view); return; }
  if ("restartComp" in d) { comp(view.id).abandon(); go({ name: "setup", id: view.id }); return; }
  if ("abandonComp" in d) {
    if (!window.confirm(`Abandon the ${COMPETITIONS[view.id].name}? Its results are lost.`)) return;
    comp(view.id).abandon();
    go({ name: "hub" });
    return;
  }
  if ("startSeries" in d) {
    const legs = seriesFormats().map((f) => ({ format: f, length: pick.slen[f], ...lengthOpts(f, pick.len[f]) }));
    series.start({ team: pick.team, opponent: pick.opp, legs, difficulty: pick.diff });
    refreshPlayTile();
    go({ name: "series" });
    return;
  }
  if ("playSeries" in d) { playSeries(); return; }
  if ("simSeries" in d) { series.simulateNext(); refreshPlayTile(); go(view); return; }
  if ("newSeries" in d) {
    const keep = series.state; series.abandon(); refreshPlayTile();
    pick.team = keep.team; pick.opp = keep.opponent;
    pick.shape = keep.legs.length > 2 ? "tour" : keep.legs.length > 1 ? "two" : "single";
    pick.format = keep.legs[0].format; pick.two = keep.legs.map((l) => l.format);
    go({ name: "series-setup" }); return;
  }
  if ("abandonSeries" in d) {
    if (!window.confirm("Abandon this series? Its results are lost.")) return;
    series.abandon();
    refreshPlayTile();
    go({ name: "hub" });
  }
});
backBtn.addEventListener("click", () => {
  if (view.name === "hub") {
    showPage(homeMenu, "Home | World Cricket Champs");
    return;
  }
  go({ name: "hub" });
});

function open(which = "hub") {
  refreshPlayTile();
  showPage(page, "Tournaments | World Cricket Champs");
  if (which) go(which === "series" ? { name: series.active ? "series" : "series-setup" } : { name: "hub" });
}
/* The Play tab's Series tile shows the same series as Tournaments: both read
   this one series (localStorage "wcc.series.v1"), so a series started from
   either is the one in progress in both, with the same next fixture. */
const seriesSummary = () => series.summary();
function refreshPlayTile() {
  const tile = document.querySelector('[data-pro-go="series"]');
  if (!tile) return;
  const sm = series.summary();
  const note = tile.querySelector(".pro-tile-note");
  if (note) note.textContent = sm ? (sm.over ? `${sm.title} · ${sm.status}` : `${sm.title} · Next: ${sm.next}`) : "One format, two, or a full tour";
  tile.classList.toggle("is-live", !!sm && !sm.over);
}
window.CompUI = { open, resume, seriesSummary, refreshPlayTile };
refreshPlayTile();
if (typeof window.refreshHomeResume === "function") window.refreshHomeResume();
