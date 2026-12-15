/* ==========================================================================
   Match input: keyboard, touch and gamepad for the 3D match.

   createInput({ host, ui, $, coarse, isBatting, panelOpen, actions, onDevice })
   actions: { pause, resume, pressTime, shot(type, t), run, back, advance,
              bowl, variation(step), field, side, sideKey(dir), flight }
   Returns { state, currentAim(), mods(), pollPad(), setDevice(kind), dispose() }.
   state.padAim can be set from tests to aim a shot.

   Batting: W A S D (or the arrows / stick) aim, screen-relative, and two keys
   together give the diagonals. Space or J ground shot, K lofted, L defend, H leave.
   Hold Q for the front foot, E for the back foot (neither: from the length),
   Shift (or Q + E) for the sweep family; on a pad LT / RT / both. On touch
   the feet are tapped on for the next shot instead of held, and the centre
   of the ring slides the batter across the crease (state.guard).
   ========================================================================== */
const AIM_KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

export function createInput({ host, ui, $, coarse, isBatting, panelOpen, actions, onDevice = () => {} }) {
  const state = { keys: new Set(), held: new Set(), shift: false, touchAim: null, padAim: { x: 0, y: 0 }, padMods: { front: false, back: false }, touchMods: { foot: null, special: false }, guard: 0, device: coarse ? "touch" : "keyboard" };
  ui.dataset.device = state.device;
  const call = (name, ...args) => { if (actions[name]) actions[name](...args); };

  function setDevice(kind) {
    if (state.device === kind) return;
    state.device = kind;
    ui.dataset.device = kind;
    onDevice(kind);
  }
  function moveFocus(panel, step) {
    const buttons = [...panel.querySelectorAll("button")].filter((b) => !b.closest("[hidden]") && !b.disabled);
    if (!buttons.length) return;
    const index = buttons.indexOf(document.activeElement);
    buttons[(index + step + buttons.length) % buttons.length].focus();
  }

  /* keyboard */
  function onKeyDown(event) {
    if (!host.isConnected || host.hidden) return;
    event.stopImmediatePropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (state.device !== "keyboard") setDevice("keyboard");
    const panel = panelOpen();
    if (panel) {
      if (["ArrowDown", "ArrowRight"].includes(event.key)) { event.preventDefault(); moveFocus(panel, 1); }
      else if (["ArrowUp", "ArrowLeft"].includes(event.key)) { event.preventDefault(); moveFocus(panel, -1); }
      else if (event.key === "Escape" && panel === $("pause")) { event.preventDefault(); call("resume"); }
      return;
    }
    const key = event.key.toLowerCase();
    if (event.key === "Shift") { state.shift = true; return; }
    /* a cutscene or replay is up: Esc / Enter / Space skip it (never the pause menu) */
    if (actions.scene && actions.scene() && (event.key === "Escape" || event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      if (!event.repeat) call("skipScene");
      return;
    }
    if (event.key === "Escape" || key === "p") { event.preventDefault(); call("pause"); return; }
    /* bowling: the left and right arrows put the bowler that side of the
       stumps (over or round the wicket); W A S D move the target */
    if (!isBatting() && (key === "arrowleft" || key === "arrowright")) {
      event.preventDefault();
      if (!event.repeat) call("sideKey", key === "arrowleft" ? -1 : 1);
      return;
    }
    if (AIM_KEYS[key]) { event.preventDefault(); state.keys.add(key); return; }
    if (event.repeat) return;
    if (key === "f") { call("field"); return; }
    if (isBatting()) {
      if (key === "q" || key === "e") { state.held.add(key); return; }      /* footwork, held */
      state.shift = event.shiftKey;
      const t = actions.pressTime(event.timeStamp);
      if (key === " " || key === "j") { event.preventDefault(); call("shot", "ground", t); }
      else if (key === "k") call("shot", "loft", t);
      else if (key === "l") call("shot", "defend", t);
      else if (key === "h") call("leave", t);
      else if (key === "r") call("run");
      else if (key === "t") call("back");
      else if (key === "g") call("advance");
    } else {
      if (key === " ") { event.preventDefault(); call("bowl"); }
      else if (key === "q") call("variation", -1);
      else if (key === "e") call("variation", 1);
      else if (key === "x") call("side");
      else if (key === "v") call("flight");
    }
  }
  function onKeyUp(event) {
    if (host.hidden) return;
    event.stopImmediatePropagation();
    state.keys.delete(event.key.toLowerCase());
    state.held.delete(event.key.toLowerCase());
    if (event.key === "Shift") state.shift = false;
  }
  window.addEventListener("blur", () => { state.keys.clear(); state.held.clear(); state.shift = false; });
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);

  /* touch: an on-screen console pad. The left thumbstick aims; face buttons
     (A B X Y) and shoulders (LB RB) match a real gamepad's layout */
  const aimpad = $("aimpad");
  const knob = aimpad.querySelector(".g-aim-knob");
  const aimzone = $("aimzone");
  function startAim(event, el, floating) {
    setDevice(event.pointerType === "mouse" ? "keyboard" : "touch");
    el.setPointerCapture(event.pointerId);
    let r = aimpad.getBoundingClientRect();
    if (floating) {
      /* a floating stick: its centre jumps to where the thumb landed (kept on screen),
         so the aim never misses because the thumb was a little off the ring */
      const host = aimpad.offsetParent ? aimpad.offsetParent.getBoundingClientRect() : { left: 0, bottom: innerHeight };
      const half = r.width / 2;
      const cx = Math.max(host.left + half + 8, event.clientX), cy = Math.min(host.bottom - half - 8, event.clientY);
      aimpad.style.left = `${cx - half - host.left}px`;
      aimpad.style.bottom = `${host.bottom - cy - half}px`;
      aimpad.classList.add("is-floating");
      r = aimpad.getBoundingClientRect();
    }
    state.touchAim = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2, id: event.pointerId, x: 0, y: 0, el };
    updateTouchAim(event);
  }
  aimpad.addEventListener("pointerdown", (event) => startAim(event, aimpad, false));
  if (aimzone) {
    aimzone.addEventListener("pointerdown", (event) => { if (event.pointerType !== "mouse") startAim(event, aimzone, true); });
    aimzone.addEventListener("pointermove", (event) => updateTouchAim(event));
  }
  function updateTouchAim(event) {
    if (!state.touchAim || event.pointerId !== state.touchAim.id) return;
    let dx = (event.clientX - state.touchAim.cx) / state.touchAim.r, dy = (state.touchAim.cy - event.clientY) / state.touchAim.r;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    state.touchAim.x = dx; state.touchAim.y = dy;
    knob.style.transform = `translate(${dx * 38}px, ${-dy * 38}px)`;
  }
  aimpad.addEventListener("pointermove", updateTouchAim);
  const endTouchAim = (event) => {
    if (state.touchAim && event && event.pointerId !== state.touchAim.id) return;
    state.touchAim = null;
    knob.style.transform = "";
    aimpad.style.left = aimpad.style.bottom = "";
    aimpad.classList.remove("is-floating");
  };
  for (const el of [aimpad, aimzone].filter(Boolean)) {
    el.addEventListener("pointerup", endTouchAim);
    el.addEventListener("pointercancel", endTouchAim);
  }
  const touchLayer = ui.querySelector(".g-touch");
  /* touch footwork is tapped on, not held (a thumb can't hold a foot and play
     a shot): it lasts for the next shot, both feet on means the sweep family */
  const touchHeld = new Set();
  const syncTouchMods = () => {
    const f = touchHeld.has("front"), k = touchHeld.has("back");
    state.touchMods.special = f && k;
    state.touchMods.foot = f && !k ? "front" : k && !f ? "back" : null;
    touchLayer.querySelectorAll("[data-mod]").forEach((b) => b.setAttribute("aria-pressed", String(touchHeld.has(b.dataset.mod))));
  };
  function clearFeet() { if (touchHeld.size) { touchHeld.clear(); syncTouchMods(); } }
  /* the centre of the ring slides the batter across his crease: -1 (screen
     left) to 1 (screen right); a drag moves him, a double tap centres him */
  const guardBtn = touchLayer.querySelector("[data-guard]");
  const showGuard = () => { if (guardBtn) guardBtn.style.setProperty("--g", state.guard.toFixed(3)); };
  function setGuard(v) { state.guard = Math.max(-1, Math.min(1, v)); showGuard(); }
  let guardDrag = null, guardTapAt = 0;
  if (guardBtn) {
    guardBtn.addEventListener("pointerdown", (event) => {
      try { guardBtn.setPointerCapture(event.pointerId); } catch (e) { /* not a live pointer */ }
      guardDrag = { id: event.pointerId, x: event.clientX, from: state.guard, moved: false };
    });
    guardBtn.addEventListener("pointermove", (event) => {
      if (!guardDrag || event.pointerId !== guardDrag.id) return;
      const dx = event.clientX - guardDrag.x;
      if (!guardDrag.moved && Math.abs(dx) < 6) return;
      guardDrag.moved = true;
      setGuard(guardDrag.from + dx / 40);
    });
    const endGuard = (event) => {
      if (!guardDrag || event.pointerId !== guardDrag.id) return;
      if (!guardDrag.moved && event.type === "pointerup") {
        const now = performance.now();
        if (now - guardTapAt < 350) { setGuard(0); guardTapAt = 0; } else guardTapAt = now;
      }
      guardDrag = null;
      guardBtn.classList.remove("is-down");
    };
    guardBtn.addEventListener("pointerup", endGuard);
    guardBtn.addEventListener("pointercancel", endGuard);
  }
  const release = (event) => {
    const b = event.target.closest && event.target.closest("button");
    if (!b) return;
    b.classList.remove("is-down");
  };
  ["pointerup", "pointercancel", "pointerleave", "pointerout"].forEach((t) => touchLayer.addEventListener(t, release));
  touchLayer.addEventListener("contextmenu", (event) => event.preventDefault());
  touchLayer.addEventListener("pointerdown", (event) => {
    const b = event.target.closest("button");
    if (!b) return;
    event.preventDefault();
    b.classList.add("is-down");
    if (navigator.vibrate && event.pointerType === "touch") navigator.vibrate(8);
    setDevice(event.pointerType === "mouse" ? "keyboard" : "touch");
    if (b.dataset.guard) return;
    if (b.dataset.mod) { if (touchHeld.has(b.dataset.mod)) touchHeld.delete(b.dataset.mod); else touchHeld.add(b.dataset.mod); syncTouchMods(); return; }
    if (b.dataset.shot) call("shot", b.dataset.shot, actions.pressTime(event.timeStamp));
    else if (b.dataset.run === "run") call("run");
    else if (b.dataset.run === "back") call("back");
    else if (b.dataset.adv) call("advance");
    else if (b.dataset.leave) call("leave", actions.pressTime(event.timeStamp));
    else if (b.dataset.bowl === "go") call("bowl");
    else if (b.dataset.bowl === "type") call("variation", 1);
    else if (b.dataset.bowl === "prev") call("variation", -1);
    else if (b.dataset.bowl === "side") call("side");
    else if (b.dataset.bowl === "flight") call("flight");
    else if (b.dataset.field) call("field");
  });

  /* gamepad */
  const held = {};
  function pollPad() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    if (!pads.length) { state.padAim.x = state.padAim.y = 0; return; }
    const pad = pads[0];
    const button = (i) => Boolean(pad.buttons[i] && pad.buttons[i].pressed);
    let ax = pad.axes[0] || 0, ay = -(pad.axes[1] || 0);
    if (button(14)) ax = -1; if (button(15)) ax = 1; if (button(12)) ay = 1; if (button(13)) ay = -1;
    const len = Math.hypot(ax, ay);
    state.padAim.x = len > 0.25 ? ax : 0; state.padAim.y = len > 0.25 ? ay : 0;
    const edge = (i) => { const down = button(i); const was = held[i]; held[i] = down; return down && !was; };
    if ([0, 1, 2, 3, 4, 5, 9].some((i) => button(i)) || len > 0.5) setDevice(/054c|playstation|dualsense|dualshock|wireless controller/i.test(pad.id) ? "ps" : "xbox");
    const panel = panelOpen();
    if (panel) {
      if (edge(13) || edge(15)) moveFocus(panel, 1);
      if (edge(12) || edge(14)) moveFocus(panel, -1);
      if (edge(0) && panel.contains(document.activeElement)) document.activeElement.click();
      if ((edge(9) || edge(1)) && panel === $("pause")) call("resume");
      [2, 3, 4, 5, 8].forEach(edge);
      return;
    }
    if (actions.scene && actions.scene()) {
      if (edge(0) || edge(1) || edge(9)) call("skipScene");
      [2, 3, 4, 5, 8, 12, 13, 14, 15].forEach(edge);
      return;
    }
    if (edge(9)) { call("pause"); return; }
    if (edge(8)) call("field");                      /* View / Share: set the field */
    const t = actions.pressTime(pad.timestamp);
    state.padMods.front = button(6) || (pad.buttons[6] && pad.buttons[6].value > 0.4);
    state.padMods.back = button(7) || (pad.buttons[7] && pad.buttons[7].value > 0.4);
    if (isBatting()) {
      if (edge(0)) call("shot", "ground", t);
      if (edge(3)) call("shot", "loft", t);
      if (edge(2)) call("shot", "defend", t);
      if (edge(5)) call("run");
      if (edge(4)) call("back");
      if (edge(1)) call("advance");
      if (edge(13)) call("leave", t);                 /* d-pad down: shoulder arms */
    } else {
      if (edge(0)) call("bowl");
      if (edge(5)) call("variation", 1);
      if (edge(4)) call("variation", -1);
      if (edge(2)) call("side");
      if (edge(1)) call("flight");
    }
    [12, 13, 14, 15].forEach(edge);
  }

  /* footwork and the sweep family for the shot being played */
  function mods() {
    const front = state.held.has("q") || state.padMods.front;
    const back = state.held.has("e") || state.padMods.back;
    const special = state.shift || (front && back) || state.touchMods.special;
    const foot = special ? "front" : front ? "front" : back ? "back" : state.touchMods.foot;
    return { foot, special };
  }
  function currentAim() {
    if (state.touchAim) return { x: state.touchAim.x || 0, y: state.touchAim.y || 0 };
    if (state.padAim.x || state.padAim.y) return { ...state.padAim };
    let x = 0, y = 0;
    for (const key of state.keys) { const v = AIM_KEYS[key]; if (v) { x += v[0]; y += v[1]; } }
    const len = Math.hypot(x, y);
    return len ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  function dispose() {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
  }
  return { state, currentAim, mods, pollPad, setDevice, dispose, clearFeet, setGuard, get device() { return state.device; } };
}
