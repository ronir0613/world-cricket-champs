/* ==========================================================================
   Career Mode: an Indian cricket career from 1 June 2026, starting at 15,
   for as long as the player keeps playing. This file is the UI only (screen
   map: docs/career-mode-screen-map.md). Data and rules live in game/career/:
   models.js (shapes and dates), store.js (save, clock, event engine),
   schedule.js (one event store, eight calendars), life.js (time, condition,
   role training, workload, injury), feed.js (World Feed and World Social),
   insignia.js (the player's abstract crest), music.js (the Music app),
   repository.js (sample content) and states.js (regions and associations).

   The player's rendered portrait (the game's rig in practice kit) shows in
   the top bar, the day's focus and My Player; the insignia marks him on
   documents and World Social.

   Pages: #cmSetupPage and #cmAppPage. Uses showPage, showToast and
   careerModesPage from index.html's script.
   ========================================================================== */
import { CAREER_START, FIXED_DOB, BOWLING_TYPES, BATTING_POSITIONS, CHAPTER_TYPES, ageOn, eligibleGroups, addDays, startOfWeek, weekday, monthKey, toDate, ambitionFor, daysBetween, createPlayerProfile } from "./game/career/models.js";
import { REGIONS, regionById, pathwayFor } from "./game/career/states.js";
import { INDIA_MAP } from "./game/career/india-map-data.js";
import { MESSAGE_CATEGORIES, SCOUTING_LEVELS, PERFORMANCE_TEMPLATE, CENTRAL_CONTRACT_GRADES } from "./game/career/repository.js";
import { CALENDARS, STATUS, KINDS, FORMATS, kindOf, eventsFor, onDay, undated, involvement, activeCalendar, defaultCalendar } from "./game/career/schedule.js";
import { trainingFor, LIFE, signals, dayBudget, blockedBy, warnings, skillGroups, secondaryLabel, rating, STAGE_LABEL, activityById } from "./game/career/life.js";
import { buildFeed, relativeTime, FEED_FILTERS, POST_TYPES, trending, CLOCK } from "./game/career/feed.js";
import { insigniaSvg, monogram } from "./game/career/insignia.js";
import { createMusicPlayer, PLAYLISTS } from "./game/career/music.js";
import { createStore } from "./game/career/store.js";

const store = createStore();
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const fmtDate = (iso, opts = {}) => {
  const d = toDate(iso);
  const day = `${d.getUTCDate()} ${opts.short ? MONTHS[d.getUTCMonth()].slice(0, 3) : MONTHS[d.getUTCMonth()]}`;
  return `${opts.weekday ? `${DAYS[d.getUTCDay()]} ` : ""}${day}${opts.noYear ? "" : ` ${d.getUTCFullYear()}`}`;
};
const fmtHour = (h) => (h == null ? "" : `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`);
const compact = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n));
const setupPage = $("#cmSetupPage"), appPage = $("#cmAppPage");

/* ---------- icons (inline, stroke style to match the rest of the game) ---------- */
const ICON = {
  calendar: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  chevL: '<path d="m15 6-6 6 6 6"/>', chevR: '<path d="m9 6 6 6-6 6"/>',
  like: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  reply: '<path d="M4 5h16v11H9l-5 4z"/>',
  repost: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
  verified: '<path d="m8 12 3 3 5-6"/><circle cx="12" cy="12" r="9"/>',
  play: '<path d="M8 5v14l11-7z" fill="currentColor"/>', pause: '<path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/>',
  next: '<path d="M6 5v14l9-7zM17 5v14"/>', prev: '<path d="M18 5v14l-9-7zM7 5v14"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  back: '<path d="m15 6-6 6 6 6"/>', warn: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>'
};
const icon = (name, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
const crest = (variant = "compact", opts = {}) => insigniaSvg(store.save.profile, variant, opts);

/* ==========================================================================
   1. Setup: map and form on the left, the insignia preview on the right.
   Every career starts at 15 (born 1 June 2011): there is no age picker.
   ========================================================================== */
const setup = { region: null, role: null, hand: "Right-handed", keeps: false, bowling: null, query: "", association: null };

function renderSetup() {
  const bowlingGroups = { Pace: BOWLING_TYPES.filter((t) => /fast|medium/.test(t)), Spin: BOWLING_TYPES.filter((t) => /spin/.test(t)) };
  const groups = eligibleGroups(FIXED_DOB, CAREER_START);
  setupPage.innerHTML = `
    <div class="cm-setup-form-col">
      <header class="cm-setup-head">
        <button class="btn-back cm-back" type="button" data-cm-exit><span class="btn-back-icon" aria-hidden="true"></span>Career</button>
        <p class="cm-eyebrow">Career Mode · New career</p>
        <h1 id="cmSetupTitle" class="cm-title">Start your career</h1>
        <p class="cm-lede">You're 15, born 1 June 2011. The season starts on your birthday, 1 June 2026.</p>
      </header>
      <section class="cm-map-col" aria-label="Map of India. Pick with the mouse or use the state list.">
        <div class="cm-map-head">
          <p class="cm-eyebrow">Home region</p>
          <p id="cmMapSelected" class="cm-map-selected">Choose a state on the map or from the list</p>
        </div>
        <div class="cm-map-stage">${indiaSvg()}</div>
        <p id="cmMapHover" class="cm-map-hover" aria-hidden="true"></p>
      </section>
      <form id="cmSetupForm" class="cm-form" novalidate>
        <div id="cmSetupErrors" class="cm-error-summary" role="alert" tabindex="-1" hidden></div>
        <div class="cm-field">
          <label for="cmName">Player name</label>
          <input id="cmName" name="name" type="text" maxlength="28" autocomplete="off" placeholder="First and last name" required>
        </div>
        <div class="cm-field cm-fixed-age">
          <span class="cm-label">Age</span>
          <p><b>15</b> · born 1 June 2011 · ${groups.includes("U16") ? "U16 age group in 2026–27" : ""}</p>
          <p class="cm-hint">Every career starts at 15. U16 players still go through age verification. You start at local level and earn district and state chances.</p>
        </div>
        <div class="cm-field">
          <label for="cmStateSearch">Home state or union territory</label>
          <div class="cm-combo">
            <input id="cmStateSearch" type="text" role="combobox" aria-expanded="true" aria-controls="cmStateList" aria-autocomplete="list" autocomplete="off" placeholder="Search 36 states and UTs">
            <ul id="cmStateList" class="cm-state-list" role="listbox" aria-label="States and union territories"></ul>
          </div>
          <p class="cm-hint">Your home state sets your association, your local calendar and your first selection chances.</p>
          <div id="cmPathway" class="cm-pathway" aria-live="polite"></div>
        </div>
        <fieldset class="cm-field">
          <legend>Primary role</legend>
          <div class="cm-choice-row">
            <label class="cm-choice"><input type="radio" name="role" value="Batter"><span><b>Batter</b><small>Scores runs. Can keep wicket.</small></span></label>
            <label class="cm-choice"><input type="radio" name="role" value="Bowler"><span><b>Bowler</b><small>Takes wickets. Bats too.</small></span></label>
          </div>
          <p class="cm-hint">Training follows your role: batters don't get bowling nets, bowlers don't get batting nets.</p>
        </fieldset>
        <div id="cmRoleDetails" class="cm-role-details" hidden>
          <fieldset class="cm-field">
            <legend>Batting hand</legend>
            <div class="cm-seg">
              <label><input type="radio" name="hand" value="Right-handed" checked><span>Right-handed</span></label>
              <label><input type="radio" name="hand" value="Left-handed"><span>Left-handed</span></label>
            </div>
          </fieldset>
          <label class="cm-check" data-only="Batter"><input id="cmKeeps" type="checkbox"><span>Can also keep wicket</span></label>
          <fieldset class="cm-field" data-only="Bowler">
            <legend>Bowling type</legend>
            ${Object.entries(bowlingGroups).map(([group, list]) => `
              <p class="cm-subhead">${group}</p>
              <div class="cm-bowl-grid">${list.map((t) => `<label class="cm-chip"><input type="radio" name="bowling" value="${esc(t)}"><span>${esc(t === "Left-arm wrist spin" ? "Left-arm wrist spin (chinaman)" : t)}</span></label>`).join("")}</div>`).join("")}
          </fieldset>
        </div>
        <details class="cm-more">
          <summary>More details <span>Optional</span></summary>
          <div class="cm-more-grid">
            <div class="cm-field"><label for="cmHometown">Hometown or district</label><input id="cmHometown" type="text" maxlength="32" autocomplete="off"></div>
            <div class="cm-field"><label for="cmPosition">Batting position</label><select id="cmPosition"><option value="">No preference</option>${BATTING_POSITIONS.map((p) => `<option>${p}</option>`).join("")}</select></div>
            <div class="cm-field"><label for="cmShirt">Shirt number wish</label><input id="cmShirt" type="number" min="1" max="99" inputmode="numeric" aria-describedby="cmShirtHint"><p id="cmShirtHint" class="cm-hint">Shown on your insignia. Teams assign real numbers.</p></div>
          </div>
        </details>
        <button class="cm-primary cm-start" type="submit">Start my career</button>
      </form>
    </div>
    <aside class="cm-crest-col" aria-labelledby="cmCrestTitle">
      <p class="cm-eyebrow" id="cmCrestTitle">Your insignia</p>
      <div class="cm-crest-stage" data-cm="crestPreview"></div>
      <p class="cm-crest-caption" data-cm="crestCaption"></p>
      <p class="cm-hint">It stands for you across Career Mode: profile, documents, phone and headlines. It's built from your initials, home state, role and number.</p>
    </aside>`;
  bindSetup();
  renderStateList();
  syncSetup();
}

/* small territories get a larger invisible target so they can be clicked */
const SMALL = { CH: 9, DL: 10, GA: 9, PY: 9, DH: 9, LD: 12, SK: 0 };
function indiaSvg() {
  const shapes = Object.entries(INDIA_MAP.shapes);
  return `<svg class="cm-india" viewBox="-12 -12 ${INDIA_MAP.w + 24} ${INDIA_MAP.h + 24}" aria-hidden="true">
    ${shapes.map(([id, s]) => {
      const r = regionById(id);
      return `<g class="cm-region" data-region="${id}"><path d="${s.d}"/>${SMALL[id] ? `<circle class="cm-region-hit" cx="${s.cx}" cy="${s.cy}" r="${SMALL[id]}"/>` : ""}<title>${esc(r.name)}</title></g>`;
    }).join("")}
    <g class="cm-map-pin" hidden><circle r="7"/><circle r="15" class="cm-map-pin-ring"/></g>
  </svg>`;
}

function renderStateList() {
  const q = setup.query.trim().toLowerCase();
  const list = $("#cmStateList");
  const matches = REGIONS.filter((r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase() === q);
  const groups = [["State", "States"], ["Union Territory", "Union territories"]];
  list.innerHTML = matches.length ? groups.map(([kind, label]) => {
    const items = matches.filter((r) => r.kind === kind);
    return items.length ? `<li class="cm-state-group" role="presentation">${label}</li>${items.map((r) => `<li role="option" id="cm-opt-${r.id}" data-region="${r.id}" aria-selected="${setup.region === r.id}" class="${setup.region === r.id ? "is-selected" : ""}">${esc(r.name)}</li>`).join("")}` : "";
  }).join("") : `<li class="cm-state-empty" role="presentation">No state or UT matches "${esc(setup.query)}"</li>`;
}

function selectRegion(id, from) {
  setup.region = id;
  const path = pathwayFor(id);
  setup.association = path && path.options.length ? (path.options.includes(setup.association) ? setup.association : path.options[0]) : null;
  renderStateList();
  syncSetup();
  if (from === "map") { const opt = $(`#cm-opt-${id}`); if (opt) opt.scrollIntoView({ block: "nearest" }); }
  clearError("state");
}

function previewProfile() {
  const name = ($("#cmName") && $("#cmName").value.trim()) || "Your Name";
  const shirt = $("#cmShirt") && Number($("#cmShirt").value);
  return { name, homeRegion: setup.region || "IN", role: setup.role || "Batter", keeps: setup.role === "Batter" && setup.keeps, bowlingType: setup.role === "Bowler" ? (setup.bowling || "Right-arm fast-medium") : null, shirtPreference: shirt >= 1 && shirt <= 99 ? shirt : null };
}
function syncCrest() {
  const p = previewProfile();
  $("[data-cm=crestPreview]", setupPage).innerHTML = insigniaSvg(p, "full", { title: false, decorative: true });
  const region = regionById(setup.region);
  $("[data-cm=crestCaption]", setupPage).innerHTML = `<b>${esc(monogram(p.name))}</b><span>${esc(region ? region.name : "Home state not chosen")}</span><span>${esc(setup.role ? (setup.role === "Batter" ? (p.keeps ? "Wicketkeeper-batter" : "Batter") : (setup.bowling || "Bowler: choose a type")) : "Role not chosen")}</span>`;
}

function syncSetup() {
  setupPage.querySelectorAll(".cm-region").forEach((g) => g.classList.toggle("is-selected", g.dataset.region === setup.region));
  const pin = $(".cm-map-pin", setupPage);
  const sel = setup.region && INDIA_MAP.shapes[setup.region];
  pin.toggleAttribute("hidden", !sel);
  if (sel) pin.setAttribute("transform", `translate(${sel.cx} ${sel.cy})`);
  const region = regionById(setup.region);
  $("#cmMapSelected").innerHTML = region ? `<b>${esc(region.name)}</b><span>${region.kind}</span>` : "Choose a state on the map or from the list";
  $("#cmStateSearch").setAttribute("aria-activedescendant", setup.region ? `cm-opt-${setup.region}` : "");
  const path = setup.region ? pathwayFor(setup.region) : null;
  $("#cmPathway").innerHTML = !path ? "" : path.status === "choice"
    ? `<label for="cmAssoc">Home association</label><select id="cmAssoc">${path.options.map((o) => `<option${o === setup.association ? " selected" : ""}>${esc(o)}</option>`).join("")}</select><span class="cm-tag">Provisional</span>`
    : path.status === "unconfirmed"
      ? `<p><b>Domestic pathway:</b> to be confirmed for ${esc(region.name)}.</p><span class="cm-tag">Placeholder</span>`
      : `<p><b>Domestic pathway:</b> ${esc(path.label)}</p><span class="cm-tag">Provisional</span>`;
  const assoc = $("#cmAssoc");
  if (assoc) assoc.addEventListener("change", () => { setup.association = assoc.value; });
  const details = $("#cmRoleDetails");
  details.hidden = !setup.role;
  details.querySelectorAll("[data-only]").forEach((el) => { el.hidden = el.dataset.only !== setup.role; });
  syncCrest();
}

function bindSetup() {
  const form = $("#cmSetupForm");
  $("[data-cm-exit]", setupPage).addEventListener("click", exitToModes);
  const search = $("#cmStateSearch");
  search.addEventListener("input", () => { setup.query = search.value; renderStateList(); });
  search.addEventListener("keydown", (e) => {
    const opts = [...$("#cmStateList").querySelectorAll("[role=option]")];
    if (!opts.length) return;
    const i = opts.findIndex((o) => o.dataset.region === setup.region);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); e.stopPropagation();
      const next = opts[Math.max(0, Math.min(opts.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))] || opts[0];
      selectRegion(next.dataset.region, "map");
    }
    if (e.key === "Enter") { e.preventDefault(); if (i < 0) selectRegion(opts[0].dataset.region, "map"); }
  });
  $("#cmStateList").addEventListener("click", (e) => { const li = e.target.closest("[data-region]"); if (li) selectRegion(li.dataset.region); });
  const svg = $(".cm-india", setupPage);
  svg.addEventListener("click", (e) => { const g = e.target.closest(".cm-region"); if (g) selectRegion(g.dataset.region, "map"); });
  const hover = $("#cmMapHover");
  svg.addEventListener("pointermove", (e) => {
    const g = e.target.closest(".cm-region");
    setupPage.querySelectorAll(".cm-region.is-hover").forEach((x) => x !== g && x.classList.remove("is-hover"));
    if (!g) { hover.textContent = ""; return; }
    g.classList.add("is-hover");
    hover.textContent = regionById(g.dataset.region).name;
  });
  svg.addEventListener("pointerleave", () => { hover.textContent = ""; setupPage.querySelectorAll(".cm-region.is-hover").forEach((x) => x.classList.remove("is-hover")); });
  form.addEventListener("change", (e) => {
    if (e.target.name === "role") { setup.role = e.target.value; clearError("role"); }
    if (e.target.name === "hand") setup.hand = e.target.value;
    if (e.target.name === "bowling") { setup.bowling = e.target.value; clearError("bowling"); }
    if (e.target.id === "cmKeeps") setup.keeps = e.target.checked;
    syncSetup();
  });
  form.addEventListener("input", (e) => { if (e.target.id === "cmName") clearError("name"); if (e.target.id === "cmName" || e.target.id === "cmShirt") syncCrest(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); submitSetup(); });
}

const errors = new Map();
const ERROR_TARGET = { name: "#cmName", state: "#cmStateSearch", role: "input[name=role]", bowling: "input[name=bowling]", shirt: "#cmShirt" };
function clearError(key) { if (errors.delete(key)) showErrors(false); }
function showErrors(focus) {
  const box = $("#cmSetupErrors");
  setupPage.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  box.hidden = !errors.size;
  box.innerHTML = errors.size ? `<p>Before you start:</p><ul>${[...errors].map(([k, m]) => `<li><a href="#" data-err="${k}">${esc(m)}</a></li>`).join("")}</ul>` : "";
  errors.forEach((_, k) => { const el = $(ERROR_TARGET[k], setupPage); if (el) el.setAttribute("aria-invalid", "true"); });
  box.querySelectorAll("[data-err]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const el = $(ERROR_TARGET[a.dataset.err], setupPage); if (el) el.focus(); }));
  if (focus && errors.size) box.focus();
}
function submitSetup() {
  errors.clear();
  const name = $("#cmName").value.trim(), shirt = $("#cmShirt").value;
  if (name.length < 2) errors.set("name", "Enter your player's name.");
  if (!setup.region) errors.set("state", "Choose your home state or union territory.");
  if (!setup.role) errors.set("role", "Choose Batter or Bowler.");
  else if (setup.role === "Bowler" && !setup.bowling) errors.set("bowling", "Choose your bowling type.");
  if (shirt && !(Number.isInteger(Number(shirt)) && Number(shirt) >= 1 && Number(shirt) <= 99)) errors.set("shirt", "Shirt numbers go from 1 to 99.");
  if (errors.size) { showErrors(true); return; }
  const path = pathwayFor(setup.region);
  const profile = createPlayerProfile({
    name, homeRegion: setup.region, pathway: path, hometown: $("#cmHometown").value,
    role: setup.role, battingHand: setup.hand, keeps: setup.keeps, bowlingType: setup.bowling,
    battingPosition: $("#cmPosition").value, shirtPreference: shirt ? Number(shirt) : null
  });
  profile.association = setup.association;
  store.start(profile);
  playIntro(() => openApp("central"));
}

/* ---------- intro: the career begins ---------- */
function playIntro(done) {
  const p = store.save.profile;
  const el = document.createElement("div");
  el.className = "cm-intro";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", "A new career begins");
  el.innerHTML = `
    <div class="cm-intro-inner">
      <div class="cm-intro-crest" aria-hidden="true">${insigniaSvg(p, "full", { decorative: true, title: false })}</div>
      <p class="cm-intro-date">Monday 1 June 2026</p>
      <p class="cm-intro-line">Your 15th birthday. The new season starts today.</p>
      <h2 class="cm-intro-title">A new career begins</h2>
      <p class="cm-intro-name">${esc(p.name)}</p>
      <p class="cm-intro-meta">${esc(regionById(p.homeRegion).name)} · ${esc(roleLine(p))}</p>
    </div>
    <button class="cm-ghost cm-intro-skip" type="button">Skip</button>`;
  document.body.append(el);
  let finished = false;
  const finish = () => { if (finished) return; finished = true; el.classList.add("is-leaving"); setTimeout(() => el.remove(), 300); done(); };
  el.querySelector(".cm-intro-skip").addEventListener("click", finish);
  el.querySelector(".cm-intro-skip").focus();
  setTimeout(finish, reduceMotion() ? 1600 : 4200);
}

/* ==========================================================================
   2. The career app: identity and tab strips on top, one section in the
   middle, the command strip along the bottom, over the game's own ground.
   ========================================================================== */
const TABS = [["central", "Central"], ["player", "My Player"], ["calendar", "Calendar"], ["career", "Career"], ["inbox", "Inbox"], ["extras", "Extras"]];
const SUBTABS = {
  career: [["opportunities", "Opportunities"], ["scouting", "Scouting"], ["documents", "Documents"], ["agreements", "Agreements"]],
  extras: [["training", "Training"], ["news", "News & Media"], ["social", "World Social"]]
};
const ALIAS = { home: ["central"], training: ["extras", "training"], news: ["extras", "news"], social: ["extras", "social"], scouting: ["career", "scouting"], documents: ["career", "documents"] };
const ui = {
  section: "central", sub: { career: "opportunities", extras: "training" },
  cal: null, calMonth: null, calView: "month", calDay: null, calEvent: null, calFilter: { format: "all", age: "all", status: "all" },
  inboxFilter: "all", inboxOpen: null, feedFilter: "all", feedScroll: 0, socialTab: "following", trainGroup: null
};
let phone3d = null, phoneMounting = false;

const roleLine = (p) => p.role === "Batter"
  ? `${p.battingHand === "Left-handed" ? "Left" : "Right"}-hand batter${p.keeps ? " · Wicketkeeper" : ""}`
  : `${p.bowlingType} · ${p.battingHand === "Left-handed" ? "left" : "right"}-hand bat`;
const isOpen = () => !!store.save && !appPage.hidden;
const dialogOpen = () => !!document.querySelector("dialog[open]") || !!document.querySelector(".cm-intro");

function resolveSection(section, sub) {
  const a = ALIAS[section];
  if (a) { section = a[0]; sub = sub || a[1]; }
  if (!TABS.some(([id]) => id === section)) section = "central";
  return [section, sub];
}

function openApp(section) {
  const s = store.save;
  if (!s) { openSetup(); return; }
  const [sec, sub] = resolveSection(section || s.section || "central");
  ui.section = sec;
  if (sub) ui.sub[sec] = sub;
  ui.cal = ui.cal || defaultCalendar(s);
  ui.calMonth = ui.calMonth || monthKey(s.currentDate);
  ui.calDay = ui.calDay || s.currentDate;
  renderAppShell();
  showPage(appPage, `${s.profile.name} | Career Mode`);
  renderSection();
  $(".cm-tab[aria-current=page]", appPage)?.focus();
  if (s.migratedFrom && !s.migrationNoted) {
    s.migrationNoted = true;
    announce(`Career Mode now always starts at 15. ${s.profile.name} keeps the same state and role, and starts again on 1 June 2026.`);
  }
}

/* ---------- input glyphs: the real keys for the device in use ---------- */
const GLYPH = {
  keyboard: { select: "<kbd>Enter</kbd>", back: "<kbd>Esc</kbd>", prev: "<kbd>Q</kbd>", next: "<kbd>E</kbd>", day: "<kbd>D</kbd>", cont: "<kbd>C</kbd>" },
  xbox: { select: '<span class="glyph glyph-xa">A</span>', back: '<span class="glyph glyph-xb">B</span>', prev: '<span class="glyph glyph-bumper">LB</span>', next: '<span class="glyph glyph-bumper">RB</span>', day: '<span class="glyph cm-glyph-x">X</span>', cont: '<span class="glyph cm-glyph-y">Y</span>' },
  ps: { select: '<span class="glyph glyph-ps-cross">✕</span>', back: '<span class="glyph glyph-ps-circle">○</span>', prev: '<span class="glyph glyph-bumper">L1</span>', next: '<span class="glyph glyph-bumper">R1</span>', day: '<span class="glyph cm-glyph-sq">□</span>', cont: '<span class="glyph cm-glyph-tri">△</span>' }
};
function glyphSet() {
  const input = document.documentElement.dataset.input || "pointer";
  if (GLYPH[input]) return GLYPH[input];
  return matchMedia("(pointer: fine)").matches ? GLYPH.keyboard : null;
}

function renderAppShell() {
  const s = store.save, p = s.profile;
  appPage.innerHTML = `
    <div class="cm-backdrop" aria-hidden="true"><div class="cm-bd-layer"></div><div class="cm-bd-layer"></div><div class="cm-bd-shade"></div></div>
    <header class="cm-topbar">
      <button class="btn-back cm-back" type="button" data-cm-exit><span class="btn-back-icon" aria-hidden="true"></span>Career</button>
      <div class="cm-identity">
        <span class="cm-avatar" aria-hidden="true"><span>${esc(initials(p.name))}</span><img data-cm-portrait="portrait" alt="" hidden></span>
        <div>
          <h1 id="cmAppTitle" class="cm-name">${esc(p.name)}</h1>
          <p class="cm-id-meta" data-cm="idMeta"></p>
        </div>
      </div>
      <div class="cm-clock">
        <p class="cm-date" data-cm="date"></p>
        <p class="cm-season" data-cm="season"></p>
      </div>
    </header>
    <nav class="cm-tabbar" aria-label="Career sections">
      <button class="cm-shoulder" type="button" data-cm-step="-1" aria-label="Previous section" tabindex="-1"><span data-cm-glyph="prev"></span></button>
      <div class="cm-tabs-row">
        ${TABS.map(([id, label]) => `<button class="cm-tab" type="button" data-cm-section="${id}">${label}${id === "inbox" ? '<span class="cm-tab-badge" data-cm="navBadge" hidden></span>' : ""}</button>`).join("")}
      </div>
      <button class="cm-shoulder" type="button" data-cm-step="1" aria-label="Next section" tabindex="-1"><span data-cm-glyph="next"></span></button>
      <div class="cm-tab-tools">
        <button class="cm-mini-player" type="button" data-cm-music hidden></button>
        <button class="cm-icon-btn" type="button" data-cm-phone aria-label="Phone">${icon("phone")}<span class="cm-badge" data-cm="phoneBadge" hidden></span></button>
        <button class="cm-icon-btn" type="button" data-cm-menu aria-label="Career menu" aria-haspopup="true" aria-expanded="false">${icon("menu")}</button>
        <div class="cm-menu" data-cm="menu" role="menu" hidden>
          <button type="button" role="menuitem" data-cm-new>Start a new career</button>
          <button type="button" role="menuitem" data-cm-exit>Back to the main menu</button>
        </div>
      </div>
    </nav>
    <main class="cm-main" data-cm="main" tabindex="-1"></main>
    <footer class="cm-command">
      <p class="cm-hints" data-cm="hints"></p>
      <p class="cm-next-line" data-cm="nextLine"></p>
      <div class="cm-command-actions">
        <button class="cm-ghost" type="button" data-cm-advance="day"><span data-cm-glyph="day"></span>Advance day</button>
        <button class="cm-primary cm-continue" type="button" data-cm-advance="next"><span data-cm-glyph="cont"></span><span data-cm="contLabel">Continue</span></button>
      </div>
    </footer>
    <p class="cm-live sr-only" data-cm="live" aria-live="polite"></p>`;
  appPage.querySelectorAll("[data-cm-exit]").forEach((b) => b.addEventListener("click", exitToModes));
  appPage.querySelectorAll("[data-cm-section]").forEach((b) => b.addEventListener("click", () => go(b.dataset.cmSection)));
  appPage.querySelectorAll("[data-cm-step]").forEach((b) => b.addEventListener("click", () => stepTab(Number(b.dataset.cmStep))));
  appPage.querySelectorAll("[data-cm-advance]").forEach((b) => b.addEventListener("click", () => advance(b.dataset.cmAdvance)));
  $("[data-cm-phone]", appPage).addEventListener("click", () => openPhone());
  $("[data-cm-music]", appPage).addEventListener("click", () => openPhone("music"));
  const menuBtn = $("[data-cm-menu]", appPage), menu = $("[data-cm=menu]", appPage);
  menuBtn.addEventListener("click", () => { menu.hidden = !menu.hidden; menuBtn.setAttribute("aria-expanded", String(!menu.hidden)); if (!menu.hidden) menu.querySelector("button").focus(); });
  $("[data-cm-new]", appPage).addEventListener("click", confirmNewCareer);
  renderTop();
  renderHints();
  renderMini();
  fillPortraits(appPage);
}

function renderHints() {
  if (!isOpen()) return;
  const g = glyphSet();
  const hints = $("[data-cm=hints]", appPage);
  hints.innerHTML = g ? [[g.select, "Select"], [g.back, "Back"], [g.prev + g.next, "Switch tab"]].map(([k, l]) => `<span class="cm-hint-item">${k}${l}</span>`).join("") : "";
  appPage.querySelectorAll("[data-cm-glyph]").forEach((el) => { el.innerHTML = g ? g[el.dataset.cmGlyph] : ""; });
  appPage.classList.toggle("has-glyphs", !!g);
}
window.addEventListener("wcc:input-change", renderHints);

function renderTop() {
  const s = store.save, p = s.profile, region = regionById(p.homeRegion);
  $("[data-cm=idMeta]", appPage).textContent = `${store.age} · ${region.name} · ${roleLine(p)} · ${s.careerStatus}${s.injury && s.injury.stage !== "cleared" ? " · Injured" : ""}`;
  $("[data-cm=date]", appPage).textContent = fmtDate(s.currentDate, { weekday: true });
  $("[data-cm=season]", appPage).textContent = `${store.season.label} season · Day ${store.dayIndex() + 1}`;
  const n = store.unread(), chats = store.unreadChats();
  const nb = $("[data-cm=navBadge]", appPage); nb.hidden = !n; nb.textContent = String(n);
  const pb = $("[data-cm=phoneBadge]", appPage); pb.hidden = !(n + chats); pb.textContent = String(n + chats);
  $("[data-cm-phone]", appPage).setAttribute("aria-label", `Phone${n + chats ? `, ${n + chats} unread` : ""}`);
  appPage.querySelectorAll("[data-cm-section]").forEach((b) => {
    if (b.dataset.cmSection === ui.section) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  const blocked = store.blockers()[0];
  const cont = $("[data-cm-advance=next]", appPage);
  $("[data-cm=contLabel]", appPage).textContent = blocked ? "Decision needed" : "Continue";
  cont.classList.toggle("is-blocked", !!blocked);
  appPage.querySelectorAll("[data-cm-advance=day]").forEach((b) => { b.disabled = !!blocked; });
  const next = nextEvents(1)[0];
  const line = $("[data-cm=nextLine]", appPage);
  if (blocked) line.innerHTML = `<b>Decision due:</b> ${esc(blocked.subject)}`;
  else if (next) { const n2 = daysBetween(s.currentDate, next.date); line.innerHTML = `<b>Next:</b> ${esc(next.title)} · ${n2 === 0 ? "today" : n2 === 1 ? "tomorrow" : `in ${n2} days`}`; }
  else line.textContent = "Nothing scheduled";
}

function go(section, sub) {
  const [sec, s2] = resolveSection(section, sub);
  const changed = sec !== ui.section || (s2 && s2 !== ui.sub[sec]);
  ui.section = sec;
  if (s2) ui.sub[sec] = s2;
  store.setSection(sec);
  renderTop();
  const main = $("[data-cm=main]", appPage);
  if (changed && !reduceMotion()) main.classList.add("is-entering");
  renderSection();
  main.scrollTop = 0;
  setTimeout(() => main.classList.remove("is-entering"), 320);
}
function stepTab(delta) {
  if (!isOpen()) return false;
  if (dialogOpen()) return true;
  const i = TABS.findIndex(([id]) => id === ui.section);
  const next = TABS[(i + delta + TABS.length) % TABS.length][0];
  go(next);
  $(`[data-cm-section="${next}"]`, appPage)?.focus();
  return true;
}

function renderSection() {
  const main = $("[data-cm=main]", appPage);
  const feedList = $(".cm-world-list", main);
  if (feedList) ui.feedScroll = feedList.scrollTop;
  if (ui.section !== "central" && phone3d) { phone3d.dispose(); phone3d = null; }
  const render = { central: renderCentral, player: renderPlayer, calendar: renderCalendar, career: renderCareer, inbox: renderInbox, extras: renderExtras }[ui.section];
  main.innerHTML = render();
  main.dataset.section = ui.section;
  bindSection(main);
  const list = $(".cm-world-list", main);
  if (list) list.scrollTop = ui.feedScroll;
  fillPortraits(main);
  setBackdrop(backdropFor());
}

/* ---------- backdrop: rendered stills of the game's ground, cross-faded ---------- */
let bdKind = null, bdFlip = 0;
function backdropFor() {
  if (ui.section === "central") return focusFor().bd;
  if (ui.section === "extras") return { training: "nets", news: "middle", social: "dusk" }[ui.sub.extras];
  return { player: "dugout", calendar: "nets", career: "dugout", inbox: "dugout" }[ui.section] || "dusk";
}
async function setBackdrop(kind) {
  if (kind === bdKind) return;
  bdKind = kind;
  let url = null;
  try { url = await (await import("./game/career/backdrops.js")).careerBackdrop(kind); } catch (_) { url = null; }
  if (!url || kind !== bdKind || !isOpen()) return;
  const layers = appPage.querySelectorAll(".cm-bd-layer");
  if (!layers.length) return;
  bdFlip = 1 - bdFlip;
  layers[bdFlip].style.backgroundImage = `url("${url}")`;
  layers[bdFlip].classList.add("is-on");
  layers[1 - bdFlip].classList.remove("is-on");
}

/* ---------- the player's own portrait: the game's rig, in club practice kit ---------- */
const portraits = {};
function portraitFor(shot) {
  const p = store.save.profile;
  const key = `${p.role}|${shot}`;
  if (!portraits[key]) {
    portraits[key] = import("./game/player-photos.js").then(({ renderPlayerPhoto }) => renderPlayerPhoto({
      role: p.role === "Bowler" ? "bowler" : "batter", clip: "portrait_idle", shot,
      size: shot === "portrait" ? [160, 160] : [600, 800], kit: "NET", backdrop: "none", as: "dataURL", look: { cap: false }
    })).catch(() => { delete portraits[key]; return null; });
  }
  return portraits[key];
}
function fillPortraits(root) {
  root.querySelectorAll("img[data-cm-portrait]").forEach(async (img) => {
    const url = await portraitFor(img.dataset.cmPortrait);
    if (!url || !img.isConnected) return;
    img.src = url;
    img.hidden = false;
    img.parentElement.classList.add("has-portrait");
  });
}

/* ---------- time ---------- */
function advance(mode) {
  const blocked = store.blockers()[0];
  if (blocked) { announce(`Answer "${blocked.subject}" before time moves on.`); openMessage(blocked.id); return; }
  const before = store.save.currentDate;
  const res = store.advance(mode === "day" ? "day" : "next");
  ui.calDay = store.save.currentDate;
  ui.calMonth = monthKey(store.save.currentDate);
  ui.calEvent = null;
  renderTop();
  renderSection();
  const moved = daysBetween(before, store.save.currentDate);
  const parts = [`${fmtDate(store.save.currentDate, { weekday: true })}${moved > 1 ? ` (${moved} days on)` : ""}.`];
  if (res.fresh && res.fresh.length) { parts.push(`${res.fresh.length} new message${res.fresh.length > 1 ? "s" : ""}.`); flashPhone(); }
  if (res.invites && res.invites.length) parts.push("You've got an invitation.");
  if (res.blocked) parts.push("A decision is due today.");
  if (res.stage === "cleared") parts.push("You're cleared to play.");
  announce(parts.join(" "));
  pulseDate();
  if (res.injury) showInjury(res.injury);
  else if (res.fresh && res.fresh.length && ui.section === "central") $(".cm-focus", appPage)?.classList.add("is-new");
}
function announce(text) { const live = $("[data-cm=live]", appPage); if (live) live.textContent = text; showToast(text); }
function pulseDate() {
  const d = $("[data-cm=date]", appPage);
  if (!d || reduceMotion()) return;
  d.classList.remove("is-ticking"); void d.offsetWidth; d.classList.add("is-ticking");
}

/* ---------- focus return: sections re-render, so remember the trigger by its data attributes ---------- */
function triggerKey(el) {
  if (!el || !el.attributes) return null;
  const a = [...el.attributes].find((x) => x.name.startsWith("data-cm-") || x.name.startsWith("data-ph-"));
  return a ? `[${a.name}="${a.value}"]` : null;
}
function refocus(key) {
  const el = key && (appPage.querySelector(key) || null);
  if (el) el.focus(); else $("[data-cm=main]", appPage)?.focus();
}

/* ---------- shared bits ---------- */
const messageById = (id) => store.save.messages.find((m) => m.id === id);
function nextEvents(n = 3) {
  const out = [];
  for (let i = 0, d = store.save.currentDate; i < 120 && out.length < n; i++, d = addDays(d, 1)) {
    store.eventsOn(d).filter((e) => e.type !== "rest" && e.source !== "Club routine" && e.type !== "personal").forEach((e) => {
      if (!out.some((x) => x.id === e.id) && !["declined", "done", "injured"].includes(e.participation)) out.push(e);
    });
  }
  return out.slice(0, n);
}
function meter(label, value, word) {
  const v = Math.round(value);
  return `<div class="cm-meter"><span>${label}</span><span class="cm-meter-bar" role="img" aria-label="${label}: ${word || v} (${v} of 100)"><i style="width:${Math.max(v, 0)}%"></i></span><b>${word ? esc(word) : v}</b></div>`;
}
const btn = ([label, attrs], primary) => `<button type="button" class="${primary ? "cm-primary" : "cm-ghost"}" ${attrs}>${esc(label)}</button>`;
const inDays = (iso) => { const n = daysBetween(store.save.currentDate, iso); return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 0 ? `${-n} days ago` : `In ${n} days`; };
function subtabs(section) {
  return `<div class="cm-subtabs" role="tablist" aria-label="${section === "career" ? "Career" : "Extras"}">${SUBTABS[section].map(([id, label]) => `<button type="button" role="tab" aria-selected="${ui.sub[section] === id}" data-cm-sub="${section}:${id}">${label}</button>`).join("")}</div>`;
}
const statusChip = (st) => `<span class="cm-status cm-status-${st}">${esc((STATUS[st] || { label: st }).label)}</span>`;
const kindMark = (e) => `<i class="cm-kind" data-kind="${kindOf(e)}" aria-hidden="true"></i>`;

const initials = (s) => monogram(s);
ui.statsTab = "batting";

/* ==========================================================================
   CENTRAL: identity, then the day's focus (the anchor), then the calendar
   context and the road ahead; the World Feed runs down the right.
   ========================================================================== */
const DAY_KIND = {
  match: ["Match day", "middle"], trial: ["Trial day", "middle"], training: ["Training day", "nets"], deadline: ["Deadline today", "dusk"],
  media: ["Media day", "dugout"], squad: ["Squad news", "dugout"], medical: ["Medical", "dugout"], social: ["Plans tonight", "dusk"], window: ["Season", "dusk"]
};
function focusFor() {
  const s = store.save, today = s.currentDate;
  const m = store.blockers()[0] || store.pending()[0];
  if (m) {
    const sign = m.document && !m.decision;
    return {
      kind: "decision", bd: "dusk", eyebrow: store.blockers()[0] ? "Decision due today" : "Waiting for your answer",
      title: m.subject, meta: [esc(m.sender), m.deadline ? `Reply by ${fmtDate(m.deadline, { weekday: true, noYear: true })}` : ""],
      body: m.body, actions: sign ? [["Review and sign", `data-cm-doc="${m.document}"`], ["Read message", `data-cm-open-msg="${m.id}"`]] : [["Respond", `data-cm-open-msg="${m.id}"`]]
    };
  }
  const inj = s.injury && s.injury.stage !== "cleared" ? s.injury : null;
  if (inj) {
    return {
      kind: "injury", bd: "dugout", eyebrow: `Injured · ${STAGE_LABEL[inj.stage]}`, title: inj.name,
      meta: [`Since ${fmtDate(inj.date, { short: true, noYear: true })}`, `Expected back about ${fmtDate(inj.clearOn, { short: true, noYear: true })}`],
      body: `${inj.context} Training is limited until you're cleared. Rehab and physio sessions are in your calendar.`,
      actions: [["Plan a recovery day", 'data-cm-go="extras:training"'], ["See My Player", 'data-cm-go="player"']]
    };
  }
  const inv = store.invitesOn(today)[0];
  if (inv) {
    return {
      kind: "social", bd: "dusk", eyebrow: "Invitation for tonight", title: inv.title, meta: [esc(inv.source), `${inv.hours} hours`],
      body: `${inv.description} Optional. Saying yes takes ${inv.hours} hours out of today; saying no is fine too.`,
      actions: [["Go", `data-cm-invite="${inv.id}:yes"`], ["Not this time", `data-cm-invite="${inv.id}:no"`]]
    };
  }
  const evs = store.eventsOn(today).filter((e) => !["declined", "injured"].includes(e.participation) && e.type !== "rest");
  const ev = evs.find((e) => e.source !== "Club routine");
  const calBtn = ["View in calendar", `data-cm-day="${today}"`];
  const planBtn = ["Plan today", 'data-cm-go="extras:training"'];
  if (ev) {
    const [label, bd] = DAY_KIND[ev.type] || ["Today", "dusk"];
    const play = ev.type === "match" || ev.type === "trial";
    return {
      kind: ev.type, bd, eyebrow: label, title: ev.title, status: ev.status,
      meta: [ev.source === "Season outline" ? "" : esc(ev.source), fmtDate(today, { weekday: true, noYear: true })],
      body: `${ev.description}${play ? " Match play arrives in a later update; continue to move past it." : ""}`,
      actions: [planBtn, calBtn]
    };
  }
  const next = nextEvents(1)[0];
  const nextLine = next ? `Next up: ${next.title}, ${inDays(next.date).toLowerCase()}.` : "Nothing else is scheduled yet.";
  if (evs.some((e) => e.type === "training")) {
    return { kind: "nets", bd: "nets", eyebrow: "Club nets tonight", title: "Training day", meta: ["Club coach", "Evening session"], body: `Nets are on after school. Plan a session for your role. ${nextLine}`, actions: [planBtn, calBtn] };
  }
  if (weekday(today) === 0) {
    return { kind: "rest", bd: "dusk", eyebrow: "Sunday", title: "Rest day", meta: ["Recovery"], body: `No cricket today. Time for family, friends or a recovery session. ${nextLine}`, actions: [planBtn, calBtn] };
  }
  return { kind: "free", bd: "dusk", eyebrow: fmtDate(today, { weekday: true, noYear: true }), title: "A free day", meta: ["Nothing scheduled"], body: nextLine, actions: [planBtn, ["Open calendar", 'data-cm-go="calendar"']] };
}

function conditionChips() {
  const sg = signals(store.save);
  const chip = (label, value, note) => `<li><span>${label}</span><b>${esc(value)}</b>${note ? `<small>${esc(note)}</small>` : ""}</li>`;
  return `<ul class="cm-chips" aria-label="Condition">
    ${chip("Readiness", `${sg.readiness}`, sg.readiness >= 70 ? "Ready" : sg.readiness >= 50 ? "Okay" : "Low")}
    ${chip("Freshness", `${Math.round(sg.freshness)}`, sg.freshness >= 65 ? "Fresh" : sg.freshness >= 40 ? "Tiring" : "Tired")}
    ${chip("Mood", sg.moodWord)}
    ${chip("Workload", sg.load.band)}
  </ul>`;
}

function renderCentral() {
  const s = store.save, p = s.profile;
  const f = focusFor();
  const days = [...Array(10)].map((_, i) => addDays(s.currentDate, i));
  const amb = ambitionFor(s.currentDate);
  const chapter = CHAPTER_TYPES.find((c) => c.id === s.chapters[s.chapters.length - 1].type);
  const regDone = s.documents.some((d) => d.type === "registration" && d.signature.status === "signed");
  const trial = s.opportunities.find((o) => o.id === "opp-district-trial");
  const active = activeCalendar(s);
  const budget = dayBudget(s, store.eventsOn(s.currentDate));
  return `
  <div class="cm-central">
    <div class="cm-stage">
      <section class="cm-focus" data-kind="${f.kind}" aria-labelledby="cmFocusTitle">
       <div class="cm-focus-copy">
        <p class="cm-eyebrow">${esc(f.eyebrow)}</p>
        <h2 id="cmFocusTitle" class="cm-focus-title">${esc(f.title)}</h2>
        <p class="cm-focus-meta">${f.meta.filter(Boolean).map((x) => `<span>${x}</span>`).join("")}${f.status ? statusChip(f.status) : ""}</p>
        <p class="cm-focus-body">${esc(f.body)}</p>
        <div class="cm-focus-actions">${f.actions.map((a, i) => btn(a, i === 0)).join("")}</div>
        <p class="cm-focus-plan"><span>Today: ${budget.used} of ${budget.total} waking hours planned</span><span class="cm-hours" aria-hidden="true"><i style="width:${Math.min(100, budget.used / budget.total * 100)}%"></i></span></p>
       </div>
       <figure class="cm-focus-portrait" aria-hidden="true"><img data-cm-portrait="full" alt="" hidden></figure>
      </section>
      <section class="cm-strip" aria-labelledby="cmStripTitle">
        <header class="cm-panel-head"><h2 id="cmStripTitle">Next ten days · ${esc(active.label)}</h2><button class="cm-link" type="button" data-cm-go="calendar">Open calendar</button></header>
        <ol>${days.map((d, i) => {
          const evs = store.eventsOn(d).filter((e) => !["declined", "injured"].includes(e.participation));
          const top = evs.find((e) => e.source !== "Club routine") || evs[0];
          return `<li class="${i === 0 ? "is-today" : ""}"><button type="button" data-cm-day="${d}" aria-label="${fmtDate(d, { weekday: true })}: ${esc(evs.map((e) => e.title).join(", ") || "free day")}">
            <span class="cm-strip-dow">${i === 0 ? "Today" : DAYS[weekday(d)]}</span><span class="cm-strip-num">${toDate(d).getUTCDate()}</span>
            ${top ? `<span class="cm-strip-ev" data-kind="${kindOf(top)}">${esc(shortTitle(top))}</span>` : '<span class="cm-strip-free">Free</span>'}
          </button></li>`;
        }).join("")}</ol>
      </section>
      <div class="cm-lower">
        <section class="cm-road" aria-labelledby="cmRoad">
          <p class="cm-eyebrow">${amb.after ? "The next chapter" : "First big horizon"}</p>
          <h2 id="cmRoad">${esc(amb.label)}</h2>
          <p class="cm-road-event">${esc(amb.event)} · ${amb.years ? `<b>${amb.years}</b> ${amb.years === 1 ? "year" : "years"} away` : "<b>this year</b>"}</p>
          <p class="cm-muted">Not guaranteed. Your career goes on whatever happens.</p>
          <p class="cm-road-chapter" title="${esc(chapter.copy)}">Chapter ${s.chapters.length} · ${esc(chapter.label)}</p>
        </section>
        <section class="cm-ctx-block" aria-labelledby="cmCtxCond">
          <h2 id="cmCtxCond" class="cm-ctx-head">Condition</h2>
          ${conditionChips()}
        </section>
        <section class="cm-ctx-block" aria-labelledby="cmCtxGoals">
          <h2 id="cmCtxGoals" class="cm-ctx-head">Objectives</h2>
          <ul class="cm-goals">
            <li class="${regDone ? "is-done" : ""}">Register for the 2026–27 season</li>
            <li class="${trial && trial.status === "accepted" ? "is-done" : trial && trial.status === "declined" ? "is-missed" : ""}">Get a trial with your district</li>
            <li>Earn a place in a district squad</li>
          </ul>
        </section>
        <button class="cm-phone-dock" type="button" data-cm-phone aria-label="Open your phone${store.unread() + store.unreadChats() ? `, ${store.unread() + store.unreadChats()} unread` : ""}">
          <canvas class="cm-phone-canvas" aria-hidden="true"></canvas>
          <span class="cm-phone-flat" aria-hidden="true">${icon("phone", 36)}</span>
          <span class="cm-phone-label">Phone${store.unread() + store.unreadChats() ? ` · ${store.unread() + store.unreadChats()} new` : ""}</span>
        </button>
      </div>
    </div>
    ${worldFeedHtml()}
  </div>`;
}
const shortTitle = (e) => ({ training: "Nets", deadline: "Deadline", match: "Match", trial: "Trial", media: "Media", squad: "Squad", medical: "Physio", social: "Plans", rest: "Rest", window: "Season" }[e.type] || e.title);

/* ---------- the World Feed ---------- */
function worldFeedHtml() {
  const s = store.save;
  const all = buildFeed(s, { delivered: store.delivered() });
  const list = ui.feedFilter === "all" ? all : all.filter((p) => p.category === ui.feedFilter);
  const fresh = all.filter((p) => p.fresh && !s.feedRead[p.id]).length;
  return `
    <aside class="cm-world" aria-labelledby="cmWorldTitle">
      <header class="cm-world-head">
        <h2 id="cmWorldTitle">World Feed</h2>
        ${fresh ? `<span class="cm-new-count">${fresh} new</span>` : ""}
      </header>
      <div class="cm-world-filters" role="radiogroup" aria-label="Show">
        ${FEED_FILTERS.map(([id, label]) => `<label><input type="radio" name="cmFeedFilter" value="${id}" ${ui.feedFilter === id ? "checked" : ""}><span>${label}</span></label>`).join("")}
      </div>
      ${list.length ? `<ul class="cm-world-list">${list.map(postHtml).join("")}</ul>` : `<p class="cm-empty cm-world-empty">${ui.feedFilter === "career" ? "Nothing about your career yet. Registration, trials and selections will show up here." : "Quiet for now. Posts appear as the cricket calendar moves."}</p>`}
    </aside>`;
}
function postHtml(p) {
  const s = store.save;
  const mark = p.author.self ? `<span class="cm-post-mark is-self">${crest("social", { decorative: true, title: false })}</span>` : `<span class="cm-post-mark" aria-hidden="true">${esc(p.author.mark || initials(p.author.name))}</span>`;
  const target = p.target ? `data-cm-feed="${esc(JSON.stringify(p.target))}"` : "";
  const isNew = p.fresh && !s.feedRead[p.id];
  return `<li class="cm-post${p.pinned ? " is-pinned" : ""}" data-type="${p.type}">
    <button type="button" ${target} data-post-id="${p.id}" ${p.target ? "" : "disabled"}>
      ${mark}
      <span class="cm-post-main">
        <span class="cm-post-head"><b>${esc(p.author.name)}</b>${p.author.verified ? `<span class="cm-verified" title="Verified account">${icon("verified", 13)}<span class="sr-only">Verified</span></span>` : ""}<span class="cm-post-handle">${esc(p.author.handle)} · ${relativeTime(p, s.currentDate)}</span>${isNew ? '<span class="cm-post-new">New</span>' : ""}</span>
        <span class="cm-post-type">${p.pinned ? "Pinned · " : ""}${esc(POST_TYPES[p.type])}</span>
        <span class="cm-post-text">${richText(p.text)}</span>
        ${p.ticker ? `<span class="cm-ticker"><b>${esc(p.ticker.title)}</b><span>${esc(p.ticker.competition || "")}${p.ticker.venue ? ` · ${esc(p.ticker.venue.split(",")[0])}` : ""}${p.ticker.start != null ? ` · ${fmtHour(p.ticker.start)}` : ""}</span></span>` : ""}
        ${p.engagement ? `<span class="cm-post-eng"><span>${icon("reply", 14)}${compact(p.engagement.replies)}</span><span>${icon("repost", 14)}${compact(p.engagement.reposts)}</span><span>${icon("like", 14)}${compact(p.engagement.likes)}</span></span>` : ""}
      </span>
    </button></li>`;
}
const richText = (t) => esc(t).replace(/(^|\s)(#[A-Za-z0-9]+)/g, '$1<span class="cm-tag-link">$2</span>').replace(/(^|\s)(@[a-z0-9_]+)/gi, '$1<span class="cm-tag-link">$2</span>');
function followTarget(t) {
  if (!t) return;
  if (t.kind === "day") { ui.cal = t.cal || ui.cal; ui.calDay = t.date; ui.calMonth = monthKey(t.date); ui.calEvent = null; go("calendar"); return; }
  if (t.kind === "msg") { openMessage(t.id); return; }
  if (t.kind === "doc") { openDocument(t.id); return; }
  if (t.kind === "player") { go("player"); return; }
  if (t.kind === "post") { openPhone("social"); }
}

/* ---------- the 3D phone on the Central page ---------- */
async function mountPhone3d() {
  const canvas = $(".cm-phone-canvas", appPage);
  if (!canvas || phoneMounting) return;
  if (phone3d) { phone3d.dispose(); phone3d = null; }
  phoneMounting = true;
  try {
    const { mountPhone } = await import("./game/career/phone-3d.js");
    const handle = await mountPhone(canvas, { reduced: reduceMotion() });
    if (!handle || !canvas.isConnected) { if (handle) handle.dispose(); return; }
    phone3d = handle;
    canvas.closest(".cm-phone-dock").classList.add("has-3d");
    drawPhoneScreen();
  } catch (_) { /* the flat phone icon stays */ }
  finally { phoneMounting = false; }
}
function drawPhoneScreen() {
  if (!phone3d) return;
  const s = store.save;
  phone3d.update({
    time: CLOCK, date: fmtDate(s.currentDate, { weekday: true, noYear: true }), count: store.unread() + store.unreadChats(),
    lines: [...s.chats.filter((c) => c.unread).map((c) => ({ from: store.contacts[c.id].name, text: c.lines[c.lines.length - 1].text })), ...store.delivered().filter((m) => !m.read).map((m) => ({ from: m.sender, text: m.subject }))]
  });
}
function flashPhone() { if (phone3d) { drawPhoneScreen(); phone3d.buzz(); } }

/* ==========================================================================
   CALENDAR: one event store, eight views. Browsing never signs you up.
   ========================================================================== */
function calRange() {
  if (ui.calView === "month") {
    const [y, m] = ui.calMonth.split("-").map(Number);
    const first = `${ui.calMonth}-01`;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const from = startOfWeek(first), to = addDays(startOfWeek(`${ui.calMonth}-${String(lastDay).padStart(2, "0")}`), 6);
    return { from, to };
  }
  if (ui.calView === "week") { const from = startOfWeek(ui.calDay); return { from, to: addDays(from, 6) }; }
  return { from: ui.calDay, to: addDays(ui.calDay, 41) };
}
function filtered(list) {
  const f = ui.calFilter;
  return list.filter((e) => (f.format === "all" || e.format === f.format) && (f.age === "all" || e.ageGroup === f.age) && (f.status === "all" || e.status === f.status)
    && (!f.comp || f.comp === "all" || e.competition === f.comp) && !(e.source === "Club routine" && e.type === "rest" && ui.calView === "month"));
}
function renderCalendar() {
  const s = store.save;
  const cal = CALENDARS.find((c) => c.id === ui.cal) || CALENDARS[0];
  const active = activeCalendar(s);
  const { from, to } = calRange();
  const all = eventsFor(s, cal.id, from, to, store.eventsOn);
  const comps = [...new Set(all.map((e) => e.competition).filter(Boolean))].sort();
  const list = filtered(all);
  const [y, m] = ui.calMonth.split("-").map(Number);
  const title = ui.calView === "month" ? `${MONTHS[m - 1]} ${y}` : ui.calView === "week" ? `Week of ${fmtDate(from, { noYear: true })}` : `From ${fmtDate(from, { noYear: true })}`;
  const canPrev = from > s.startDate || ui.calMonth > s.startDate.slice(0, 7);
  const ages = s && store.ageGroups();
  const sel = ui.calEvent && list.find((e) => e.id === ui.calEvent) || ui.calEvent && all.find((e) => e.id === ui.calEvent);
  const dayList = onDay(list, ui.calDay);
  const tbc = undated(cal.id);
  const f = ui.calFilter;
  const opt = (v, label, cur) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(label)}</option>`;
  let grid = "";
  if (ui.calView === "agenda") {
    const days = [];
    for (let d = from; d <= to; d = addDays(d, 1)) { const evs = onDay(list, d).filter((e) => e.date === d || d === from); if (evs.length) days.push([d, evs]); }
    grid = days.length ? `<ol class="cm-agenda">${days.map(([d, evs]) => `<li><h3>${fmtDate(d, { weekday: true })}${d === s.currentDate ? " · Today" : ""}</h3><ul>${evs.map((e) => agendaRow(e, ages)).join("")}</ul></li>`).join("")}</ol>`
      : `<p class="cm-empty">Nothing in the next six weeks on this calendar${list.length !== all.length ? " with these filters" : ""}.</p>`;
  } else {
    const cells = []; for (let d = from; d <= to; d = addDays(d, 1)) cells.push(d);
    const cap = ui.calView === "week" ? 8 : 3;
    grid = `<div class="cm-cal-grid is-${ui.calView}" role="grid" aria-label="${title}">
      <div class="cm-cal-row cm-cal-dow" role="row">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<span role="columnheader">${d}</span>`).join("")}</div>
      ${chunk(cells, 7).map((row) => `<div class="cm-cal-row" role="row">${row.map((d) => {
        const evs = onDay(list, d);
        const out = ui.calView === "month" && monthKey(d) !== ui.calMonth;
        const isSel = d === ui.calDay;
        return `<div role="gridcell" class="cm-cal-cell${out ? " is-out" : ""}${d < s.currentDate ? " is-past" : ""}${d === s.currentDate ? " is-today" : ""}${isSel ? " is-selected" : ""}">
          <button type="button" data-cm-day="${d}" aria-pressed="${isSel}" aria-label="${fmtDate(d, { weekday: true })}${d === s.currentDate ? ", today" : ""}: ${evs.length ? esc(evs.map((e) => `${e.title} (${STATUS[e.status].label})`).join(", ")) : "nothing scheduled"}">
            <span class="cm-cal-num">${toDate(d).getUTCDate()}</span>
            <span class="cm-cal-evs">${evs.slice(0, cap).map((e) => `<span class="cm-cal-ev" data-kind="${kindOf(e)}" data-status="${e.status}">${esc(ui.calView === "week" ? e.title : shortTitle(e))}</span>`).join("")}${evs.length > cap ? `<span class="cm-cal-more">+${evs.length - cap} more</span>` : ""}</span>
          </button></div>`;
      }).join("")}</div>`).join("")}
    </div>`;
  }
  return `
  <div class="cm-cal">
    <nav class="cm-cal-picker" aria-label="Calendars">
      <p class="cm-cal-active"><span>Active calendar</span><b>${esc(cal.id === "active" ? `Active Team · ${active.label}` : cal.label)}</b></p>
      <div class="cm-cal-tabs" role="tablist" aria-label="Choose a calendar">${CALENDARS.map((c) => `<button type="button" role="tab" aria-selected="${c.id === cal.id}" data-cm-calendar="${c.id}">${esc(c.id === "active" ? `Active · ${active.ownTeam ? active.label : "Club"}` : c.label)}</button>`).join("")}</div>
      <p class="cm-muted">${esc(cal.blurb)}</p>
    </nav>
    <div class="cm-cal-main cm-surface">
      <header class="cm-section-head">
        <h2>${title}</h2>
        <div class="cm-cal-tools">
          <button class="cm-icon-btn" type="button" data-cm-cal="prev" aria-label="Previous ${ui.calView === "agenda" ? "six weeks" : ui.calView}" ${canPrev ? "" : "disabled"}>${icon("chevL")}</button>
          <button class="cm-ghost" type="button" data-cm-cal="today">Today</button>
          <button class="cm-icon-btn" type="button" data-cm-cal="next" aria-label="Next ${ui.calView === "agenda" ? "six weeks" : ui.calView}">${icon("chevR")}</button>
          <div class="cm-seg cm-seg-small" role="radiogroup" aria-label="Calendar view">
            ${["month", "week", "agenda"].map((v) => `<label><input type="radio" name="cmCalView" value="${v}" ${ui.calView === v ? "checked" : ""}><span>${v[0].toUpperCase() + v.slice(1)}</span></label>`).join("")}
          </div>
        </div>
      </header>
      <div class="cm-cal-filters">
        <label><span>Format</span><select data-cm-cf="format">${opt("all", "All formats", f.format)}${Object.entries(FORMATS).map(([k, v]) => opt(k, v, f.format)).join("")}</select></label>
        <label><span>Age group</span><select data-cm-cf="age">${opt("all", "All ages", f.age)}${["Senior", "U23", "U19", "U16"].map((a) => opt(a, a, f.age)).join("")}</select></label>
        <label><span>Competition</span><select data-cm-cf="comp">${opt("all", "All competitions", f.comp || "all")}${comps.map((c) => opt(c, c, f.comp)).join("")}</select></label>
        <label><span>Status</span><select data-cm-cf="status">${opt("all", "Any status", f.status)}${Object.entries(STATUS).map(([k, v]) => opt(k, v.label, f.status)).join("")}</select></label>
        ${Object.values(f).some((v) => v && v !== "all") ? '<button class="cm-link" type="button" data-cm-cf-clear>Clear filters</button>' : ""}
      </div>
      ${grid}
      <ul class="cm-legend" aria-label="Event kinds">${Object.entries(KINDS).map(([k, t]) => `<li data-kind="${k}"><i></i>${t.label}</li>`).join("")}</ul>
    </div>
    <aside class="cm-day-panel cm-surface" aria-labelledby="cmDayTitle">
      ${sel ? eventDetail(sel, ages) : `
        <p class="cm-eyebrow">${ui.calDay === s.currentDate ? "Today" : ui.calDay < s.currentDate ? "Past" : inDays(ui.calDay)}</p>
        <h2 id="cmDayTitle">${fmtDate(ui.calDay, { weekday: true })}</h2>
        ${dayList.length ? `<ul class="cm-event-list">${dayList.map((e) => `<li><button type="button" class="cm-ev-row" data-cm-event="${e.id}">${kindMark(e)}<span><b>${esc(e.title)}</b><small>${esc(KINDS[kindOf(e)].label)}${e.start != null ? ` · ${fmtHour(e.start)}` : ""} · ${esc(involvement(s, e, ages).label)}</small></span>${statusChip(e.status)}</button></li>`).join("")}</ul>` : `<p class="cm-empty">Nothing on this calendar for the day.</p>`}
        ${ui.calDay === s.currentDate ? `<button class="cm-primary" type="button" data-cm-go="extras:training">Plan today</button>` : ""}
        ${tbc.length ? `<details class="cm-tbc"><summary>Not yet announced (${tbc.length})</summary><ul>${tbc.map((e) => `<li><button type="button" class="cm-ev-row" data-cm-event="${e.id}">${kindMark(e)}<span><b>${esc(e.title)}</b><small>${esc(e.source)}</small></span>${statusChip(e.status)}</button></li>`).join("")}</ul></details>` : ""}
        <p class="cm-muted">Fixtures come from the game's schedules and published BCCI dates. Anything not yet announced is marked, never guessed.</p>`}
    </aside>
  </div>`;
}
function agendaRow(e, ages) {
  return `<li><button type="button" class="cm-ev-row" data-cm-event="${e.id}">${kindMark(e)}<span><b>${esc(e.title)}</b><small>${esc(KINDS[kindOf(e)].label)}${e.competition ? ` · ${esc(e.competition)}` : ""}${e.venue ? ` · ${esc(e.venue.split(",")[0])}` : ""} · ${esc(involvement(store.save, e, ages).label)}</small></span>${statusChip(e.status)}</button></li>`;
}
function eventDetail(e, ages) {
  const inv = involvement(store.save, e, ages);
  const msg = e.action && e.action.kind === "message" ? messageById(e.action.id) : null;
  const invite = e.type === "social" && e.participation === "invited" && e.date === store.save.currentDate;
  return `
    <button class="cm-link" type="button" data-cm-event-close>${icon("chevL", 16)} ${fmtDate(ui.calDay, { weekday: true, noYear: true })}</button>
    <p class="cm-eyebrow">${esc(KINDS[kindOf(e)].label)}</p>
    <h2 id="cmDayTitle">${esc(e.title)}</h2>
    <p>${statusChip(e.status)} <span class="cm-tag">${esc(inv.label)}</span></p>
    <dl class="cm-facts cm-facts-stack">
      <div><dt>When</dt><dd>${e.date ? `${fmtDate(e.date, { weekday: true })}${e.endDate ? ` to ${fmtDate(e.endDate, { weekday: true })}` : ""}` : "Not announced"}${e.start != null ? ` · ${fmtHour(e.start)}` : ""}</dd></div>
      ${e.competition ? `<div><dt>Competition</dt><dd>${esc(e.competition)}${e.ageGroup ? ` · ${esc(e.ageGroup)}` : ""}${e.format ? ` · ${esc(FORMATS[e.format])}` : ""}</dd></div>` : ""}
      ${e.venue ? `<div><dt>Venue</dt><dd>${esc(e.venue)}</dd></div>` : ""}
      ${e.hours ? `<div><dt>Time it takes</dt><dd>${e.hours} hours${e.compulsory ? " · compulsory" : " · optional"}</dd></div>` : ""}
      <div><dt>Source</dt><dd>${esc(e.source)}</dd></div>
    </dl>
    <p class="cm-reader-body">${esc(e.description)}</p>
    ${msg && msg.delivered ? `<button class="cm-primary" type="button" data-cm-open-msg="${msg.id}">${msg.decision ? "Open the message" : "Respond in Inbox"}</button>` : ""}
    ${invite ? `<div class="cm-focus-actions"><button class="cm-primary" type="button" data-cm-invite="${e.id}:yes">Go</button><button class="cm-ghost" type="button" data-cm-invite="${e.id}:no">Not this time</button></div>` : ""}
    ${!inv.mine ? `<p class="cm-muted">You're browsing. Nothing here registers you or counts as selection.</p>` : ""}`;
}
const chunk = (arr, n) => arr.reduce((out, x, i) => { if (i % n === 0) out.push([]); out[out.length - 1].push(x); return out; }, []);
function calShift(dir) {
  const start = store.save.startDate;
  if (ui.calView === "month") {
    const [y, m] = ui.calMonth.split("-").map(Number);
    ui.calMonth = new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 7);
    ui.calDay = monthKey(store.save.currentDate) === ui.calMonth ? store.save.currentDate : `${ui.calMonth}-01`;
  } else {
    ui.calDay = addDays(ui.calDay, (ui.calView === "week" ? 7 : 42) * dir);
    ui.calMonth = monthKey(ui.calDay);
  }
  if (ui.calDay < start) { ui.calDay = start; ui.calMonth = monthKey(start); }
  ui.calEvent = null;
}

/* ==========================================================================
   Inbox: list and reading pane together
   ========================================================================== */
const ACTION_LABEL = { accept: "Accept", decline: "Decline", confirm: "Confirm availability", acknowledge: "Acknowledge", sign: "Review and sign" };
const DECISION_LABEL = { accept: "Accepted", decline: "Declined", confirm: "Availability confirmed", acknowledge: "Acknowledged", sign: "Signed" };
function renderInbox() {
  const all = store.delivered();
  const list = ui.inboxFilter === "all" ? all : all.filter((m) => m.category === ui.inboxFilter);
  if (!ui.inboxOpen && list[0] && matchMedia("(min-width: 901px)").matches) { ui.inboxOpen = list[0].id; store.markRead(list[0].id); renderTop(); }
  const open = ui.inboxOpen && messageById(ui.inboxOpen);
  const counts = Object.fromEntries(Object.keys(MESSAGE_CATEGORIES).map((k) => [k, all.filter((m) => m.category === k).length]));
  return `
  <div class="cm-inbox${open ? " is-reading" : ""}">
    <div class="cm-inbox-list-col cm-surface">
      <header class="cm-section-head"><h2>Inbox</h2><span class="cm-count">${store.unread()} unread</span></header>
      <label class="cm-filter"><span class="sr-only">Show</span>
        <select data-cm-filter>
          <option value="all">All messages (${all.length})</option>
          ${Object.entries(MESSAGE_CATEGORIES).map(([k, c]) => `<option value="${k}" ${ui.inboxFilter === k ? "selected" : ""}>${c.label} (${counts[k]})</option>`).join("")}
        </select>
      </label>
      ${list.length ? `<ul class="cm-inbox-list">${list.map((m) => `<li><button type="button" data-cm-open-msg="${m.id}" class="${m.read ? "" : "is-unread"}${open && open.id === m.id ? " is-open" : ""}" aria-current="${open && open.id === m.id}">
          <span class="cm-inbox-from">${m.read ? "" : '<i class="cm-dot" aria-label="Unread"></i>'}${esc(m.sender)}</span>
          <span class="cm-inbox-date">${fmtDate(m.arrives, { short: true, noYear: true })}</span>
          <b class="cm-inbox-subject">${m.important ? '<span class="cm-important">Important</span>' : ""}${esc(m.subject)}</b>
          <span class="cm-inbox-state">${m.decision ? DECISION_LABEL[m.decision] : m.actions.some((a) => a !== "acknowledge") ? `Reply by ${m.deadline ? fmtDate(m.deadline, { short: true, noYear: true }) : "–"}` : esc(MESSAGE_CATEGORIES[m.category].label)}</span>
        </button></li>`).join("")}</ul>`
      : `<p class="cm-empty">${esc(ui.inboxFilter === "all" ? "No messages yet." : MESSAGE_CATEGORIES[ui.inboxFilter].empty)}</p>`}
    </div>
    <article class="cm-reader cm-surface" aria-live="polite">${open ? readerHtml(open) : `<p class="cm-empty cm-reader-empty">Select a message to read it.</p>`}</article>
  </div>`;
}
function readerHtml(m) {
  const doc = m.document && store.save.documents.find((d) => d.id === m.document);
  const trialDoc = m.id === "msg-trial" && m.decision === "accept" && store.save.documents.find((d) => d.id === "doc-trial-2026");
  return `
    <button class="cm-link cm-reader-back" type="button" data-cm-close-msg>${icon("chevL", 16)} All messages</button>
    <p class="cm-eyebrow">${esc(MESSAGE_CATEGORIES[m.category].label)}</p>
    <h2>${esc(m.subject)}</h2>
    <p class="cm-reader-meta"><b>${esc(m.sender)}</b><span>Received ${fmtDate(m.arrives, { weekday: true })}</span>${m.deadline ? `<span>Reply by ${fmtDate(m.deadline, { weekday: true })}${m.blocking ? " · time stops on this day" : ""}</span>` : ""}</p>
    <p class="cm-reader-body">${esc(m.body)}</p>
    ${doc && !m.decision ? `<button class="cm-letter-chip" type="button" data-cm-doc="${doc.id}"><span class="cm-letter-chip-sheet" aria-hidden="true"></span><span><b>${esc(doc.title)}</b><small>Letter attached · ${esc(doc.ref)}</small></span></button>` : ""}
    ${m.decision
      ? `<p class="cm-decided"><span class="cm-status cm-status-confirmed">${DECISION_LABEL[m.decision]}</span> on ${fmtDate(m.decidedOn, { weekday: true })}</p>${doc ? `<button class="cm-ghost" type="button" data-cm-doc="${doc.id}">View signed letter</button>` : ""}${trialDoc ? `<div class="cm-followup"><p>Confirm your attendance in writing.</p><button class="${trialDoc.signature.status === "signed" ? "cm-ghost" : "cm-primary"}" type="button" data-cm-doc="${trialDoc.id}">${trialDoc.signature.status === "signed" ? "View confirmation" : "Open trial confirmation"}</button></div>` : ""}`
      : `<div class="cm-reader-actions">${m.actions.map((a, i) => `<button type="button" class="${i === 0 ? "cm-primary" : "cm-ghost"}" data-cm-decide="${a}" data-id="${m.id}">${ACTION_LABEL[a]}</button>`).join("")}</div>`}`;
}
function openMessage(id) {
  ui.inboxOpen = id;
  store.markRead(id);
  if (ui.section !== "inbox") go("inbox"); else { renderTop(); renderSection(); }
  const h = $(".cm-reader h2", appPage);
  if (h) { h.setAttribute("tabindex", "-1"); h.focus(); }
}
const DECLINE_COPY = {
  "msg-trial": ["Decline the trial?", "You won't attend this district trial, and you won't be considered from it. Other chances may come later."],
  "msg-availability": ["Tell the club you can't play?", "The club will pick the side without you for this fixture."],
  "msg-media": ["Turn down the interview?", "The paper will run the feature without you."]
};
async function decide(id, action) {
  const m = messageById(id);
  if (action === "sign") { openDocument(m.document); return; }
  if (action === "decline") {
    const [title, body] = DECLINE_COPY[id] || ["Decline?", "You can't change this answer later."];
    if (!await confirmOverlay({ title, body, yes: "Decline", no: "Go back", danger: true })) { refocus(`[data-cm-decide="decline"]`); return; }
  }
  store.decide(id, action);
  announce(`${DECISION_LABEL[action]}: ${m.subject}.`);
  renderTop(); renderSection();
  const t = $(".cm-reader .cm-decided", appPage);
  if (t) t.classList.add("is-new");
  $(".cm-reader h2", appPage)?.focus();
}
function respondInvite(id, yes) {
  const e = store.respondInvite(id, yes);
  if (!e) return;
  announce(yes ? `You're going: ${e.title}.` : `You said no to ${e.title}.`);
  renderTop(); renderSection();
}

/* ---------- confirmation overlay (consequential choices) ---------- */
let confirmDialog = null;
function confirmOverlay({ title, body, yes, no, danger }) {
  if (!confirmDialog) {
    confirmDialog = document.createElement("dialog");
    confirmDialog.className = "cm-overlay";
    confirmDialog.setAttribute("aria-labelledby", "cmConfirmTitle");
    document.body.append(confirmDialog);
  }
  confirmDialog.innerHTML = `<div class="cm-overlay-box">
    <h2 id="cmConfirmTitle">${esc(title)}</h2>
    <p>${esc(body)}</p>
    <footer class="cm-overlay-foot"><button class="cm-ghost" type="button" data-no>${esc(no)}</button><button class="${danger ? "cm-danger" : "cm-primary"}" type="button" data-yes>${esc(yes)}</button></footer></div>`;
  return new Promise((resolve) => {
    let answer = false;
    confirmDialog.querySelector("[data-no]").addEventListener("click", () => confirmDialog.close());
    confirmDialog.querySelector("[data-yes]").addEventListener("click", () => { answer = true; confirmDialog.close(); });
    confirmDialog.addEventListener("close", () => resolve(answer), { once: true });
    confirmDialog.showModal();
    confirmDialog.querySelector("[data-no]").focus();
  });
}

/* ---------- injury: a short, calm notice ---------- */
async function showInjury(inj) {
  await confirmOverlay({
    title: `Injury: ${inj.name}`,
    body: `${inj.context} The physio thinks ${inj.range[0]}–${inj.range[1]} days. Assessment is tomorrow; rehab sessions are in your calendar and training is limited until you're cleared.`,
    yes: "See the plan", no: "Close"
  }).then((yes) => { if (yes) go("player"); });
}

/* ==========================================================================
   The letter: an object on a desk. Arrives in an envelope the first time,
   slides out and unfolds; SIGN writes the player's name in ink, then the
   SIGNED stamp lands. Data stays in the document record; this is only how
   it looks.
   ========================================================================== */
let docDialog = null;
const DOC_KIND = { registration: "Registration, not a playing contract", "trial-confirmation": "Trial attendance, not selection", "ipl-agreement": "Player agreement", "central-notification": "Central contract notification" };
function sealSvg(issuer) {
  const word = issuer.replace(/\(.*?\)/g, "").replace(/·.*$/, "").trim().toUpperCase().slice(0, 28);
  return `<svg class="cm-seal" viewBox="0 0 100 100" aria-hidden="true"><defs><path id="cmSealArc" d="M50 50 m-36 0 a36 36 0 1 1 72 0 a36 36 0 1 1 -72 0"/></defs>
    <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" stroke-width="1.5"/>
    <text font-size="9.5" font-weight="700" letter-spacing="1.5" fill="currentColor"><textPath href="#cmSealArc">${esc(word)} · 2026–27 ·</textPath></text>
    <text x="50" y="57" text-anchor="middle" font-size="20" font-weight="800" fill="currentColor">${esc(initials(word))}</text></svg>`;
}
function openDocument(docId) {
  const doc = store.save.documents.find((d) => d.id === docId);
  if (!doc) return;
  const arriving = !doc.opened && !reduceMotion();
  store.openDocument(doc.id);
  if (!docDialog) {
    docDialog = document.createElement("dialog");
    docDialog.className = "cm-desk";
    docDialog.setAttribute("aria-labelledby", "cmDocTitle");
    document.body.append(docDialog);
    docDialog.addEventListener("close", () => { if (store.save && !appPage.hidden) { renderTop(); renderSection(); refocus(docDialog.dataset.from); } });
  }
  if (!docDialog.open) docDialog.dataset.from = triggerKey(document.activeElement) || "";
  const p = store.save.profile;
  const signed = doc.signature.status === "signed";
  const recipient = doc.recipient || [doc.playerName, regionById(p.homeRegion).name];
  const signatory = doc.signatory && doc.signatory.name ? doc.signatory : { name: "Secretary", designation: doc.issuer };
  docDialog.innerHTML = `
    <div class="cm-desk-stage${arriving ? " is-arriving" : ""}">
      ${arriving ? `<div class="cm-envelope" aria-hidden="true"><div class="cm-env-back"></div><div class="cm-env-front"><span>${esc(doc.playerName)}</span><small>${esc(doc.ref || "")}</small></div><div class="cm-env-flap"></div></div>` : ""}
      <article class="cm-letter${signed ? " is-signed" : ""}">
        <header class="cm-lh">
          ${sealSvg(doc.issuer)}
          <div class="cm-lh-org"><p>${esc(doc.issuer.replace(/ \(placeholder\)/, ""))}</p><small>${DOC_KIND[doc.type] || "Official correspondence"}</small></div>
          <dl class="cm-lh-ref"><div><dt>Ref</dt><dd>${esc(doc.ref || doc.id.toUpperCase())}</dd></div><div><dt>Date</dt><dd>${fmtDate(doc.issueDate)}</dd></div></dl>
        </header>
        <address class="cm-letter-to">${recipient.map((l) => esc(l)).join("<br>")}</address>
        <p class="cm-letter-subject"><b>Subject:</b> ${esc(doc.subject || doc.title)}</p>
        <h2 id="cmDocTitle" class="cm-letter-title">${esc(doc.title)}</h2>
        <p>Dear ${esc(doc.playerName.split(/\s+/)[0])},</p>
        <p>Please read the statements below. Signing confirms you agree with each of them.</p>
        <ol class="cm-letter-clauses">${doc.clauses.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
        <div class="cm-letter-id">
          <dl class="cm-letter-fields">
            <div><dt>Player</dt><dd>${esc(doc.playerName)}</dd></div>
            <div><dt>Date of birth</dt><dd>${esc(fmtDate(p.dob))}</dd></div>
            <div><dt>Home region</dt><dd>${esc(regionById(p.homeRegion).name)}</dd></div>
          </dl>
          <span class="cm-letter-insignia" aria-hidden="true">${crest("stamp", { decorative: true, title: false })}</span>
        </div>
        <div class="cm-letter-signs">
          <div class="cm-sig">
            <svg class="cm-sig-ink" viewBox="0 0 360 72" aria-hidden="true"><defs><clipPath id="cmSigClip"><rect data-cm-reveal x="0" y="0" width="${signed ? 360 : 0}" height="72"/></clipPath></defs>
              <text x="6" y="52" clip-path="url(#cmSigClip)" ${doc.playerName.length > 16 ? 'textLength="345" lengthAdjust="spacingAndGlyphs"' : ""}>${esc(doc.playerName)}</text>
              <circle data-cm-nib r="0" cx="0" cy="48"/></svg>
            <span class="cm-sig-line"></span>
            <span class="cm-sig-label">Signature of player${signed ? "" : `<span class="sr-only">: not signed yet</span>`}</span>
          </div>
          <div class="cm-sig cm-sig-issuer">
            <p class="cm-sig-for">For ${esc(doc.issuer.replace(/ \(placeholder\)/, "").replace(/ ·.*$/, ""))}</p>
            <span class="cm-sig-line"></span>
            <span class="cm-sig-label">${esc(signatory.name)}${signatory.designation ? `, ${esc(signatory.designation)}` : ""}</span>
          </div>
        </div>
        <div class="cm-stamp" aria-hidden="true"${signed ? "" : " hidden"}>Signed<small>${signed ? fmtDate(doc.signature.signedOn) : ""}</small></div>
        <p class="cm-letter-foot">In-game document. Placeholder association details; not a real form.</p>
      </article>
    </div>
    <footer class="cm-desk-bar">
      <p class="cm-doc-status" aria-live="polite">${signed ? statusLine(doc) : `Unsigned · ${esc(doc.title)}`}</p>
      <div class="cm-desk-actions">
        <button class="cm-ghost" type="button" data-cm-doc-close>${signed ? "Close" : "Not now"}</button>
        ${signed ? "" : `<button class="cm-primary cm-sign-btn" type="button" data-cm-sign>Sign</button>`}
      </div>
    </footer>`;
  docDialog.querySelector("[data-cm-doc-close]").addEventListener("click", () => docDialog.close());
  const signBtn = docDialog.querySelector("[data-cm-sign]");
  if (signBtn) signBtn.addEventListener("click", () => signLetter(doc, signBtn));
  if (!docDialog.open) docDialog.showModal();
  docDialog.querySelector(".cm-desk-stage").scrollTop = 0;
  (signBtn || docDialog.querySelector("[data-cm-doc-close]")).focus();
}
function signLetter(doc, signBtn) {
  signBtn.disabled = true;
  const letter = docDialog.querySelector(".cm-letter");
  const sig = letter.querySelector(".cm-sig");
  sig.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" });
  const rect = letter.querySelector("[data-cm-reveal]"), nib = letter.querySelector("[data-cm-nib]");
  const text = letter.querySelector(".cm-sig-ink text");
  let w = 345;
  try { w = Math.min(354, text.getComputedTextLength() + 14); } catch (_) { /* keep the default */ }
  const finish = () => {
    rect.setAttribute("width", "360");
    nib.setAttribute("r", "0");
    store.signDocument(doc.id);
    const saved = store.save.documents.find((d) => d.id === doc.id);
    letter.classList.add("is-signed");
    const stamp = letter.querySelector(".cm-stamp");
    stamp.querySelector("small").textContent = fmtDate(saved.signature.signedOn);
    stamp.hidden = false;
    if (!reduceMotion()) stamp.classList.add("is-landing");
    docDialog.querySelector(".cm-doc-status").innerHTML = statusLine(saved);
    signBtn.remove();
    const close = docDialog.querySelector("[data-cm-doc-close]");
    close.textContent = "Done"; close.className = "cm-primary"; close.focus();
  };
  if (reduceMotion()) { finish(); return; }
  const dur = 1500;
  let t0 = null;
  nib.setAttribute("r", "3");
  const step = (t) => {
    if (t0 === null) t0 = t;
    const k = Math.min(1, (t - t0) / dur);
    const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const x = 6 + (w - 6) * e;
    rect.setAttribute("width", String(x));
    nib.setAttribute("cx", String(x));
    nib.setAttribute("cy", String(46 - Math.sin(k * 40) * 8));
    if (k < 1) requestAnimationFrame(step); else setTimeout(finish, 120);
  };
  setTimeout(() => requestAnimationFrame(step), 250);
}
const statusLine = (doc) => `<span class="cm-status cm-status-confirmed">Signed</span> ${fmtDate(doc.signature.signedOn, { weekday: true })} · Received by ${esc(doc.issuer.replace(/ \(placeholder\)/, ""))} · Kept in Career › Documents`;

/* ==========================================================================
   PHONE: exactly three apps. Messages, World Social, Music.
   ========================================================================== */
const APPS = [["messages", "Messages"], ["social", "World Social"], ["music", "Music"]];
const APP_ICON = {
  messages: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#1f8a58"/><path d="M9 12h22v13H17l-6 5v-5H9z" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/><path d="M14 17h12M14 21h8" stroke="#c8f0dc" stroke-width="2" stroke-linecap="round"/></svg>',
  social: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#2c5fc4"/><circle cx="20" cy="20" r="10" fill="none" stroke="#ffffff" stroke-width="2.4"/><path d="M10 20h20M20 10c4 4 4 16 0 20M20 10c-4 4-4 16 0 20" fill="none" stroke="#ffffff" stroke-width="1.8"/></svg>',
  music: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#16243f"/><circle cx="20" cy="20" r="11" fill="none" stroke="#e8b64c" stroke-width="2"/><circle cx="20" cy="20" r="3.5" fill="#e8b64c"/><path d="M20 9a11 11 0 0 1 11 11" fill="none" stroke="#c8f0dc" stroke-width="2" stroke-linecap="round"/></svg>'
};
let phoneDialog = null;
const phone = { app: "home", chat: null, socialTab: "feed", draft: "" };
let music = null;
function musicPlayer() {
  if (!music) {
    music = createMusicPlayer({
      getPrefs: () => store.save.music,
      setPrefs: (p) => store.setMusic(p),
      onChange: musicChanged
    });
  }
  return music;
}
let musicKey = "";
function musicChanged(st) {
  renderMini();
  if (!phoneDialog || !phoneDialog.open || phone.app !== "music") return;
  const key = `${st.playing}|${st.playlist}|${st.track ? st.track.id : ""}|${st.volume}`;
  const bar = phoneDialog.querySelector(".cm-mu-progress");
  if (bar) bar.style.setProperty("--p", st.duration ? `${(st.position / st.duration) * 100}%` : "0%");
  const time = phoneDialog.querySelector(".cm-mu-time");
  if (time) time.textContent = `${mmss(st.position)} / ${mmss(st.duration)}`;
  if (key !== musicKey) { musicKey = key; renderPhone(true); }
}
const mmss = (t) => `${Math.floor((t || 0) / 60)}:${String(Math.floor((t || 0) % 60)).padStart(2, "0")}`;
function renderMini() {
  const b = $("[data-cm-music]", appPage);
  if (!b) return;
  const st = music ? music.state() : null;
  b.hidden = !(st && st.playing);
  if (st && st.track) b.innerHTML = `${icon("music", 16)}<span><b>${esc(st.track.title)}</b><small>${esc(st.track.artist)}</small></span>`;
  if (st && st.track) b.setAttribute("aria-label", `Now playing: ${st.track.title}. Open Music`);
}

function openPhone(app = "home") {
  if (!store.save) return;
  phone.app = app;
  if (!phoneDialog) {
    phoneDialog = document.createElement("dialog");
    phoneDialog.className = "cm-phone-dialog";
    phoneDialog.setAttribute("aria-label", "Phone");
    document.body.append(phoneDialog);
    phoneDialog.addEventListener("click", (e) => { if (e.target === phoneDialog) phoneDialog.close(); });
    phoneDialog.addEventListener("close", () => {
      if (appPage.hidden || phoneDialog.dataset.leaving) { delete phoneDialog.dataset.leaving; return; }
      renderTop(); renderSection();
      refocus(phoneDialog.dataset.from);
    });
  }
  if (!phoneDialog.open) phoneDialog.dataset.from = triggerKey(document.activeElement) || "[data-cm-phone]";
  renderPhone();
  if (!phoneDialog.open) phoneDialog.showModal();
  phoneDialog.querySelector("[data-phone-focus]")?.focus();
}
function phoneHome() {
  const s = store.save;
  const notes = [
    ...s.chats.filter((c) => c.unread).map((c) => ({ app: "messages", chat: c.id, from: store.contacts[c.id].name, text: c.lines[c.lines.length - 1].text })),
    ...store.delivered().filter((m) => !m.read).slice(0, 4).map((m) => ({ msg: m.id, from: m.sender, text: m.subject, sign: m.document && !m.decision }))
  ];
  const badge = { messages: store.unreadChats(), social: 0, music: 0 };
  return `
    <p class="cm-ph-clock">${CLOCK}</p>
    <p class="cm-ph-date">${fmtDate(s.currentDate, { weekday: true, noYear: true })}</p>
    ${notes.length ? `<ul class="cm-ph-notes">${notes.map((n) => `<li><button type="button" ${n.msg ? `data-ph-msg="${n.msg}"` : `data-ph-chat="${n.chat}"`}><small>${esc(n.from)}${n.msg ? " · Inbox" : " · Messages"}</small><b>${esc(n.text)}</b>${n.sign ? "<em>Letter to sign</em>" : ""}</button></li>`).join("")}</ul>` : `<p class="cm-ph-empty">No new notifications.</p>`}
    <nav class="cm-ph-apps" aria-label="Apps">${APPS.map(([id, label], i) => `<button type="button" data-ph-app="${id}" ${i === 0 ? "data-phone-focus" : ""}><span class="cm-app-icon">${APP_ICON[id]}${badge[id] ? `<i class="cm-app-badge">${badge[id]}</i>` : ""}</span><span>${label}</span></button>`).join("")}</nav>`;
}
function phoneMessages() {
  const s = store.save;
  if (!phone.chat) {
    return `<ul class="cm-chat-list">${s.chats.map((c, i) => { const last = c.lines[c.lines.length - 1]; const who = store.contacts[c.id]; return `<li><button type="button" data-ph-chat="${c.id}" ${i === 0 ? "data-phone-focus" : ""}>
      <span class="cm-chat-mark" aria-hidden="true">${esc(initials(who.name))}</span>
      <span class="cm-chat-main"><b>${esc(who.name)}</b><small>${last.from === "me" ? "You: " : ""}${esc(last.text)}</small></span>
      <span class="cm-chat-side"><small>${fmtDate(last.date, { short: true, noYear: true })}</small>${c.unread ? `<i class="cm-app-badge">${c.unread}</i>` : ""}</span>
    </button></li>`; }).join("")}</ul>`;
  }
  const c = s.chats.find((x) => x.id === phone.chat);
  const who = store.contacts[c.id];
  const lastMine = c.lines.map((l, i) => (l.from === "me" ? i : -1)).filter((i) => i >= 0).pop();
  return `
    <div class="cm-thread-head"><span class="cm-chat-mark" aria-hidden="true">${esc(initials(who.name))}</span><span><b>${esc(who.name)}</b><small>${esc(who.role)}</small></span></div>
    <ol class="cm-thread" aria-label="Conversation with ${esc(who.name)}">${c.lines.map((l, i) => `<li class="cm-bubble is-${l.from}"><p>${esc(l.text)}</p>${l.link ? `<button class="cm-bubble-link" type="button" data-ph-link='${esc(JSON.stringify(l.link))}'>${esc(l.link.label)}</button>` : ""}<small>${fmtDate(l.date, { short: true, noYear: true })} · ${l.time}${i === lastMine ? " · Read" : ""}</small></li>`).join("")}</ol>
    ${(c.replies || []).length ? `<div class="cm-replies" role="group" aria-label="Reply">${c.replies.map((r, i) => `<button type="button" class="cm-ghost" data-ph-reply="${r.id}" ${i === 0 ? "data-phone-focus" : ""}>${esc(r.label)}</button>`).join("")}</div>` : `<p class="cm-ph-empty">Nothing to reply to right now.</p>`}`;
}
function socialHtml(where = "phone") {
  const s = store.save, p = s.profile;
  const tab = phone.socialTab;
  const tabs = [["feed", "Feed"], ["trending", "Trending"], ["profile", "Profile"], ["alerts", "Notifications"]];
  const feed = buildFeed(s, { delivered: store.delivered() }).filter((x) => x.category !== "career" || x.own);
  const mine = s.social.posts;
  const composer = `<form class="cm-composer" data-ph-post>
      <label for="cmPostText-${where}" class="sr-only">Write a post</label>
      <textarea id="cmPostText-${where}" rows="2" maxlength="200" placeholder="What's happening at the ground?">${esc(phone.draft)}</textarea>
      <div><small class="cm-muted">Posting raises your profile, and the attention that comes with it.</small><button class="cm-primary" type="submit">Post</button></div>
    </form>`;
  let body = "";
  if (tab === "feed") body = composer + (feed.length ? `<ul class="cm-sp-list">${feed.map((x) => socialPost(x)).join("")}</ul>` : `<p class="cm-ph-empty">Your feed is quiet.</p>`);
  if (tab === "trending") body = `<ol class="cm-trends">${trending(s).map((t, i) => `<li><span>${i + 1}</span><b>${esc(t.tag)}</b><small>${esc(t.note)}</small></li>`).join("")}</ol><p class="cm-muted">Trending follows what's on in the cricket calendar.</p>`;
  if (tab === "profile") body = `<div class="cm-sp-profile"><span class="cm-sp-mark">${crest("social", { decorative: true, title: false })}</span><div><b>${esc(p.name)}</b><small>${esc(s.social.handle)}</small></div>
      <dl class="cm-facts"><div><dt>Followers</dt><dd>${s.social.followers}</dd></div><div><dt>Posts</dt><dd>${mine.length}</dd></div></dl></div>${composer}
      ${mine.length ? `<ul class="cm-sp-list">${mine.map((x) => socialPost({ id: x.id, author: { name: p.name, handle: s.social.handle, self: true }, text: x.text, date: x.date, time: x.time, own: true, type: "player", engagement: { likes: x.likes, replies: x.replies, reposts: x.reposts } })).join("")}</ul>` : `<p class="cm-ph-empty">You haven't posted yet.</p>`}`;
  if (tab === "alerts") {
    const notes = mine.filter((x) => x.likes).map((x) => `<li><b>${x.likes} people</b> liked your post: “${esc(x.text.slice(0, 60))}${x.text.length > 60 ? "…" : ""}”<small>${fmtDate(x.date, { short: true, noYear: true })}</small></li>`);
    body = notes.length ? `<ul class="cm-sp-alerts">${notes.join("")}</ul>` : `<p class="cm-ph-empty">No notifications yet. Likes, replies and mentions show up here.</p>`;
  }
  return `<div class="cm-sp" data-where="${where}">
    <div class="cm-sp-tabs" role="tablist" aria-label="World Social">${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${tab === id}" data-ph-stab="${id}" ${tab === id ? "data-phone-focus" : ""}>${label}</button>`).join("")}</div>
    <div class="cm-sp-body">${body}</div></div>`;
}
function socialPost(x) {
  const s = store.save;
  const liked = !!(s.social.likes || {})[x.id];
  const mark = x.author.self ? `<span class="cm-post-mark is-self">${crest("social", { decorative: true, title: false })}</span>` : `<span class="cm-post-mark" aria-hidden="true">${esc(x.author.mark || initials(x.author.name))}</span>`;
  const e = x.engagement || { likes: 0, replies: 0, reposts: 0 };
  return `<li class="cm-sp-post">${mark}<div>
    <p class="cm-post-head"><b>${esc(x.author.name)}</b>${x.author.verified ? `<span class="cm-verified" title="Verified account">${icon("verified", 13)}<span class="sr-only">Verified</span></span>` : ""}<span class="cm-post-handle">${esc(x.author.handle)} · ${relativeTime(x, s.currentDate)}</span></p>
    <p class="cm-post-text">${richText(x.text)}</p>
    <p class="cm-sp-actions">
      <button type="button" data-ph-replyto="${esc(x.author.handle)}" aria-label="Reply to ${esc(x.author.name)}">${icon("reply", 15)}${compact(e.replies)}</button>
      ${x.own ? `<span>${icon("repost", 15)}${compact(e.reposts)}</span>` : `<button type="button" data-ph-repost="${x.id}" aria-label="Repost">${icon("repost", 15)}${compact(e.reposts)}</button>`}
      <button type="button" data-ph-like="${x.id}" aria-pressed="${liked}" aria-label="Like">${icon("like", 15)}${compact(e.likes + (liked ? 1 : 0))}</button>
    </p></div></li>`;
}
function phoneMusic() {
  const st = musicPlayer().state();
  const t = st.track;
  musicKey = `${st.playing}|${st.playlist}|${t ? t.id : ""}|${st.volume}`;
  return `
    <div class="cm-mu-now">
      <span class="cm-mu-disc${st.playing ? " is-spinning" : ""}" aria-hidden="true"></span>
      <p class="cm-eyebrow">${st.playing ? "Now playing" : "Paused"} · ${esc(PLAYLISTS.find((p) => p.id === st.playlist).label)}</p>
      <h3>${esc(t ? t.title : "Loading…")}</h3>
      <p class="cm-muted">${esc(t ? t.artist : "")}${t && t.licence ? ` · ${esc(t.licence)}` : t ? ` · ${esc(t.album)}` : ""}</p>
      <span class="cm-mu-progress" style="--p:${st.duration ? (st.position / st.duration) * 100 : 0}%" aria-hidden="true"></span>
      <p class="cm-mu-time">${mmss(st.position)} / ${mmss(st.duration)}</p>
      <div class="cm-mu-controls">
        <button type="button" class="cm-icon-btn" data-ph-mu="prev" aria-label="Previous track">${icon("prev")}</button>
        <button type="button" class="cm-mu-play" data-ph-mu="toggle" data-phone-focus aria-label="${st.playing ? "Pause" : "Play"}">${icon(st.playing ? "pause" : "play", 24)}</button>
        <button type="button" class="cm-icon-btn" data-ph-mu="next" aria-label="Next track">${icon("next")}</button>
      </div>
      <label class="cm-mu-vol"><span>Volume</span><input type="range" min="0" max="1" step="0.05" value="${st.volume}" data-ph-vol></label>
    </div>
    <div class="cm-mu-lists" role="radiogroup" aria-label="Playlists">${PLAYLISTS.map((p) => `<label><input type="radio" name="cmPlaylist" value="${p.id}" ${p.id === st.playlist ? "checked" : ""}><span>${p.label}</span></label>`).join("")}</div>
    <ol class="cm-mu-tracks">${st.list.map((x, i) => `<li class="${t && x.id === t.id ? "is-current" : ""}"><span>${i + 1}</span><b>${esc(x.title)}</b><small>${esc(x.artist)}</small></li>`).join("")}</ol>
    <p class="cm-muted cm-mu-credit">The game's own soundtrack, plus music by Scott Buckley (CC BY 4.0). Your choices are saved with this career.</p>`;
}
function renderPhone(keepFocus) {
  const s = store.save;
  const focusKey = keepFocus ? triggerKey(document.activeElement) : null;
  const title = phone.app === "home" ? "" : APPS.find(([id]) => id === phone.app)[1];
  let body = phone.app === "home" ? phoneHome() : phone.app === "messages" ? phoneMessages() : phone.app === "social" ? socialHtml("phone") : phoneMusic();
  phoneDialog.innerHTML = `
    <div class="cm-ph" data-app="${phone.app}">
      <div class="cm-ph-status"><span>${CLOCK}</span><span>${fmtDate(s.currentDate, { weekday: true, noYear: true })}</span></div>
      <header class="cm-ph-head">
        ${phone.app === "home" ? `<h2 class="sr-only">Phone</h2>` : `<button class="cm-ph-back" type="button" data-ph-back aria-label="${phone.app === "messages" && phone.chat ? "All chats" : "Home screen"}">${icon("back", 18)}</button><h2>${esc(title)}</h2>`}
        <button class="cm-ph-close" type="button" data-ph-close aria-label="Put the phone away">Close</button>
      </header>
      <div class="cm-ph-body">${body}</div>
    </div>`;
  bindPhone();
  if (focusKey) phoneDialog.querySelector(focusKey)?.focus();
}
function bindPhone() {
  const d = phoneDialog;
  const on = (sel, fn) => d.querySelectorAll(sel).forEach((b) => b.addEventListener("click", () => fn(b)));
  const rerender = (focusSel) => { renderPhone(); (focusSel ? d.querySelector(focusSel) : d.querySelector("[data-phone-focus]"))?.focus(); };
  on("[data-ph-close]", () => d.close());
  on("[data-ph-back]", () => { if (phone.app === "messages" && phone.chat) phone.chat = null; else phone.app = "home"; rerender(); });
  on("[data-ph-app]", (b) => { phone.app = b.dataset.phApp; phone.chat = null; rerender(); });
  on("[data-ph-chat]", (b) => { phone.app = "messages"; phone.chat = b.dataset.phChat; store.readChat(phone.chat); renderTop(); rerender(); });
  on("[data-ph-reply]", (b) => { store.chatReply(phone.chat, b.dataset.phReply); rerender(".cm-bubble:last-child"); announce("Sent."); });
  on("[data-ph-link]", (b) => { d.dataset.leaving = "1"; d.close(); followTarget(JSON.parse(b.dataset.phLink)); });
  on("[data-ph-msg]", (b) => {
    const m = messageById(b.dataset.phMsg);
    d.dataset.leaving = "1"; d.close();
    if (m.document && !m.decision) { store.markRead(m.id); renderTop(); openDocument(m.document); return; }
    openMessage(m.id);
  });
  bindSocial(d, () => rerender());
  on("[data-ph-mu]", (b) => { const p = musicPlayer(); ({ prev: p.prev, next: p.next, toggle: p.toggle })[b.dataset.phMu](); });
  const vol = d.querySelector("[data-ph-vol]");
  if (vol) vol.addEventListener("input", () => musicPlayer().setVolume(Number(vol.value)));
  d.querySelectorAll("input[name=cmPlaylist]").forEach((r) => r.addEventListener("change", () => { musicPlayer().setPlaylist(r.value); d.querySelector(`input[name=cmPlaylist][value=${r.value}]`)?.focus(); }));
  if (phone.app === "music") musicPlayer().ready().then(() => { if (d.open && phone.app === "music" && !d.querySelector(".cm-mu-tracks li")) renderPhone(true); });
}
/* World Social controls work the same in the phone and in Extras */
function bindSocial(root, rerender) {
  root.querySelectorAll("[data-ph-stab]").forEach((b) => b.addEventListener("click", () => { phone.socialTab = b.dataset.phStab; rerender(); root.querySelector(`[data-ph-stab="${phone.socialTab}"]`)?.focus(); }));
  root.querySelectorAll("[data-ph-like]").forEach((b) => b.addEventListener("click", () => { store.like(b.dataset.phLike); rerender(); root.querySelector(`[data-ph-like="${b.dataset.phLike}"]`)?.focus(); }));
  root.querySelectorAll("[data-ph-replyto]").forEach((b) => b.addEventListener("click", () => { phone.draft = `${b.dataset.phReplyto} `; phone.socialTab = phone.socialTab === "profile" ? "profile" : "feed"; rerender(); const t = root.querySelector(".cm-composer textarea"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }));
  root.querySelectorAll("[data-ph-repost]").forEach((b) => b.addEventListener("click", () => {
    const post = buildFeed(store.save, { delivered: store.delivered() }).find((x) => x.id === b.dataset.phRepost);
    if (!post) return;
    store.post(`Repost ${post.author.handle}: ${post.text}`.slice(0, 200));
    announce("Reposted.");
    rerender();
  }));
  root.querySelectorAll("[data-ph-post]").forEach((f) => f.addEventListener("input", (e) => { phone.draft = e.target.value; }));
  root.querySelectorAll("[data-ph-post]").forEach((f) => f.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = f.querySelector("textarea");
    if (!t.value.trim()) { t.focus(); return; }
    store.post(t.value); phone.draft = "";
    announce("Posted to World Social.");
    rerender();
  }));
}

/* ==========================================================================
   MY PLAYER: insignia, condition, attributes, injuries, statistics, timeline
   ========================================================================== */
function renderPlayer() {
  const s = store.save, p = s.profile, st = s.statistics;
  const sg = signals(s);
  const tabs = { batting: ["Matches", "Innings", "Runs", "Balls", "Highest", "50s", "100s", "4s", "6s"], bowling: ["Matches", "Overs", "Maidens", "Runs", "Wickets", "Best"], fielding: ["Catches", "Stumpings", "Run-outs"] };
  const vals = { batting: [st.batting.matches, st.batting.innings, st.batting.runs, st.batting.balls, st.batting.highest ?? "–", st.batting.fifties, st.batting.hundreds, st.batting.fours, st.batting.sixes], bowling: [st.bowling.matches, st.bowling.overs, st.bowling.maidens, st.bowling.runs, st.bowling.wickets, st.bowling.best ?? "–"], fielding: [st.fielding.catches, st.fielding.stumpings, st.fielding.runOuts] };
  const timeline = [...s.history.milestones.map((m) => ({ date: m.date, text: m.text })), ...s.history.decisions.map((d) => ({ date: d.date, text: `${DECISION_LABEL[d.decision]}: ${d.message}` }))].sort((a, b) => (a.date < b.date ? -1 : 1));
  const at = s.attributes;
  const inj = s.injury && s.injury.stage !== "cleared" ? s.injury : null;
  const groups = skillGroups(p).map(([label, key, list]) => {
    const bucket = key === "keeping" ? at.keeping : key === "universal" ? at.universal : at.primary;
    return `<section class="cm-attr-group"><h3>${esc(label)}</h3><ul>${list.map(([k, name]) => `<li><span>${esc(name)}</span><span class="cm-attr-bar" aria-hidden="true"><i style="width:${bucket[k]}%"></i></span><b>${rating(bucket[k])}</b></li>`).join("")}</ul></section>`;
  }).join("");
  return `
  <div class="cm-player">
    <aside class="cm-player-card">
      <figure class="cm-player-portrait">
        <img data-cm-portrait="full" alt="${esc(p.name)} in club practice kit" hidden>
        <span class="cm-player-number" aria-hidden="true">${p.shirtPreference || ""}</span>
        <figcaption>Club practice kit</figcaption>
      </figure>
      <h2>${esc(p.name)}</h2>
      <p class="cm-player-role">${esc(roleLine(p))}</p>
      <p class="cm-eyebrow">${esc(s.careerStatus)}</p>
      <dl class="cm-facts cm-facts-stack">
        <div><dt>Age</dt><dd>${store.age} · born ${fmtDate(p.dob)}</dd></div>
        <div><dt>Age groups</dt><dd>${esc(store.ageGroups().join(", "))} · ${store.season.label}</dd></div>
        <div><dt>Home</dt><dd>${esc(regionById(p.homeRegion).name)}${p.hometown ? ` · ${esc(p.hometown)}` : ""}</dd></div>
        <div><dt>Pathway</dt><dd>${esc(p.association || p.pathway.label)} <small>(provisional)</small></dd></div>
        ${p.shirtPreference ? `<div><dt>Number</dt><dd>${p.shirtPreference} (preference)</dd></div>` : ""}
        <div><dt>Availability</dt><dd>${inj ? `Injured · ${esc(STAGE_LABEL[inj.stage])}` : "Available"}</dd></div>
      </dl>
    </aside>
    <div class="cm-player-info">
      <div class="cm-two">
        <section class="cm-surface" aria-labelledby="cmCond">
          <header class="cm-panel-head"><h2 id="cmCond">Condition</h2><span class="cm-count">${fmtDate(s.currentDate, { short: true, noYear: true })}</span></header>
          ${meter("Readiness", sg.readiness)}${meter("Freshness", sg.freshness)}${meter("Mood", sg.mood, sg.moodWord)}
          <dl class="cm-facts">
            <div><dt>Sleep</dt><dd>${esc(sg.sleepWord)}</dd></div>
            <div><dt>Family and friends</dt><dd>${esc(sg.relationships)}</dd></div>
            <div><dt>Workload</dt><dd>${esc(sg.load.band)} <small>· 7 days ${sg.load.acute} · weekly avg ${sg.load.chronic}</small></dd></div>
          </dl>
          <p class="cm-muted">Rest, sleep and time with people all count. Big jumps in workload raise injury risk; they never make an injury certain.</p>
        </section>
        <section class="cm-surface" aria-labelledby="cmInj">
          <header class="cm-panel-head"><h2 id="cmInj">Fitness and injuries</h2></header>
          ${inj ? `<div class="cm-inj-now"><p class="cm-eyebrow">${esc(inj.severity)} · ${esc(STAGE_LABEL[inj.stage])}</p><b>${esc(inj.name)}</b>
            <ol class="cm-inj-stages">${["assessment", "rest", "rehab", "return", "cleared"].map((k) => `<li class="${k === inj.stage ? "is-current" : ""}" ${k === inj.stage ? 'aria-current="step"' : ""}>${STAGE_LABEL[k]}</li>`).join("")}</ol>
            <p class="cm-muted">Expected back around ${fmtDate(inj.clearOn, { weekday: true })}. Estimates can change.</p></div>` : `<p class="cm-ctx-big">Fit and available</p>`}
          ${s.injuries.length ? `<ul class="cm-history">${s.injuries.map((i) => `<li><span>${fmtDate(i.date, { short: true })}</span><b>${esc(i.name)}</b><span class="cm-muted">${esc(i.severity)} · ${i.estimate} days</span></li>`).join("")}</ul>` : `<p class="cm-muted">No injuries so far.</p>`}
        </section>
      </div>
      <section class="cm-surface" aria-labelledby="cmAttrs">
        <header class="cm-panel-head"><h2 id="cmAttrs">Skills</h2><span class="cm-count">${esc(secondaryLabel(p))}: ${rating(at.secondary)}</span></header>
        <div class="cm-attrs">${groups}</div>
        <p class="cm-muted">Your own role improves with training and matches; gains get smaller as you get better. The other discipline moves slowly on its own.</p>
      </section>
      <section class="cm-surface" aria-labelledby="cmStatsTitle">
        <header class="cm-panel-head"><h2 id="cmStatsTitle">Statistics</h2>
          <div class="cm-tabs" role="tablist" aria-label="Statistics">${Object.keys(tabs).map((k) => `<button type="button" role="tab" aria-selected="${ui.statsTab === k}" data-cm-stats="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join("")}</div>
        </header>
        <div role="tabpanel"><table class="cm-stats"><thead><tr>${tabs[ui.statsTab].map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody><tr>${vals[ui.statsTab].map((v) => `<td>${v}</td>`).join("")}</tr></tbody></table>
        <p class="cm-muted">All formats. Numbers start at zero; matches arrive in a later update.</p></div>
      </section>
      <section class="cm-surface" aria-labelledby="cmTimeline">
        <header class="cm-panel-head"><h2 id="cmTimeline">Career timeline</h2></header>
        ${timeline.length ? `<ol class="cm-timeline">${timeline.map((m) => `<li><span>${fmtDate(m.date, { short: true })}</span>${esc(m.text)}</li>`).join("")}</ol>` : `<p class="cm-empty">Your career starts here.</p>`}
      </section>
    </div>
  </div>`;
}

/* ==========================================================================
   CAREER: opportunities, scouting, documents, agreements
   ========================================================================== */
function renderCareer() {
  const sub = ui.sub.career;
  const body = { opportunities: careerOpportunities, scouting: careerScouting, documents: careerDocuments, agreements: careerAgreements }[sub]();
  return `<div class="cm-career"><header class="cm-section-head"><h2>Career</h2>${subtabs("career")}</header><div role="tabpanel" aria-label="${esc(SUBTABS.career.find(([id]) => id === sub)[1])}">${body}</div></div>`;
}
const OPP_STATUS = { open: ["Open", "provisional"], accepted: ["Accepted", "confirmed"], declined: ["Declined", "tbc"] };
function careerOpportunities() {
  const s = store.save;
  const amb = ambitionFor(s.currentDate);
  const current = s.chapters[s.chapters.length - 1].type;
  const opps = s.opportunities;
  return `
  <div class="cm-career-grid">
    <section class="cm-surface" aria-labelledby="cmOpps">
      <header class="cm-panel-head"><h2 id="cmOpps">Opportunities</h2><span class="cm-count">${opps.length}</span></header>
      ${opps.length ? `<ul class="cm-opps">${opps.map((o) => { const [label, cls] = OPP_STATUS[o.status] || [o.status, "tbc"]; const msg = store.save.messages.find((m) => m.opportunity === o.id); return `<li>
        <div><p class="cm-eyebrow">${esc(o.type === "trial" ? "Trial" : o.type)}</p><b>${esc(msg ? msg.subject : o.organisation)}</b><small>${esc(o.organisation)} · Needs: ${esc(o.eligibility.join(", "))}${o.deadline ? ` · Reply by ${fmtDate(o.deadline, { short: true, noYear: true })}` : ""}</small></div>
        <span class="cm-status cm-status-${cls}">${label}</span>
        ${msg && msg.delivered ? `<button class="cm-ghost" type="button" data-cm-open-msg="${msg.id}">View</button>` : ""}</li>`; }).join("")}</ul>` : `<p class="cm-empty">No opportunities yet.</p>`}
      <p class="cm-muted">Opportunities come from your form, age, role and who has noticed you. There is no fixed ladder.</p>
    </section>
    <section class="cm-surface cm-road-wide" aria-labelledby="cmRoad2">
      <p class="cm-eyebrow">${amb.after ? "The next chapter" : "First big horizon"}</p>
      <h2 id="cmRoad2">${esc(amb.label)}</h2>
      <p class="cm-road-event">${esc(amb.event)} · ${amb.years ? `${amb.years} ${amb.years === 1 ? "year" : "years"} away` : "this year"}</p>
      <p class="cm-muted">Selection follows form, fitness, format and opportunity. Missing it doesn't end your career.</p>
      <ol class="cm-chapters">${CHAPTER_TYPES.map((c) => `<li class="${c.id === current ? "is-current" : ""}" ${c.id === current ? 'aria-current="step"' : ""}><b>${esc(c.label)}</b><span>${esc(c.copy)}</span></li>`).join("")}</ol>
      <p class="cm-muted">Chapters can be skipped or repeated. They are not a fixed path.</p>
    </section>
  </div>`;
}
function careerScouting() {
  const s = store.save;
  return `
    <p class="cm-muted cm-intro-line">Signals, not steps. You only see what someone has actually told you.</p>
    <ol class="cm-ladder">${SCOUTING_LEVELS.map((l, i) => `<li class="${i === s.scouting.level ? "is-current" : ""}" ${i === s.scouting.level ? 'aria-current="step"' : ""}><b>${esc(l.label)}</b><span>${esc(l.copy)}</span></li>`).join("")}</ol>
    <div class="cm-two">
      <section class="cm-surface" aria-labelledby="cmSignals"><header class="cm-panel-head"><h2 id="cmSignals">Confirmed signals</h2></header>
        ${s.scouting.confirmed.length ? `<ul class="cm-history">${s.scouting.confirmed.map((c) => `<li><span>${fmtDate(c.date, { short: true })}</span><b>${esc(c.text)}</b></li>`).join("")}</ul>` : `<p class="cm-empty">None yet.</p>`}
      </section>
      <section class="cm-surface" aria-labelledby="cmFranchise"><header class="cm-panel-head"><h2 id="cmFranchise">Franchise monitoring</h2></header>
        <p class="cm-ctx-big">Unknown</p>
        <p class="cm-muted">Franchises rarely say who they watch.</p>
      </section>
    </div>`;
}
function careerDocuments() {
  const docs = store.save.documents;
  return `
    <ul class="cm-archive">${docs.map((d) => { const signed = d.signature.status === "signed"; return `<li>
      <button type="button" data-cm-doc="${d.id}">
        <span class="cm-archive-sheet" aria-hidden="true"><i></i><i></i><i></i>${signed ? "<em>Signed</em>" : ""}</span>
        <span class="cm-archive-text"><b>${esc(d.title)}</b><small>${esc(d.ref || d.id)} · Issued ${fmtDate(d.issueDate, { short: true })}</small>
        <span class="cm-status ${signed ? "cm-status-confirmed" : "cm-status-provisional"}">${signed ? `Signed ${fmtDate(d.signature.signedOn, { short: true })}` : "Not signed"}</span></span>
      </button></li>`; }).join("")}</ul>
    <p class="cm-muted">Every letter you receive is kept here. Open one to read it again.</p>`;
}
function careerAgreements() {
  return `
    <div class="cm-two cm-two-top">
      <section class="cm-surface" aria-labelledby="cmIpl"><header class="cm-panel-head"><h2 id="cmIpl">IPL player agreement</h2><span class="cm-status cm-status-tbc">None</span></header>
        <p class="cm-ctx-big">No agreement</p>
        <p class="cm-muted">A franchise can sign you only after it buys you at an auction or through another permitted squad process. The agreement would arrive here to sign.</p>
      </section>
      <section class="cm-surface" aria-labelledby="cmBcci"><header class="cm-panel-head"><h2 id="cmBcci">BCCI central contract</h2><span class="cm-status cm-status-tbc">Not eligible</span></header>
        <p class="cm-ctx-big">India players only</p>
        <p class="cm-muted">An annual retainer the BCCI awards to selected India players. It's separate from the IPL and can't be asked for. Grades are set each season: ${esc(CENTRAL_CONTRACT_GRADES.grades.join(", "))} in ${esc(CENTRAL_CONTRACT_GRADES.season)}.</p>
      </section>
    </div>
    <p class="cm-muted cm-intro-line">State and district teams select players into squads. That's not a transfer and there's no fee.</p>`;
}

/* ==========================================================================
   EXTRAS: the day plan and training, news, World Social
   ========================================================================== */
function renderExtras() {
  const sub = ui.sub.extras;
  const body = { training: extrasTraining, news: extrasNews, social: () => `<div class="cm-surface cm-social-page">${socialHtml("extras")}</div>` }[sub]();
  return `<div class="cm-extras"><header class="cm-section-head"><h2>Extras</h2>${subtabs("extras")}</header><div role="tabpanel" aria-label="${esc(SUBTABS.extras.find(([id]) => id === sub)[1])}">${body}</div></div>`;
}
function extrasTraining() {
  const s = store.save, p = s.profile;
  const today = store.eventsOn(s.currentDate);
  const tomorrow = store.eventsOn(addDays(s.currentDate, 1));
  const b = dayBudget(s, today);
  const warn = warnings(s, today, tomorrow);
  const invites = store.invitesOn(s.currentDate);
  const catalogue = [...trainingFor(p), ...LIFE.map((a) => ({ ...a, group: a.kind === "rest" ? "Recovery" : "Life" }))];
  const groupNames = [...new Set(catalogue.map((a) => a.group))];
  const group = groupNames.includes(ui.trainGroup) ? ui.trainGroup : groupNames[0];
  const seg = (label, hours, cls) => `<i class="${cls}" style="flex:${hours}" title="${esc(label)}: ${hours}h"></i>`;
  return `
  <div class="cm-dayplan">
    <section class="cm-surface cm-budget" aria-labelledby="cmBudget">
      <header class="cm-panel-head"><h2 id="cmBudget">Your day · ${fmtDate(s.currentDate, { weekday: true, noYear: true })}</h2><span class="cm-count">${b.free} of ${b.total} hours free</span></header>
      <p class="cm-hourbar" role="img" aria-label="${b.used} hours planned, ${b.free} free">${b.fixed.map((f) => seg(f.label, f.hours, "is-fixed")).join("")}${b.planned.map((a) => seg(a.label, a.hours, `is-${a.kind}`)).join("")}${b.free ? seg("Free", b.free, "is-free") : ""}</p>
      <ul class="cm-plan-list">
        ${b.fixed.map((f) => `<li><span>${esc(f.label)}</span><small>${f.hours}h · ${f.compulsory ? "Compulsory" : "Accepted"}</small></li>`).join("")}
        ${b.planned.map((a) => `<li><span>${esc(a.label)}</span><small>${a.hours}h · ${a.kind === "training" ? "Training" : a.kind === "rest" ? "Recovery" : "Life"}</small><button class="cm-link" type="button" data-cm-unplan="${a.id}" aria-label="Remove ${esc(a.label)}">Remove</button></li>`).join("")}
        ${!b.fixed.length && !b.planned.length ? `<li class="cm-muted">Nothing planned yet.</li>` : ""}
      </ul>
      ${invites.map((e) => `<div class="cm-invite"><p><b>${esc(e.title)}</b> · ${esc(e.source)} · ${e.hours}h · optional</p><div><button class="cm-primary" type="button" data-cm-invite="${e.id}:yes">Go</button><button class="cm-ghost" type="button" data-cm-invite="${e.id}:no">Not this time</button></div></div>`).join("")}
      ${warn.length ? `<ul class="cm-warnings">${warn.map((w) => `<li>${icon("warn", 16)}${esc(w)}</li>`).join("")}</ul>` : ""}
      <div class="cm-budget-signals">${meter("Readiness", signals(s).readiness)}${meter("Freshness", signals(s).freshness)}</div>
      <p class="cm-muted">The plan happens when you advance the day. Unplanned time is free time.</p>
    </section>
    <section class="cm-surface cm-catalogue" aria-labelledby="cmCatalogue">
      <header class="cm-panel-head"><h2 id="cmCatalogue">Add to today</h2></header>
      <div class="cm-subtabs cm-subtabs-small" role="tablist" aria-label="Session groups">${groupNames.map((g) => `<button type="button" role="tab" aria-selected="${g === group}" data-cm-tgroup="${esc(g)}">${esc(g)}</button>`).join("")}</div>
      <ul class="cm-train-grid">${catalogue.filter((a) => a.group === group).map((a) => {
        const why = blockedBy(s, a, today);
        const planned = (s.plans[s.currentDate] || []).includes(a.id);
        return `<li><button type="button" class="cm-train-tile${planned ? " is-planned" : ""}" data-cm-plan="${a.id}" ${why ? `aria-disabled="true" data-why="${esc(why)}"` : ""}>
          <b>${esc(a.label)}</b><small>${esc(a.copy)}</small>
          <em>${a.hours}h${a.kind === "training" ? ` · ${a.intensity >= 7 ? "Hard" : a.intensity >= 5 ? "Moderate" : a.intensity > 0 ? "Light" : "Recovery"}` : ""}${planned ? " · Planned" : why ? ` · ${esc(why)}` : ""}</em>
        </button></li>`;
      }).join("")}</ul>
      <p class="cm-muted">${p.role === "Batter" ? "Batting sessions only: batters don't do bowling training." : "Bowling sessions for your type only: bowlers don't do batting nets."}${p.keeps ? " Keeping drills are included because you keep wicket." : ""}</p>
    </section>
    <section class="cm-surface cm-train-log" aria-labelledby="cmTrainHist">
      <header class="cm-panel-head"><h2 id="cmTrainHist">Recent sessions</h2><span class="cm-count">${s.training.length}</span></header>
      ${s.training.length ? `<ul class="cm-history">${s.training.slice(0, 10).map((t) => `<li><span>${fmtDate(t.date, { weekday: true, noYear: true })}</span><b>${esc(t.label || (activityById(p, t.type) || {}).label || t.type)}</b></li>`).join("")}</ul>` : `<p class="cm-empty">No sessions yet.</p>`}
    </section>
  </div>`;
}
function extrasNews() {
  const s = store.save;
  const fields = Object.keys(PERFORMANCE_TEMPLATE);
  const news = buildFeed(s, { delivered: store.delivered(), days: 30 }).filter((p) => ["news", "official", "match"].includes(p.type));
  return `
  <div class="cm-news">
    ${news.length ? `<ul class="cm-headlines">${news.slice(0, 9).map((h, i) => `<li class="${i === 0 ? "is-lead" : ""}"><span class="cm-tag">${esc(POST_TYPES[h.type])} · ${esc(h.author.name)}</span><h3>${esc(h.text)}</h3><p class="cm-muted">${relativeTime(h, s.currentDate)}</p></li>`).join("")}</ul>`
      : `<p class="cm-empty">No cricket news in the last month. Coverage follows the calendar: tournament starts, previews and match days.</p>`}
    <section class="cm-player-news" aria-labelledby="cmPlayerNews">
      <p class="cm-eyebrow">Player news</p>
      <h3 id="cmPlayerNews">Your first match report will appear here</h3>
      <p class="cm-template" aria-label="Report sections">${fields.map((f) => `<span>${f[0].toUpperCase() + f.slice(1)}</span>`).join("")}</p>
    </section>
    <p class="cm-muted">In-game outlets are fictional. Stories come from the schedule; results appear only for matches that are played.</p>
  </div>`;
}

/* ---------- section events ---------- */
function bindSection(main) {
  const on = (sel, fn) => main.querySelectorAll(sel).forEach((b) => b.addEventListener("click", (e) => fn(b, e)));
  on("[data-cm-open-msg]", (b) => openMessage(b.dataset.cmOpenMsg));
  on("[data-cm-go]", (b) => { const [a, c] = b.dataset.cmGo.split(":"); go(a, c); $(`[data-cm-section="${ui.section}"]`, appPage)?.focus(); });
  on("[data-cm-sub]", (b) => { const [a, c] = b.dataset.cmSub.split(":"); go(a, c); $(`[data-cm-sub="${a}:${c}"]`, main)?.focus(); });
  main.querySelectorAll("[role=tablist]").forEach((list) => {
    const tabs = [...list.querySelectorAll("[role=tab]")];
    tabs.forEach((b, i) => b.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault(); e.stopPropagation();
      tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length].click();
    }));
  });
  on("[data-cm-doc]", (b) => openDocument(b.dataset.cmDoc));
  on("[data-cm-phone]", () => openPhone());
  on("[data-cm-invite]", (b) => { const [id, yes] = b.dataset.cmInvite.split(":"); respondInvite(id, yes === "yes"); });
  on("[data-cm-day]", (b) => {
    ui.calDay = b.dataset.cmDay; ui.calMonth = monthKey(ui.calDay); ui.calEvent = null;
    if (ui.section !== "calendar") { go("calendar"); return; }
    renderSection();
    $(`[data-cm-day="${ui.calDay}"]`, main)?.focus();
  });
  on("[data-cm-calendar]", (b) => { ui.cal = b.dataset.cmCalendar; ui.calEvent = null; ui.calFilter.comp = "all"; renderSection(); $(`[data-cm-calendar="${ui.cal}"]`, main)?.focus(); });
  on("[data-cm-event]", (b) => { ui.calEvent = b.dataset.cmEvent; renderSection(); $("#cmDayTitle", main)?.setAttribute("tabindex", "-1"); $("#cmDayTitle", main)?.focus(); });
  on("[data-cm-event-close]", () => { const id = ui.calEvent; ui.calEvent = null; renderSection(); ($(`[data-cm-event="${id}"]`, main) || $(`[data-cm-day="${ui.calDay}"]`, main))?.focus(); });
  on("[data-cm-cal]", (b) => {
    const a = b.dataset.cmCal;
    if (a === "today") { ui.calDay = store.save.currentDate; ui.calMonth = monthKey(ui.calDay); ui.calEvent = null; } else calShift(a === "next" ? 1 : -1);
    renderSection();
    const again = $(`[data-cm-cal="${a}"]`, main); if (again && !again.disabled) again.focus();
  });
  main.querySelectorAll("input[name=cmCalView]").forEach((r) => r.addEventListener("change", () => { ui.calView = r.value; renderSection(); $(`input[name=cmCalView][value=${r.value}]`, main).focus(); }));
  main.querySelectorAll("[data-cm-cf]").forEach((sel) => sel.addEventListener("change", () => { ui.calFilter[sel.dataset.cmCf] = sel.value; ui.calEvent = null; renderSection(); $(`[data-cm-cf="${sel.dataset.cmCf}"]`, main)?.focus(); }));
  on("[data-cm-cf-clear]", () => { ui.calFilter = { format: "all", age: "all", status: "all", comp: "all" }; renderSection(); $("[data-cm-cf=format]", main)?.focus(); });
  main.querySelectorAll("input[name=cmFeedFilter]").forEach((r) => r.addEventListener("change", () => { ui.feedFilter = r.value; ui.feedScroll = 0; renderSection(); $(`input[name=cmFeedFilter][value=${r.value}]`, main).focus(); }));
  on("[data-cm-feed]", (b) => {
    store.save.feedRead[b.dataset.postId] = true;
    const list = $(".cm-world-list", main); if (list) ui.feedScroll = list.scrollTop;
    followTarget(JSON.parse(b.dataset.cmFeed));
  });
  const filter = $("[data-cm-filter]", main);
  if (filter) filter.addEventListener("change", () => { ui.inboxFilter = filter.value; ui.inboxOpen = null; renderSection(); $("[data-cm-filter]", main).focus(); });
  on("[data-cm-decide]", (b) => decide(b.dataset.id, b.dataset.cmDecide));
  const close = $("[data-cm-close-msg]", main);
  if (close) close.addEventListener("click", () => { const id = ui.inboxOpen; ui.inboxOpen = null; renderSection(); $(`[data-cm-open-msg="${id}"]`, main)?.focus(); });
  on("[data-cm-tgroup]", (b) => { ui.trainGroup = b.dataset.cmTgroup; renderSection(); $(`[data-cm-tgroup="${CSS.escape(ui.trainGroup)}"]`, main)?.focus(); });
  on("[data-cm-plan]", (b) => {
    if (b.dataset.why) { announce(b.dataset.why); return; }
    const a = activityById(store.save.profile, b.dataset.cmPlan);
    const res = store.plan(a.id);
    announce(res.ok ? `Added: ${a.label}.` : res.reason);
    renderSection();
    $(`[data-cm-plan="${a.id}"]`, main)?.focus();
  });
  on("[data-cm-unplan]", (b) => { store.unplan(b.dataset.cmUnplan); renderSection(); $(".cm-plan-list", main)?.querySelector("button")?.focus() || $("#cmBudget", main)?.focus(); });
  on("[data-cm-stats]", (b) => { ui.statsTab = b.dataset.cmStats; renderSection(); $(`[data-cm-stats=${ui.statsTab}]`, main).focus(); });
  const sp = $(".cm-social-page", main);
  if (sp) bindSocial(sp, () => renderSection());
  if (ui.section === "central") mountPhone3d();
}

/* ---------- keys and pad: D advance day, C continue (Q/E come through shell.js) ---------- */
document.addEventListener("keydown", (e) => {
  if (!isOpen() || dialogOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches && e.target.matches("input, textarea, select")) return;
  const k = e.key.toLowerCase();
  if (k === "c") { e.preventDefault(); advance("next"); }
  if (k === "d") { e.preventDefault(); if (!store.blockers()[0]) advance("day"); else advance("next"); }
});
window.addEventListener("wcc:pad", (e) => {
  if (!isOpen() || dialogOpen()) return;
  if (e.detail === "y") advance("next");
  if (e.detail === "x") advance(store.blockers()[0] ? "next" : "day");
});

/* ---------- new career, exit, entry ---------- */
async function confirmNewCareer() {
  $("[data-cm=menu]", appPage).hidden = true;
  const ok = await confirmOverlay({ title: "Start a new career?", body: `${store.save.profile.name}'s career, on ${fmtDate(store.save.currentDate)}, will be deleted from this device. This can't be undone.`, yes: "Delete and start again", no: "Keep my career", danger: true });
  if (!ok) { refocus("[data-cm-menu]"); return; }
  if (phone3d) { phone3d.dispose(); phone3d = null; }
  if (music) { music.stop(); music = null; }
  store.reset();
  for (const k of Object.keys(portraits)) delete portraits[k];
  bdKind = null;
  Object.assign(ui, { section: "central", cal: null, calMonth: null, calDay: null, calEvent: null, inboxOpen: null });
  openSetup();
}
function exitToModes() {
  if (phone3d) { phone3d.dispose(); phone3d = null; }
  if (music) music.stop();
  bdKind = null;
  showPage(careerModesPage, "Career | World Cricket Champs");
  refreshCard();
  $("#careerModeCard").focus();
}
function openSetup() {
  Object.assign(setup, { region: null, role: null, hand: "Right-handed", keeps: false, bowling: null, query: "", association: null });
  renderSetup();
  showPage(setupPage, "New career | Career Mode");
  $("#cmName").focus();
}
function refreshCard() {
  const s = store.save, meta = $("#careerModeCardMeta");
  meta.textContent = s ? `Continue as ${s.profile.name} · ${fmtDate(s.currentDate, { short: true })}` : "Start at 15 and make your way in Indian cricket";
}
/* leaving Career Mode by any route gives the menu music back */
new MutationObserver(() => { if (music && appPage.hidden && setupPage.hidden) music.stop(); }).observe(appPage, { attributes: true, attributeFilter: ["hidden"] });

document.addEventListener("click", (e) => {
  const menu = $("[data-cm=menu]", appPage);
  if (menu && !menu.hidden && !e.target.closest(".cm-tab-tools")) { menu.hidden = true; $("[data-cm-menu]", appPage).setAttribute("aria-expanded", "false"); }
});
$("#careerModeCard").addEventListener("click", () => { if (store.save) openApp(); else openSetup(); });
refreshCard();
window.CareerMode = { open: () => (store.save ? openApp() : openSetup()), stepTab, get store() { return store; } };
