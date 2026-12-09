(() => {
  const teams = [
    { code: "IND", name: "India", flag: "IN.svg", type: "Direct qualifier", group: "Group A" },
    { code: "AUS", name: "Australia", flag: "AU.svg", type: "Direct qualifier", group: "Group A" },
    { code: "PAK", name: "Pakistan", flag: "PK.svg", type: "Direct qualifier", group: "Group A" },
    { code: "AFG", name: "Afghanistan", flag: "AF.svg", type: "Direct qualifier", group: "Group A" },
    { code: "ZIM", name: "Zimbabwe", flag: "ZW.svg", type: "Direct qualifier", group: "Group A" },
    { code: "NZL", name: "New Zealand", flag: "NZ.svg", type: "Direct qualifier", group: "Group B" },
    { code: "SA", name: "South Africa", flag: "ZA.svg", type: "Direct qualifier", group: "Group B" },
    { code: "ENG", name: "England", flag: "ENG.svg", type: "Direct qualifier", group: "Group B" },
    { code: "SL", name: "Sri Lanka", flag: "LK.svg", type: "Direct qualifier", group: "Group B" },
    { code: "BAN", name: "Bangladesh", flag: "BD.svg", type: "Direct qualifier", group: "Group B" },
    { code: "QF1", name: "Qualifier Entrant 1", flag: "", type: "Qualifier entrant", group: "Super Series" },
    { code: "QF2", name: "Qualifier Entrant 2", flag: "", type: "Qualifier entrant", group: "Super Series" },
    { code: "QF3", name: "Qualifier Entrant 3", flag: "", type: "Qualifier entrant", group: "Super Series" },
    { code: "Q-A", name: "Qualifier Champion", flag: "", type: "Qualifier champion", group: "Group A" }
  ];

  const byCode = new Map(teams.map((team) => [team.code, team]));
  const groupA = ["IND", "AUS", "PAK", "AFG", "ZIM", "Q-A"];
  const groupB = ["NZL", "SA", "ENG", "SL", "BAN", "Q-B"];
  const super7Slots = [
    { code: "A1", teamCode: "IND", seededFor: "India" },
    { code: "A2", teamCode: "AUS", seededFor: "Australia" },
    { code: "A3", teamCode: "PAK", seededFor: "Pakistan" },
    { code: "B1", teamCode: "NZL", seededFor: "New Zealand" },
    { code: "B2", teamCode: "SA", seededFor: "South Africa" },
    { code: "B3", teamCode: "SL", seededFor: "Sri Lanka" },
    { code: "AB4", teamCode: "ENG", seededFor: "England" }
  ];

  const storageKey = "world-cricket-champs-selected-cwc27-team";
  const cwcApp = document.querySelector("#cwcApp");
  const teamPicker = document.querySelector("#teamPicker");
  const tournamentHub = document.querySelector("#tournamentHub");
  const teamGrid = document.querySelector("#teamGrid");
  const previewType = document.querySelector("#previewType");
  const previewFlag = document.querySelector("#previewFlag");
  const previewName = document.querySelector("#previewName");
  const previewDetails = document.querySelector("#previewDetails");
  const previewGroup = document.querySelector("#previewGroup");
  const enterTournament = document.querySelector("#enterTournament");
  const hubTeamFlag = document.querySelector("#hubTeamFlag");
  const hubTeamName = document.querySelector("#hubTeamName");
  const stageView = document.querySelector("#stageView");
  const fixturePage = document.querySelector("#fixturePage");
  const fixturesTeamName = document.querySelector("#fixturesTeamName");
  const fixturesDisplay = document.querySelector("#fixturesDisplay");
  const backToStage = document.querySelector("#backToStage");

  let selectedTeam = null;
  let fixtureReturnStage = "groups";

  /* the season (game/cwc-season.js): dates, results, tables, play or simulate */
  let season = null, seasonMod = null;
  const seasonReady = import("./game/cwc-season.js?v=3").then((m) => {
    seasonMod = m;
    season = m.createSeason();
    const saved = readSavedTeam();
    if (saved) season.start(saved.code);
    if (!cwcApp.hidden) renderRoute();
    return season;
  }).catch((error) => { console.error(error); return null; });
  const OVERS_KEY = "wcc.cwc27.overs";
  const chosenOvers = () => { try { return +localStorage.getItem(OVERS_KEY) || 10; } catch (_) { return 10; } };
  const LEVEL_KEY = "wcc.cwc27.difficulty";
  const LEVELS = ["Easy", "Medium", "Hard"];
  const chosenLevel = () => { try { const v = localStorage.getItem(LEVEL_KEY); return LEVELS.includes(v) ? v : "Medium"; } catch (_) { return "Medium"; } };
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function when(f) {
    const d = new Date(`${f.date}T12:00:00Z`);
    const hh = Math.floor(f.start), mm = Math.round((f.start - hh) * 60);
    return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} · ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }
  function venueText(f) { const v = seasonMod && seasonMod.VENUES[f.venue]; return v ? `${v.name}, ${v.city}` : ""; }
  const oversOf = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
  function resultLine(r) {
    return `${r.innings.map((i) => `${teamInfo(i.team).name} ${i.runs}/${i.wkts} (${oversOf(i.balls)})`).join(" · ")}. ${r.text}${r.played ? "" : " (simulated)"}`;
  }
  const stageKey = (f) => ({ "Super Series": "groups", "Group Stage": "groups", "Super 7": "super7", "Semi-Finals": "semi-finals", Final: "finals" }[f.stage]);

  function readSavedTeam() {
    try { return byCode.get(localStorage.getItem(storageKey)) || null; }
    catch (_) { return null; }
  }

  function flagContent(team) {
    if (team.flag) return `<img src="assets/flags/${team.flag}" alt="" draggable="false" loading="lazy" decoding="async">`;
    return `<span class="flag-fallback" aria-hidden="true">${team.code}</span>`;
  }

  function renderTeamGrid() {
    const buttons = teams.map((team) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "team-option";
      button.setAttribute("aria-pressed", String(selectedTeam?.code === team.code));
      button.setAttribute("aria-label", `${team.name}, ${team.type}, ${team.group}`);

      const flag = document.createElement("span");
      flag.className = `team-flag${team.code.startsWith("Q") ? " is-qualifier" : ""}`;
      flag.setAttribute("aria-hidden", "true");
      flag.innerHTML = flagContent(team);
      const name = document.createElement("span");
      name.className = "team-option-name";
      name.textContent = team.name;
      const meta = document.createElement("span");
      meta.className = "team-option-meta";
      meta.textContent = team.group;
      button.append(flag, name, meta);
      button.addEventListener("click", () => {
        selectedTeam = team;
        renderTeamGrid();
        renderTeamPreview();
      });
      return button;
    });
    teamGrid.replaceChildren(...buttons);
  }

  function renderTeamPreview() {
    enterTournament.disabled = !selectedTeam;
    if (!selectedTeam) {
      previewType.textContent = "Select a team";
      previewFlag.replaceChildren();
      previewFlag.classList.remove("is-qualifier");
      previewName.textContent = "Choose your country";
      previewDetails.textContent = "Your selected team will appear here.";
      previewGroup.textContent = "14 teams · 57 matches";
      return;
    }
    previewType.textContent = selectedTeam.type;
    previewFlag.innerHTML = flagContent(selectedTeam);
    previewFlag.classList.toggle("is-qualifier", selectedTeam.code.startsWith("Q"));
    previewName.textContent = selectedTeam.name;
    previewGroup.textContent = selectedTeam.group;
    previewDetails.textContent = selectedTeam.code.startsWith("QF")
      ? "Starts in the Super Series; group placement is pending."
      : selectedTeam.code === "Q-A"
        ? "The Qualifier Champion enters Group A. Country to be confirmed after the 2027 Qualifier."
        : `${selectedTeam.type} · ${selectedTeam.group}`;
  }

  function setAppActive(active) {
    cwcApp.classList.toggle("is-active", active);
    cwcApp.hidden = !active;
    document.querySelector("#home").classList.toggle("is-active", !active);
    if (!active) document.querySelector("#splash").hidden = true;
    document.querySelector("#home").setAttribute("aria-hidden", String(active));
  }

  function closeCwc() {
    setAppActive(false);
    if (window.location.hash.startsWith("#/cwc27/")) window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    document.title = "Home | World Cricket Champs";
    window.dispatchEvent(new Event("wcc:home-shown"));
  }

  function navigate(route, replace = false) {
    const nextHash = `#/cwc27/${route}`;
    if (replace) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`);
      renderRoute();
    } else if (window.location.hash === nextHash) {
      renderRoute();
    } else {
      window.location.hash = nextHash;
    }
  }

  function parseRoute() {
    const raw = window.location.hash.replace(/^#/, "");
    const nation = raw.match(/^\/cwc27\/nation\/([A-Z0-9-]+)$/);
    if (nation) return { page: "nation", code: nation[1], from: "groups" };
    const match = raw.match(/^\/cwc27\/(team|groups|super7|semi-finals|finals|fixtures)(?:\?from=(groups|super7))?$/);
    if (!match) return null;
    return { page: match[1], from: match[2] || "groups" };
  }

  function teamInfo(code) {
    if (byCode.has(code)) return byCode.get(code);
    const slot = super7Slots.find((item) => item.code === code);
    if (slot) return { code: slot.teamCode, name: slot.seededFor, flag: byCode.get(slot.teamCode).flag };
    if (code === "Q-B") return { code, name: "Super Series winner", flag: "" };
    return { code, name: season ? season.label(code) : code, flag: "" };
  }

  function teamInline(code, highlight = false) {
    const team = teamInfo(code);
    const qualifier = team.code.startsWith("Q") ? " is-qualifier" : "";
    return `<span class="fixture-team${highlight ? " is-selected-team" : ""}"><span class="fixture-flag${qualifier}" aria-hidden="true">${flagContent(team)}</span><span${highlight ? " class=\"fixture-team-name\"" : ""}>${team.name}</span></span>`;
  }

  function roundRobin(codes) {
    const rotation = [...codes];
    if (rotation.length % 2 === 1) rotation.push(null);
    const rounds = [];
    for (let round = 0; round < rotation.length - 1; round += 1) {
      const matches = [];
      for (let index = 0; index < rotation.length / 2; index += 1) {
        const home = rotation[index];
        const away = rotation[rotation.length - 1 - index];
        if (home && away) matches.push({ home, away });
      }
      rounds.push(matches);
      const fixed = rotation[0];
      const rest = rotation.slice(1);
      rest.unshift(rest.pop());
      rotation.splice(0, rotation.length, fixed, ...rest);
    }
    return rounds;
  }

  function buildFixtures() {
    const matches = [];
    const addRound = (stage, round, pairings, group = "", venue = "") => {
      pairings.forEach((pairing) => matches.push({
        number: matches.length + 1, stage, round, group, venue,
        home: pairing.home, away: pairing.away
      }));
    };
    roundRobin(["QF1", "QF2", "QF3"]).forEach((pairings, index) => addRound("Super Series", index + 1, pairings, "", "Windhoek, Namibia"));
    const groupARounds = roundRobin(groupA);
    const groupBRounds = roundRobin(groupB);
    /* the same order and numbers as the season (game/cwc-season.js): a Group A
       game, then a Group B game, through each round */
    for (let round = 0; round < 5; round += 1) {
      groupARounds[round].forEach((pairing, i) => {
        addRound("Group Stage", round + 1, [pairing], "Group A");
        if (groupBRounds[round][i]) addRound("Group Stage", round + 1, [groupBRounds[round][i]], "Group B");
      });
    }
    roundRobin(super7Slots.map((slot) => slot.code)).forEach((pairings, index) => addRound("Super 7", index + 1, pairings));
    matches.push(
      { number: matches.length + 1, stage: "Semi-Finals", round: "Semi-Final 1", home: "Super 7 1st place", away: "Super 7 4th place", group: "", venue: "" },
      { number: matches.length + 2, stage: "Semi-Finals", round: "Semi-Final 2", home: "Super 7 2nd place", away: "Super 7 3rd place", group: "", venue: "" },
      { number: matches.length + 3, stage: "Finals", round: "Final", home: "Winner SF1", away: "Winner SF2", group: "", venue: "" }
    );
    return matches;
  }

  const fixtures = buildFixtures();

  function groupNameForSelectedTeam() {
    return selectedTeam.group === "Group A" || selectedTeam.group === "Group B" ? selectedTeam.group : "";
  }

  function fixturesForSelectedTeam(stage) {
    if (!season) return [];
    const code = selectedTeam.code;
    const slot = super7Slots.find((entry) => entry.teamCode === code);
    const side = (f, which) => f[`${which}Team`] === code || (!f[`${which}Team`] && (f[which] === code || (slot && f[which] === slot.code)));
    const has = (f) => side(f, "home") || side(f, "away");
    const all = season.fixtures();
    return stage === "groups"
      ? all.filter((f) => (f.stage === "Group Stage" || f.stage === "Super Series") && has(f))
      : all.filter((f) => (f.stage === "Super 7" || f.stage === "Semi-Finals" || f.stage === "Final") && has(f));
  }

  function matchCard(f, index) {
    const sel = selectedTeam.code;
    const home = f.homeTeam || f.home, away = f.awayTeam || f.away;
    const round = typeof f.round === "number" ? `Round ${f.round}` : f.round;
    return `<article class="team-fixture-match${f.result ? " is-played" : ""}"><span class="team-fixture-index">${String(index + 1).padStart(2, "0")}</span><span class="team-fixture-stage">Match ${f.no} · ${f.stage}${f.group ? ` · ${f.group}` : ""} · ${round}</span><div class="team-fixture-pair">${teamInline(home, home === sel)}<span class="fixture-vs">VS</span>${teamInline(away, away === sel)}</div><span class="team-fixture-date">${when(f)} · ${venueText(f)}</span>${f.result ? `<span class="team-fixture-result">${resultLine(f.result)}</span>` : ""}</article>`;
  }

  function renderFixturePage(from) {
    fixtureReturnStage = from === "super7" ? "super7" : "groups";
    stageView.hidden = true;
    fixturePage.hidden = false;
    fixturesTeamName.textContent = selectedTeam.name;
    backToStage.setAttribute("aria-label", `Back to ${fixtureReturnStage === "super7" ? "Super 7" : "Groups"}`);
    const teamFixtures = fixturesForSelectedTeam(fixtureReturnStage);
    if (!teamFixtures.length) {
      const message = !season ? "Loading the schedule…" : fixtureReturnStage === "groups"
        ? `${selectedTeam.name} plays in the group stage once the Super Series is decided.`
        : `${selectedTeam.name} has no Super 7 fixtures yet.`;
      fixturesDisplay.innerHTML = `<div class="fixture-empty"><h3>No fixtures yet</h3><p>${message}</p></div>`;
      return;
    }
    const slot = super7Slots.find((entry) => entry.teamCode === selectedTeam.code);
    const sectionName = fixtureReturnStage === "groups" ? selectedTeam.group : `Super 7 and knockouts${slot ? ` · ${slot.code} seeded route` : ""}`;
    const note = fixtureReturnStage === "super7" && season && !season.slotTeams() ? `<p class="fixture-section-note">Based on the pre-seeded slots. Who plays depends on the group results.</p>` : "";
    const sections = `<section class="team-fixture-section"><header><h3>${sectionName}</h3><span>${teamFixtures.length} fixtures</span></header>${note}<div class="team-fixture-bracket">${teamFixtures.map((match, index) => matchCard(match, index)).join("")}</div></section>`;
    fixturesDisplay.innerHTML = `<div class="fixture-board-heading"><div><p class="cwc-eyebrow">CWC27 · Team schedule</p><h2>${selectedTeam.name} fixtures</h2></div><span class="fixture-total">${teamFixtures.length} MATCHES</span></div>${sections}`;
  }

  const stageDetails = {
    groups: { title: "Groups", matchCount: 30, teamCount: 12, format: "Five group matches per team", next: "super7", nextLabel: "Continue to Super 7" },
    super7: { title: "Super 7", matchCount: 21, teamCount: 7, format: "Six round-robin matches per team", next: "semi-finals", nextLabel: "Continue to Semi-Finals" },
    "semi-finals": { title: "Semi-Finals", matchCount: 2, teamCount: 4, format: "Top four teams play for a place in the final", next: "finals", nextLabel: "Continue to Finals" },
    finals: { title: "Finals", matchCount: 1, teamCount: 2, format: "One match decides the champion", next: "", nextLabel: "" }
  };

  function statsMarkup(stage) {
    const details = stageDetails[stage];
    if (!season) return `<aside class="stats-card" aria-label="Tournament statistics"><div class="stats-card-header"><span class="dashboard-card-kicker">Tournament stats</span></div><p class="stats-note">Loading…</p></aside>`;
    const st = season.stats();
    const done = season.fixtures().filter((f) => f.result && stageKey(f) === stage && f.stage !== "Super Series").length;
    /* the 3 Super Series matches (the qualifier play-off) come before the groups and count towards the 57 */
    const superSeries = season.fixtures().filter((f) => f.result && f.stage === "Super Series").length;
    const status = superSeries && stage === "groups" ? `${st.played} of 57 played · ${superSeries} in the Super Series` : `${st.played} of 57 played`;
    const top = st.runs[0], wk = st.wickets[0], best = st.bestFigures[0];
    const tile = (value, label) => `<div class="stat-tile"><strong>${value}</strong><span>${label}</span></div>`;
    return `<aside class="stats-card" aria-label="Tournament statistics"><div class="stats-card-header"><span class="dashboard-card-kicker">Tournament stats</span><span class="stats-status">${status}</span></div><div class="stats-metrics">${tile(`${done}/${details.matchCount}`, stage === "groups" ? "Group matches played" : "Stage matches played")}${tile(top ? top.runs : "—", top ? `Most runs · ${top.name}` : "Most runs")}${tile(wk ? wk.wkts : "—", wk ? `Most wickets · ${wk.name}` : "Most wickets")}${tile(best ? `${best.wkts}/${best.runs}` : "—", best ? `Best figures · ${best.name}` : "Best figures")}</div><p class="stats-note">${details.format}. Matches you don't play are simulated ball by ball over 50 overs.</p></aside>`;
  }

  function fixtureCard() {
    if (!season) return `<div class="dashboard-card next-match-card"><span class="dashboard-card-kicker">Next match</span><span class="fixtures-card-meta">Loading the tournament…</span></div>`;
    const champ = season.champion();
    const fixturesLink = `<button class="text-link" type="button" data-open-fixtures>View my fixtures</button>`;
    if (champ) {
      return `<div class="dashboard-card next-match-card"><span class="dashboard-card-kicker">Tournament complete</span><span class="fixtures-card-flag" aria-hidden="true">${flagContent(teamInfo(champ))}</span><span class="fixtures-card-main">${teamInfo(champ).name} win CWC27</span><div class="next-match-actions"><button class="cwc-primary" type="button" data-cwc-reset>New tournament</button>${fixturesLink}</div></div>`;
    }
    const f = season.nextUserFixture();
    if (!f) {
      const out = season.eliminated();
      return `<div class="dashboard-card next-match-card"><span class="dashboard-card-kicker">${out ? "Knocked out" : "Next match"}</span><span class="fixtures-card-main">${out ? `${selectedTeam.name} are out` : "Waiting on other results"}</span><span class="fixtures-card-meta">${out ? "Simulate the remaining fixtures to see who wins." : "Your next opponent depends on the other matches."}</span><div class="next-match-actions">${out ? `<button class="cwc-primary" type="button" data-cwc-sim-rest>Simulate the rest</button>` : `<button class="cwc-primary" type="button" data-cwc-sim="0">Simulate to my next match</button>`}${fixturesLink}</div></div>`;
    }
    const opp = f.homeTeam === selectedTeam.code ? f.awayTeam : f.homeTeam;
    const before = season.fixtures().filter((x) => !x.result && x.no < f.no).length;
    const len = chosenOvers();
    const level = chosenLevel();
    return `<div class="dashboard-card next-match-card">
      <span class="dashboard-card-kicker">Next match · Match ${f.no} · ${f.group || f.stage}</span>
      <div class="next-match-pair">${teamInline(selectedTeam.code, true)}<span class="fixture-vs">VS</span>${teamInline(opp)}</div>
      <span class="fixtures-card-meta">${when(f)} · ${venueText(f)}</span>
      ${before ? `<span class="fixtures-card-meta">${before} earlier ${before === 1 ? "match is" : "matches are"} simulated first</span>` : ""}
      <fieldset class="next-match-length"><legend>Overs a side</legend>${[10, 20, 50].map((o) => `<label><input type="radio" name="cwcOvers" value="${o}"${o === len ? " checked" : ""}><span>${o}</span></label>`).join("")}</fieldset>
      <fieldset class="next-match-length"><legend>Difficulty</legend>${LEVELS.map((d) => `<label><input type="radio" name="cwcDifficulty" value="${d}"${d === level ? " checked" : ""}><span>${d}</span></label>`).join("")}</fieldset>
      <div class="next-match-actions"><button class="cwc-primary" type="button" data-cwc-play="${f.no}">Play match</button><button class="cwc-secondary" type="button" data-cwc-sim="${f.no}">Simulate</button>${fixturesLink}</div>
    </div>`;
  }

  function bracketFlag(code, label = "") {
    const team = teamInfo(code);
    const selected = team.code === selectedTeam.code || code === selectedTeam.code;
    const qualifier = team.code.startsWith("Q") ? " is-qualifier" : "";
    return `<span class="bracket-flag${selected ? " is-selected" : ""}${qualifier}" title="${label || team.name}" aria-label="${label || team.name}">${flagContent(team)}</span>`;
  }

  function knockoutMatch(title, f) {
    const side = (which) => {
      const code = f[`${which}Team`] || f[which];
      const name = f[`${which}Team`] ? teamInfo(code).name : f[`${which}Label`];
      return `<div>${bracketFlag(code, name)}<span>${name}</span></div>`;
    };
    return `<article class="bracket-match"><h3>${title}</h3><div class="bracket-contenders">${side("home")}${side("away")}</div><p class="bracket-result">${f.result ? f.result.text : when(f)}</p></article>`;
  }

  function knockoutMarkup(stage) {
    const ko = season ? season.fixtures().slice(54) : null;
    if (!ko) return `<p class="stats-note">Loading…</p>`;
    if (stage === "semi-finals") {
      return `<div class="knockout-bracket"><div class="knockout-round"><h3>Semi-Finals</h3>${knockoutMatch("Semi-Final 1", ko[0])}${knockoutMatch("Semi-Final 2", ko[1])}</div><div class="knockout-connector" aria-hidden="true">→</div><div class="knockout-round knockout-next"><h3>Next</h3>${knockoutMatch("Final", ko[2])}</div></div>`;
    }
    const champ = season.champion();
    return `<div class="knockout-bracket final-bracket"><div class="knockout-round"><h3>Final</h3>${knockoutMatch("World Cup Final", ko[2])}<div class="champion-badge"><svg class="trophy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg><b>Champion · ${champ ? teamInfo(champ).name : "TBD"}</b></div></div></div>`;
  }

  /* Points tables. No results are entered yet, so every row is zero and
     rows keep initial seeding order (the last tiebreaker in the spec). */
  function standingsTable(title, rows, qualifyCount, wildcardRow) {
    const slots = season ? season.slotTeams() : null;
    const body = rows.map((r, index) => {
      const team = teamInfo(r.code);
      const position = index + 1;
      const selected = team.code === selectedTeam.code || r.code === selectedTeam.code;
      const zone = position <= qualifyCount ? "is-qualifying" : position === wildcardRow ? "is-wildcard" : "";
      const slotCode = slots ? (Object.entries(slots).find(([, c]) => c === r.code) || [])[0] : (super7Slots.find((e) => e.code === r.code) || {}).code;
      const label = slotCode && title === "Super 7" ? `<span class="standings-slot">${slotCode}</span>` : "";
      const nrr = `${r.nrr > 0 ? "+" : ""}${r.nrr.toFixed(3)}`;
      return `<tr class="${zone}${selected ? " is-selected-team" : ""}"><td class="standings-pos">${position}</td><th scope="row"><span class="standings-team"><span class="fixture-flag" aria-hidden="true">${flagContent(team)}</span><a class="standings-name" href="#/cwc27/nation/${team.code}">${team.name}</a>${label}</span></th><td>${r.p}</td><td>${r.w}</td><td>${r.l}</td><td class="standings-optional">${r.t}</td><td class="standings-optional">${nrr}</td><td class="standings-pts">${r.pts}</td></tr>`;
    }).join("");
    return `<section class="standings-card" aria-label="${title} points table"><header><h3>${title}</h3><span>${rows.length} teams</span></header><div class="standings-scroll"><table class="standings-table"><thead><tr><th scope="col" class="standings-pos"><span class="visually-hidden">Position</span>#</th><th scope="col">Team</th><th scope="col" title="Played">P</th><th scope="col" title="Won">W</th><th scope="col" title="Lost">L</th><th scope="col" class="standings-optional" title="Tied or no result">T/NR</th><th scope="col" class="standings-optional" title="Net run rate">NRR</th><th scope="col" class="standings-pts" title="Points">Pts</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  }
  const emptyRows = (codes) => codes.map((code) => ({ code, p: 0, w: 0, l: 0, t: 0, nrr: 0, pts: 0 }));

  function standingsMarkup(stage) {
    if (stage === "groups") {
      return `<section class="standings" aria-labelledby="standingsTitle"><header class="standings-heading"><div><p class="cwc-eyebrow">Points table</p><h3 id="standingsTitle">Group standings</h3></div><ul class="standings-legend"><li><i class="is-qualifying" aria-hidden="true"></i>Super 7 place</li><li><i class="is-wildcard" aria-hidden="true"></i>Wildcard race</li></ul></header><div class="standings-grid">${season ? standingsTable(season.stageDone("Super Series") ? "Super Series (done)" : "Super Series", season.standings("Super Series"), 1, 0) : ""}${standingsTable("Group A", season ? season.tableFor("A") : emptyRows(groupA), 3, 4)}${standingsTable("Group B", season ? season.tableFor("B") : emptyRows(groupB), 3, 4)}</div><p class="standings-note">Win 2 · Tie or no result 1 · Loss 0. Ties are split by points, wins, net run rate, head-to-head, then seeding. Points reset at every stage.</p></section>`;
    }
    if (stage === "super7") {
      return `<section class="standings" aria-labelledby="standingsTitle"><header class="standings-heading"><div><p class="cwc-eyebrow">Points table</p><h3 id="standingsTitle">Super 7 standings</h3></div><ul class="standings-legend"><li><i class="is-qualifying" aria-hidden="true"></i>Semi-final place</li></ul></header><div class="standings-grid standings-grid-single">${standingsTable("Super 7", season ? season.standings("Super 7") : emptyRows(super7Slots.map((slot) => slot.code)), 4, 0)}</div><p class="standings-note">Pre-seeded slots shown. A team that doesn't advance hands its slot to the unseeded qualifier from its group. Points reset at the start of the Super 7.</p></section>`;
    }
    return "";
  }

  function renderStage(stage) {
    const details = stageDetails[stage];
    const group = groupNameForSelectedTeam();
    const subheading = stage === "groups"
      ? group || "Group assignment pending"
      : stage === "super7"
        ? (super7Slots.find((slot) => slot.teamCode === selectedTeam.code)?.code || "Seed to be determined")
        : "Road to the trophy";
    const layout = stage === "groups" || stage === "super7"
      ? `<div class="stage-card-grid">${fixtureCard(stage)}${statsMarkup(stage)}</div>${standingsMarkup(stage)}`
      : `<div class="knockout-layout"><section class="knockout-panel" aria-label="${details.title} bracket">${knockoutMarkup(stage)}</section>${statsMarkup(stage)}</div><div class="stage-card-grid">${fixtureCard(stage)}</div>`;
    stageView.hidden = false;
    fixturePage.hidden = true;
    const nextAction = details.next
      ? `<button class="cwc-primary stage-next" type="button" data-next-stage="${details.next}">${details.nextLabel}<span aria-hidden="true">→</span></button>`
      : `<span class="stage-complete">Champion · ${season && season.champion() ? teamInfo(season.champion()).name : "TBD"}</span>`;
    stageView.innerHTML = `<header class="stage-heading"><div><p class="cwc-eyebrow">ICC Cricket World Cup 2027 · ${selectedTeam.name}</p><h2>${details.title}</h2><p class="stage-subtitle">${subheading}</p></div><span class="stage-unlocked">${season ? `${season.stats().played} of 57 played` : "Loading"}</span></header>${layout}<footer class="stage-footer"><span class="stage-footer-note">Tables update as matches are played or simulated. <button class="text-link" type="button" data-open-venues>Host venues</button> · <button class="text-link" type="button" data-cwc-reset>Restart tournament</button></span>${nextAction}</footer>`;
  }

  /* ---------- Team pages ---------- */
  let lastStageRoute = "groups";
  const SQUAD_SHAPE = [["Batters", 5], ["Wicketkeepers", 2], ["All-rounders", 3], ["Bowlers", 5]];

  function nationFixtures(code) {
    if (!season) return [];
    const slot = super7Slots.find((entry) => entry.teamCode === code);
    return season.fixtures().filter((f) => f.homeTeam === code || f.awayTeam === code
      || (!f.homeTeam && (f.home === code || (slot && f.home === slot.code))) || (!f.awayTeam && (f.away === code || (slot && f.away === slot.code))));
  }

  function renderNation(code) {
    const team = byCode.get(code);
    stageView.hidden = false;
    fixturePage.hidden = true;
    if (!team) {
      stageView.innerHTML = `<div class="fixture-empty"><h3>Team not found</h3><p>Pick a team from the points table.</p></div>`;
      return;
    }
    const slot = super7Slots.find((entry) => entry.teamCode === code);
    const list = nationFixtures(code);
    const rows = list.map((match, index) => {
      const homeInfo = teamInfo(match.home);
      const awayInfo = teamInfo(match.away);
      void homeInfo; void awayInfo;
      return matchCard(match, index);
    }).join("");
    const roster = seasonMod ? seasonMod.SQUADS[seasonMod.toSquad(code)] : null;
    const squad = roster
      ? `<ol class="squad-list">${roster.squad.map((pl, i) => `<li${i >= 11 ? ' class="is-bench"' : ""}><b>${pl.name}</b><span>${pl.keeper ? "Wicketkeeper" : pl.role}${pl.bowling && pl.bowling !== "none" ? ` · ${pl.bowling}` : ""}${pl.name === roster.captain ? " · Captain" : ""}</span></li>`).join("")}</ol>`
      : SQUAD_SHAPE.map(([role, count]) => `<div class="squad-group"><h4>${role}</h4><div class="squad-slots">${Array.from({ length: count }, () => `<span class="squad-slot"><span class="squad-avatar" aria-hidden="true"></span>TBA</span>`).join("")}</div></div>`).join("");
    stageView.innerHTML = `
      <header class="nation-hero">
        <span class="nation-flag" aria-hidden="true">${flagContent(team)}</span>
        <div class="nation-copy">
          <p class="cwc-eyebrow">${team.type}</p>
          <h2>${team.name}</h2>
          <div class="nation-chips"><span>${team.group}</span><span>${slot ? `Super 7 seed ${slot.code}` : "Unseeded for Super 7"}</span><span>${list.length} scheduled ${list.length === 1 ? "match" : "matches"}</span></div>
        </div>
        <button class="btn-back nation-back" type="button" data-nation-back><span class="btn-back-icon" aria-hidden="true"></span>Back</button>
      </header>
      <div class="nation-layout">
        <section class="team-fixture-section" aria-label="${team.name} fixtures"><header><h3>Fixtures</h3><span>${list.length} matches</span></header>${rows ? `<div class="team-fixture-bracket">${rows}</div>` : `<p class="fixture-section-note">Fixtures appear once this entrant is confirmed.</p>`}</section>
        <section class="team-fixture-section squad-section" aria-label="${team.name} squad"><header><h3>Squad</h3><span>15 players</span></header>${roster ? (roster.placeholder ? `<p class="fixture-section-note">Placeholder squad until the Qualifier entrants are named. First 11 are the XI.</p>` : `<p class="fixture-section-note">First 11 are the XI, then the bench.</p>`) : ""}${squad}</section>
      </div>`;
    window.dispatchEvent(new CustomEvent("wcc:achievement", { detail: "scout" }));
  }

  function renderRoute() {
    const route = parseRoute();
    if (!route) {
      if (window.location.hash.startsWith("#/cwc27/")) navigate("team", true);
      return;
    }
    setAppActive(true);
    selectedTeam = selectedTeam || readSavedTeam();
    if (route.page !== "team" && !selectedTeam) {
      navigate("team", true);
      return;
    }
    if (route.page === "team") {
      teamPicker.hidden = false;
      tournamentHub.hidden = true;
      renderTeamGrid();
      renderTeamPreview();
      document.title = "Choose your team | CWC27";
      return;
    }

    teamPicker.hidden = true;
    tournamentHub.hidden = false;
    hubTeamFlag.innerHTML = flagContent(selectedTeam);
    hubTeamName.textContent = selectedTeam.name;
    document.querySelector("#hubTeamLink").setAttribute("href", `#/cwc27/nation/${selectedTeam.code}`);
    document.querySelectorAll("[data-stage-link]").forEach((link) => {
      const active = link.dataset.stageLink === route.page || (route.page === "fixtures" && link.dataset.stageLink === route.from);
      link.classList.toggle("is-current", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (route.page === "nation") {
      renderNation(route.code);
      document.title = `${byCode.get(route.code)?.name || "Team"} | CWC27`;
    } else if (route.page === "fixtures") {
      renderFixturePage(route.from);
      document.title = `My fixtures · ${selectedTeam.name} | CWC27`;
    } else {
      renderStage(route.page);
      lastStageRoute = route.page;
      document.title = `${stageDetails[route.page].title} | CWC27`;
    }
  }

  enterTournament.addEventListener("click", () => {
    if (!selectedTeam) return;
    try { localStorage.setItem(storageKey, selectedTeam.code); } catch (_) { /* Storage may be unavailable. */ }
    if (season) season.start(selectedTeam.code);
    window.dispatchEvent(new CustomEvent("wcc:achievement", { detail: "cwc-team" }));
    navigate("groups");
  });

  document.querySelector("#pickerHome").addEventListener("click", closeCwc);
  document.querySelector("#hubHome").addEventListener("click", closeCwc);
  backToStage.addEventListener("click", () => navigate(fixtureReturnStage));

  stageView.addEventListener("click", (event) => {
    const fixturesButton = event.target.closest("[data-open-fixtures]");
    if (fixturesButton) {
      const currentStage = parseRoute()?.page === "super7" ? "super7" : "groups";
      navigate(`fixtures?from=${currentStage}`);
      return;
    }
    const play = event.target.closest("[data-cwc-play]");
    if (play) { playFixture(+play.dataset.cwcPlay, play); return; }
    const sim = event.target.closest("[data-cwc-sim]");
    if (sim) { simulateNext(+sim.dataset.cwcSim); return; }
    if (event.target.closest("[data-cwc-sim-rest]")) { simulateAll(); return; }
    if (event.target.closest("[data-cwc-reset]")) {
      if (window.confirm("Restart CWC27? Every result so far will be cleared.")) { season.reset(selectedTeam.code); navigate("groups"); }
      return;
    }
    const nextButton = event.target.closest("[data-next-stage]");
    if (nextButton) { navigate(nextButton.dataset.nextStage); return; }
    if (event.target.closest("[data-nation-back]")) { navigate(lastStageRoute); return; }
    if (event.target.closest("[data-open-venues]")) window.dispatchEvent(new CustomEvent("wcc:open-venues", { detail: { from: "cwc" } }));
  });

  stageView.addEventListener("change", (event) => {
    if (event.target.name === "cwcOvers") { try { localStorage.setItem(OVERS_KEY, event.target.value); } catch (_) { /* private mode */ } }
    if (event.target.name === "cwcDifficulty") { try { localStorage.setItem(LEVEL_KEY, event.target.value); } catch (_) { /* private mode */ } }
  });

  /* ---------- playing and simulating ---------- */
  function routeStageFor(f) { return f ? (stageKey(f) === "groups" ? "groups" : stageKey(f)) : "finals"; }
  function simulateNext(no) {
    const f = season.simulateToUser();
    if (f && f.no === no) season.simulateFixture(no);
    /* the next stage's draw waits on other results: play those out */
    let next = season.nextUserFixture();
    if (!next && !season.eliminated() && !season.champion()) next = season.simulateToUser();
    navigate(next ? routeStageFor(next) : season.champion() ? "finals" : lastStageRoute);
  }
  function simulateAll() {
    let guard = 0;
    while (guard++ < 60) {
      const f = season.fixtures().find((x) => !x.result);
      if (!f || !f.homeTeam || !f.awayTeam) break;
      season.simulateFixture(f.no);
    }
    navigate("finals");
  }
  async function playFixture(no, button) {
    const s = await seasonReady;
    if (!s) return;
    const f = s.simulateToUser();
    if (!f || f.no !== no) { renderRoute(); return; }
    if (typeof window.startCwcMatch !== "function") return;
    button.disabled = true;
    const overs = chosenOvers();
    const opp = f.homeTeam === selectedTeam.code ? f.awayTeam : f.homeTeam;
    window.startCwcMatch({
      teamCode: seasonMod.toSquad(selectedTeam.code), oppCode: seasonMod.toSquad(opp), overs, startHour: f.start, difficulty: chosenLevel(),
      knockout: f.stage === "Semi-Finals" || f.stage === "Final", label: `CWC27 · Match ${f.no} · ${f.group || f.stage}`,
      cwc: { no: f.no }, venue: f.venue,
      onComplete(match) { s.record(f.no, match, overs); },
      onExit() { renderRoute(); }
    }).finally(() => { button.disabled = false; });
  }
  /* a fixture left part-way (saved by the match): pick it up with the same
     result hook, if it is still the user's next game */
  async function resumeFixture(saved) {
    const s = await seasonReady;
    const o = saved && saved.options;
    if (!s || !o || !o.cwc || typeof window.startCwcMatch !== "function") return false;
    const f = s.simulateToUser();
    if (!f || f.no !== o.cwc.no) return false;
    return window.startCwcMatch({ ...o, onComplete(match) { s.record(f.no, match, o.overs); }, onExit() { renderRoute(); }, resume: saved }).then(() => true);
  }

  window.addEventListener("hashchange", renderRoute);
  window.CWC27 = {
    resumeFixture,
    open() {
      selectedTeam = readSavedTeam();
      setAppActive(true);
      if (!parseRoute()) navigate(selectedTeam ? "groups" : "team", true);
      else renderRoute();
    },
    close: closeCwc,
    refresh() { if (!cwcApp.hidden) renderRoute(); },
    nextFixtureInfo() {
      const team = readSavedTeam();
      if (!team) return null;
      const sf = season && season.team === team.code ? season.nextUserFixture() : null;
      if (sf) {
        const opp = teamInfo(sf.homeTeam === team.code ? sf.awayTeam : sf.homeTeam);
        return {
          team: { name: team.name, code: team.code, flag: team.flag ? `assets/flags/${team.flag}` : "" },
          opponent: { name: opp.name, code: opp.code, flag: opp.flag ? `assets/flags/${opp.flag}` : "" },
          stage: sf.group || sf.stage, round: typeof sf.round === "number" ? sf.round : sf.round, date: when(sf)
        };
      }
      const match = fixtures.find((item) => (item.stage === "Group Stage" || item.stage === "Super Series") && (item.home === team.code || item.away === team.code));
      if (!match) return { team: { name: team.name, flag: team.flag ? `assets/flags/${team.flag}` : "" }, opponent: null };
      const opponent = teamInfo(match.home === team.code ? match.away : match.home);
      return {
        team: { name: team.name, code: team.code, flag: team.flag ? `assets/flags/${team.flag}` : "" },
        opponent: { name: opponent.name, code: opponent.code, flag: opponent.flag ? `assets/flags/${opponent.flag}` : "" },
        stage: match.group || match.stage,
        round: match.round
      };
    },
    nextFixture() {
      const team = readSavedTeam();
      if (!team) return null;
      const match = fixtures.find((item) => (item.stage === "Group Stage" || item.stage === "Super Series") && (item.home === team.code || item.away === team.code));
      if (!match) return null;
      const opponent = teamInfo(match.home === team.code ? match.away : match.home);
      return `${match.group || match.stage} · Round ${match.round} vs ${opponent.name}`;
    },
    savedTeam() {
      const team = readSavedTeam();
      return team ? { name: team.name, flag: team.flag ? `assets/flags/${team.flag}` : "" } : null;
    }
  };

  if (window.location.hash.startsWith("#/cwc27/")) window.CWC27.open();
})();
