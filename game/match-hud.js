/* ==========================================================================
   Match HUD pieces that only need data: control hints, the how-to list and
   scorecards. The session owns the DOM and calls these.
   ========================================================================== */
const HINTS = {
  bat: {
    keyboard: [["W A S D", "Aim"], ["Q / E", "Front / back foot"], ["Shift", "Sweep"], ["Space", "Ground"], ["K", "Loft"], ["L", "Defend"], ["H", "Leave"], ["G", "Charge"], ["R", "Run"], ["T", "Cancel run"], ["Esc", "Pause"]],
    xbox: [["Left stick", "Aim"], ["LT / RT", "Front / back foot"], ["A", "Ground"], ["Y", "Loft"], ["X", "Defend"], ["D-pad down", "Leave"], ["B", "Charge"], ["RB", "Run"], ["LB", "Cancel run"], ["Menu", "Pause"]],
    ps: [["Left stick", "Aim"], ["L2 / R2", "Front / back foot"], ["✕", "Ground"], ["△", "Loft"], ["□", "Defend"], ["D-pad down", "Leave"], ["○", "Charge"], ["R1", "Run"], ["L1", "Cancel run"], ["Options", "Pause"]],
    touch: []
  },
  bowl: {
    keyboard: [["W A S D", "Move target"], ["Q / E", "Delivery"], ["← / →", "Over / round"], ["V", "Flight", "spin"], ["Space", "Bowl, then release"], ["F", "Field"], ["Esc", "Pause"]],
    xbox: [["Left stick", "Move target"], ["LB / RB", "Delivery"], ["X", "Over / round"], ["B", "Flight", "spin"], ["A", "Bowl, then release"], ["View", "Field"], ["Menu", "Pause"]],
    ps: [["Left stick", "Move target"], ["L1 / R1", "Delivery"], ["□", "Over / round"], ["○", "Flight", "spin"], ["✕", "Bowl, then release"], ["Share", "Field"], ["Options", "Pause"]],
    touch: []
  }
};

export function renderHints($, role, device, kind = "pace") {
  /* a hint marked for spin only shows for a spinner */
  const list = (HINTS[role][device] || HINTS[role].keyboard).filter((h) => !h[2] || h[2] === kind);
  $("hints").innerHTML = list.map(([key, label]) => `<span><kbd>${key}</kbd>${label}</span>`).join("");
  $("batButtons").hidden = role !== "bat";
  $("bowlButtons").hidden = role !== "bowl";
  const kb = device === "keyboard", tp = device === "touch";
  $("howto").innerHTML = [
    `<li><b>Batting:</b> aim with ${tp ? "the left pad" : kb ? "W A S D" : "the left stick"} (down is straight back past the bowler, up is behind you; combine two for the angles between) and time your shot. Hold ${tp || !kb ? "LT or RT" : "Q or E"} to choose front or back foot, both ${kb ? "(or Shift) " : ""}to sweep, reverse sweep or scoop. Every stroke is listed under Controls in the pause menu. Lofted shots can be caught. Press ${tp ? "Charge" : kb ? "G" : "B / ○"} as the bowler runs in to come down the track: easier to reach a spinner, but miss and the keeper can stump you.</li>`,
    `<li><b>Reviews:</b> one review per side per innings. When a decision goes against you, choose Review or Accept before the timer runs out; an umpire's call keeps the review.</li>`,
    `<li><b>Running:</b> press ${tp ? "Run" : kb ? "R" : "RB / R1"} to call a run, again while running to go for another, and ${tp ? "Back" : kb ? "T" : "LB / L1"} early in a run to send your partner back. Short of the crease when the ball hits the stumps is out.</li>`,
    `<li><b>Bowling:</b> move the yellow target to where the ball should pitch, pick a delivery (a seamer has seam, swing, cutters and a slower ball; a spinner his stock ball and the arm ball), choose over or round the wicket${kb ? " with the left and right arrows" : ""}, press ${tp ? "Bowl" : kb ? "Space" : "A / ✕"} to run in, then press again with the marker in the green to release. Way off is a wide or a no-ball.</li>`
  ].join("");
}

/* "Press R to run" in the right words for the device */
export function runKey(device) {
  return device === "touch" ? "Tap Run to run" : `Press ${device === "keyboard" ? "R" : device === "ps" ? "R1" : "RB"} to run`;
}

const figures = (b) => `${Math.floor(b.balls / 6)}.${b.balls % 6}-${b.runs}-${b.wkts}`;

/* One innings' card: batters with how out, extras, bowling figures. */
export function scorecardHtml(match, inn, teams) {
  const batRows = inn.batters.filter((b, i) => b.balls || b.out || i === inn.striker || i === inn.nonStriker).map((b) =>
    `<tr><th scope="row">${b.name}</th><td>${b.out || "not out"}</td><td>${b.runs}</td><td>${b.balls}</td></tr>`).join("");
  const bowling = (inn.bowling || []).filter((b) => b.balls || b.runs).map((b) => `${b.name} ${figures(b)}`).join(" · ");
  return `
      <section class="m-card">
        <h3>${inn.super ? `Super over${inn.super > 1 ? ` ${inn.super}` : ""} · ` : ""}${teams[inn.bat].name} ${inn.runs}/${inn.wkts} <small>(${match.oversText(inn)} ov${inn.extras ? ` · ${inn.extras} extras` : ""})</small></h3>
        <table><thead><tr><th scope="col">Batter</th><th scope="col"></th><th scope="col">R</th><th scope="col">B</th></tr></thead><tbody>${batRows}</tbody></table>
        <p class="m-bowling">${bowling}</p>
      </section>`;
}

/* The full scorecard: batting (each name over how he got out), a strip with
   extras, total and the stand, the fall of wickets and who is still to come,
   and the bowling. Rows carry --i so a card shown at a break can bring them in
   one after another. */
export function fullCardHtml(match, inn, teams) {
  const sr = (b) => (b.balls ? (b.runs * 100 / b.balls).toFixed(1) : "-");
  const econ = (b) => (b.balls ? (b.runs * 6 / b.balls).toFixed(2) : "-");
  const live = !inn.done;
  const atCrease = (i) => live && (i === inn.striker || i === inn.nonStriker);
  const batted = inn.batters.map((b, i) => ({ b, i })).filter(({ b, i }) => b.balls || b.out || atCrease(i));
  const toCome = inn.batters.filter((b, i) => !b.balls && !b.out && !atCrease(i));
  let row = 0;
  const bat = batted.map(({ b, i }) => {
    const cls = [atCrease(i) && "is-in", live && i === inn.striker && "is-strike", b.runs >= 100 ? "is-100" : b.runs >= 50 ? "is-50" : ""].filter(Boolean).join(" ");
    return `<tr style="--i:${row++}"${cls ? ` class="${cls}"` : ""}><th scope="row"><b>${b.name}</b><small>${b.out || (live ? "batting" : "not out")}</small></th>
    <td class="m-full-r">${b.runs}</td><td>${b.balls}</td><td>${b.fours}</td><td>${b.sixes}</td><td>${sr(b)}</td></tr>`;
  }).join("");
  const x = inn.extrasBy || {};
  const overs = match.oversText(inn);
  const rr = inn.legal ? (inn.runs * 6 / inn.legal).toFixed(2) : "0.00";
  const p = inn.partnership || { runs: 0, balls: 0 };
  const sum = [
    ["Extras", `${inn.extras}`, `b ${x.byes || 0} · lb ${x.legbyes || 0} · w ${x.wides || 0} · nb ${x.noballs || 0}`],
    ["Total", `${inn.runs}/${inn.wkts}${inn.declared ? "d" : ""}`, `${overs} overs · RR ${rr}`],
    live ? ["Partnership", `${p.runs}`, `off ${p.balls} ball${p.balls === 1 ? "" : "s"}`] : null
  ].filter(Boolean).map(([k, v, small]) => `<div style="--i:${row++}"><dt>${k}</dt><dd>${v}<small>${small}</small></dd></div>`).join("");
  const fow = (inn.fow || []).map((f) => `<li style="--i:${row++}"><b>${f.wkts}-${f.runs}</b>${f.batter.split(" ").slice(-1)[0]}<small>${Math.floor(f.balls / 6)}.${f.balls % 6}</small></li>`).join("");
  const bowl = (inn.bowling || []).filter((b) => b.balls || b.runs).map((b) => `<tr style="--i:${row++}"${live && inn.bowler && inn.bowler.name === b.name ? ' class="is-in"' : ""}><th scope="row"><b>${b.name}</b></th>
    <td>${Math.floor(b.balls / 6)}.${b.balls % 6}</td><td>${b.maidens || 0}</td><td>${b.runs}</td><td class="m-full-r">${b.wkts}</td><td>${econ(b)}</td></tr>`).join("");
  return `
    <section class="m-full">
      <div class="m-full-bat">
        <h3 class="m-full-h"><span>Batting</span>${teams[inn.bat].name}</h3>
        <table><thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead>
        <tbody>${bat}</tbody></table>
        <dl class="m-full-sum">${sum}</dl>
        ${fow ? `<div class="m-full-list"><h4>Fall of wickets</h4><ol class="m-full-fow">${fow}</ol></div>` : ""}
        ${toCome.length ? `<div class="m-full-list" style="--i:${row++}"><h4>Yet to bat</h4><p class="m-full-next">${toCome.map((b) => `<span>${b.name}</span>`).join("")}</p></div>` : ""}
      </div>
      <div class="m-full-bowl">
        <h3 class="m-full-h"><span>Bowling</span>${teams[inn.bowl].name}</h3>
        <table><thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">M</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Econ</th></tr></thead>
        <tbody>${bowl || `<tr><td class="m-full-none" colspan="6">Yet to bowl</td></tr>`}</tbody></table>
      </div>
    </section>`;
}
