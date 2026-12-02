/* ==========================================================================
   Match HUD pieces that only need data: control hints, the how-to list and
   scorecards. The session owns the DOM and calls these.
   ========================================================================== */
const HINTS = {
  bat: {
    keyboard: [["W A S D", "Aim"], ["Q / E", "Front / back foot"], ["Shift", "Sweep"], ["Space", "Ground"], ["K", "Loft"], ["L", "Defend"], ["G", "Charge"], ["R", "Run"], ["T", "Cancel run"], ["V", "Dive"], ["Esc", "Pause"]],
    xbox: [["Left stick", "Aim"], ["LT / RT", "Front / back foot"], ["A", "Ground"], ["Y", "Loft"], ["X", "Defend"], ["B", "Charge"], ["RB", "Run"], ["LB", "Cancel run"], ["Y", "Dive (running)"], ["Menu", "Pause"]],
    ps: [["Left stick", "Aim"], ["L2 / R2", "Front / back foot"], ["✕", "Ground"], ["△", "Loft"], ["□", "Defend"], ["○", "Charge"], ["R1", "Run"], ["L1", "Cancel run"], ["△", "Dive (running)"], ["Options", "Pause"]],
    touch: []
  },
  bowl: {
    keyboard: [["W A S D", "Move target"], ["Q / E", "Delivery"], ["C", "Pace / spin"], ["X", "Over / round"], ["V", "Flight (spin)"], ["Space", "Bowl, then release"], ["F", "Field"], ["Esc", "Pause"]],
    xbox: [["Left stick", "Move target"], ["LB / RB", "Delivery"], ["Y", "Pace / spin"], ["A", "Bowl, then release"], ["View", "Field"], ["Menu", "Pause"]],
    ps: [["Left stick", "Move target"], ["L1 / R1", "Delivery"], ["△", "Pace / spin"], ["✕", "Bowl, then release"], ["Share", "Field"], ["Options", "Pause"]],
    touch: []
  }
};

export function renderHints($, role, device) {
  const list = HINTS[role][device] || HINTS[role].keyboard;
  $("hints").innerHTML = list.map(([key, label]) => `<span><kbd>${key}</kbd>${label}</span>`).join("");
  $("batButtons").hidden = role !== "bat";
  $("bowlButtons").hidden = role !== "bowl";
  const kb = device === "keyboard", tp = device === "touch";
  $("howto").innerHTML = [
    `<li><b>Batting:</b> aim with ${tp ? "the left pad" : kb ? "W A S D" : "the left stick"} (down is straight back past the bowler, up is behind you; combine two for the angles between) and time your shot. Hold ${tp || !kb ? "LT or RT" : "Q or E"} to choose front or back foot, both ${kb ? "(or Shift) " : ""}to sweep, reverse sweep or scoop. Every stroke is listed under Controls in the pause menu. Lofted shots can be caught. Press ${tp ? "Charge" : kb ? "G" : "B / ○"} as the bowler runs in to come down the track: easier to reach a spinner, but miss and the keeper can stump you.</li>`,
    `<li><b>Reviews:</b> one review per side per innings. When a decision goes against you, choose Review or Accept before the timer runs out; an umpire's call keeps the review.</li>`,
    `<li><b>Running:</b> press ${tp ? "Run" : kb ? "R" : "RB / R1"} to call a run, again while running to go for another, and ${tp ? "Back" : kb ? "T" : "LB / L1"} early in a run to send your partner back. Short of the crease when the ball hits the stumps is out.</li>`,
    `<li><b>Bowling:</b> move the yellow target to where the ball should pitch, pick pace or spin and a delivery, press ${tp ? "Bowl" : kb ? "Space" : "A / ✕"} to run in, then press again with the marker in the green to release. Way off is a wide or a no-ball.</li>`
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
