/* ==========================================================================
   Field view: a small live map of the ground (top right) and the field
   editor (F between balls). Drawn in metres, batter's end at the top, as the
   broadcast camera sees it: off side on the left for a right-hander.

   createFieldMap(root, { onDone })
     update(fielders, batters, ball)   positions { x, z } each frame
     edit({ spots, preset, limit, format, overText, readOnly })  opens the editor
     close()
   ========================================================================== */
import { FIELD_PRESETS, CIRCLE_R, insideCircle, enforceCircle } from "./fielding.js?v=7";
import { PITCH } from "./ball.js?v=11";

const NS = "http://www.w3.org/2000/svg";
const MID = PITCH.length / 2;
const BOUNDARY = PITCH.boundary;
const svgY = (z) => z - MID;

function groundSvg(className, extent) {
  return `
    <svg class="${className}" viewBox="${-extent} ${-extent} ${extent * 2} ${extent * 2}" aria-hidden="true">
      <circle cx="0" cy="0" r="${BOUNDARY}" class="fm-ground"/>
      <rect x="${-CIRCLE_R}" y="${-MID - CIRCLE_R}" width="${CIRCLE_R * 2}" height="${PITCH.length + CIRCLE_R * 2}" rx="${CIRCLE_R}" class="fm-circle"/>
      <rect x="-1.5" y="${-MID}" width="3" height="${PITCH.length}" class="fm-pitch"/>
      <g class="fm-players"></g>
    </svg>`;
}

export function createFieldMap(root, { onDone = () => {} } = {}) {
  /* the live mini map */
  const mini = document.createElement("div");
  mini.className = "fm-mini";
  mini.innerHTML = groundSvg("fm-svg", BOUNDARY + 2);
  root.append(mini);
  const miniPlayers = mini.querySelector(".fm-players");
  const dots = [];
  function dot(i, cls, r) {
    if (!dots[i]) {
      const c = document.createElementNS(NS, "circle");
      miniPlayers.append(c);
      dots[i] = c;
    }
    dots[i].setAttribute("class", cls);
    dots[i].setAttribute("r", r);
    return dots[i];
  }
  function update(fielders, batters, ball) {
    let i = 0;
    for (const f of fielders) { const d = dot(i++, `fm-fielder${f.role === "keeper" ? " is-keeper" : ""}`, 2.6); d.setAttribute("cx", f.x.toFixed(1)); d.setAttribute("cy", svgY(f.z).toFixed(1)); }
    for (const b of batters) { const d = dot(i++, "fm-batter", 2.6); d.setAttribute("cx", b.x.toFixed(1)); d.setAttribute("cy", svgY(b.z).toFixed(1)); }
    if (ball) { const d = dot(i++, "fm-ball", 2); d.setAttribute("cx", ball.x.toFixed(1)); d.setAttribute("cy", svgY(ball.z).toFixed(1)); }
    for (; i < dots.length; i++) dots[i].setAttribute("r", 0);
  }

  /* the editor */
  const panel = document.createElement("div");
  panel.className = "g-panel fm-editor";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Set the field");
  root.append(panel);
  let state = null;

  function edit({ spots, names = [], preset, limit, overText = "", readOnly = false, keeper, bowler }) {
    state = { spots: spots.map((s) => ({ ...s })), names, preset, limit, readOnly, keeper, bowler };
    panel.innerHTML = `
      <p class="g-kicker">${readOnly ? "The field" : "Set the field"}${overText ? ` · ${overText}` : ""}</p>
      <div class="fm-edit-body">
        <div class="fm-edit-map">${groundSvg("fm-svg fm-svg-big", BOUNDARY + 4)}</div>
        <div class="fm-edit-side">
          ${readOnly ? `<p class="g-sub">The fielding captain sets the field. Look for the gaps.</p>` : `
          <div class="fm-presets" role="group" aria-label="Field presets">
            ${Object.entries(FIELD_PRESETS).map(([id, p]) => `<button type="button" class="g-btn fm-preset${id === preset ? " is-on" : ""}" data-preset="${id}" aria-pressed="${id === preset}">${p.label}</button>`).join("")}
          </div>
          <p class="fm-count" data-fm="count"></p>
          <p class="g-sub fm-tip">Drag a fielder to move him. Powerplay rules limit how many can stand outside the circle.</p>`}
          <div class="g-actions">${readOnly ? `<button type="button" class="g-btn g-btn-primary" data-fm="close">Back to the game</button>` : `<button type="button" class="g-btn g-btn-primary" data-fm="done">Done</button><button type="button" class="g-btn" data-fm="close">Cancel</button>`}</div>
        </div>
      </div>`;
    panel.hidden = false;
    draw();
    panel.querySelector("button").focus();
  }

  function draw() {
    const g = panel.querySelector(".fm-players");
    const fixed = [];
    if (state.keeper) fixed.push(`<circle class="fm-fielder is-keeper" cx="${state.keeper.x}" cy="${svgY(state.keeper.z)}" r="2.4"/>`);
    if (state.bowler) fixed.push(`<circle class="fm-fielder is-keeper" cx="${state.bowler.x}" cy="${svgY(state.bowler.z)}" r="2.4"/>`);
    g.innerHTML = fixed.join("") + state.spots.map((s, i) => {
      const out = !insideCircle(s);
      return `<g class="fm-spot${out ? " is-out" : ""}${state.readOnly ? "" : " is-drag"}" data-i="${i}" transform="translate(${s.x.toFixed(1)} ${svgY(s.z).toFixed(1)})">
        <circle r="4.2" class="fm-hit"/><circle r="2.6" class="fm-fielder"/>
        <text y="7.6" class="fm-label">${state.names[i] || s.name}</text><title>${s.name}</title></g>`;
    }).join("");
    const count = panel.querySelector('[data-fm="count"]');
    if (count) {
      const outside = state.spots.filter((s) => !insideCircle(s)).length;
      count.textContent = `Outside the circle: ${outside} of ${state.limit} allowed`;
      count.classList.toggle("is-over", outside > state.limit);
      panel.querySelector('[data-fm="done"]').disabled = outside > state.limit;
    }
  }

  /* drag a fielder */
  let drag = null;
  panel.addEventListener("pointerdown", (event) => {
    const spot = event.target.closest(".fm-spot.is-drag");
    if (!spot) return;
    event.preventDefault();
    const svg = panel.querySelector(".fm-svg-big");
    drag = { i: Number(spot.dataset.i), svg, id: event.pointerId };
    svg.setPointerCapture(event.pointerId);
  });
  panel.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const pt = drag.svg.createSVGPoint();
    pt.x = event.clientX; pt.y = event.clientY;
    const p = pt.matrixTransform(drag.svg.getScreenCTM().inverse());
    let x = p.x, z = p.y + MID;
    const r = Math.hypot(x, z - MID);
    if (r > BOUNDARY - 4) { x *= (BOUNDARY - 4) / r; z = MID + (z - MID) * (BOUNDARY - 4) / r; }
    if (Math.abs(x) < 2.5 && z > -1 && z < PITCH.length + 1) x = x < 0 ? -2.5 : 2.5;   /* off the pitch */
    Object.assign(state.spots[drag.i], { x, z, name: state.spots[drag.i].name });
    state.preset = "custom";
    panel.querySelectorAll(".fm-preset").forEach((b) => { b.classList.remove("is-on"); b.setAttribute("aria-pressed", "false"); });
    draw();
  });
  const endDrag = () => { drag = null; };
  panel.addEventListener("pointerup", endDrag);
  panel.addEventListener("pointercancel", endDrag);

  panel.addEventListener("click", (event) => {
    const p = event.target.closest("[data-preset]");
    if (p) {
      state.preset = p.dataset.preset;
      state.spots = enforceCircle(FIELD_PRESETS[state.preset].spots, state.limit);
      panel.querySelectorAll(".fm-preset").forEach((b) => { const on = b === p; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); });
      draw();
      return;
    }
    const act = event.target.closest("[data-fm]");
    if (!act) return;
    if (act.dataset.fm === "done") { const s = state; close(); onDone(s.spots, s.preset); }
    if (act.dataset.fm === "close") close();
  });
  function close() { panel.hidden = true; state = null; }

  return { update, edit, close, panel, get open() { return !panel.hidden; } };
}
