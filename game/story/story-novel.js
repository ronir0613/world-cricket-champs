/* ==========================================================================
   Story Mode's visual-novel screen: a backdrop of the 3D world, the cast as
   rig portraits that talk while their line types out, a text box with a name
   plate, a place card, Auto / Skip / Log and the three-tone choices.

   Same interface as the 3D stage (story-stage.js), so story-ui.js can pick
   either for a beat:
     const novel = await createNovel(host, {
       cast: [{ id, name, short }],            // who may appear
       portrait: (id, mouth) => Promise<url>,  // mouth 0 shut, 1 open
       backdrop: (at) => Promise<url>,         // a location key to a picture
       place: (at) => label or "",             // the place card for a location
       start: at, reduceMotion, onMood })
     await novel.play(lines, { resolve, onChoice });
     novel.destroy();
   A line may carry `at` (a new location) and `mood` (passed to onMood).
   ========================================================================== */
const TONES = { calm: "Calm", balanced: "Balanced", fiery: "Fiery" };
const CPS = 52;                 /* characters a second as a line types out */

export async function createNovel(host, { cast = [], portrait, backdrop, place = () => "", start = "", reduceMotion = false, onMood = () => {} } = {}) {
  const box = document.createElement("div");
  box.className = "vn-root";
  box.innerHTML = `
    <div class="vn-bg" aria-hidden="true"><img class="vn-bg-a" alt=""><img class="vn-bg-b" alt=""></div>
    <div class="vn-shade" aria-hidden="true"></div>
    <div class="vn-people" aria-hidden="true">
      <img class="vn-person vn-left" alt="" hidden><img class="vn-person vn-mid" alt="" hidden><img class="vn-person vn-right" alt="" hidden>
    </div>
    <div class="vn-place" hidden><p class="vn-place-kicker">Story Mode</p><h2 class="vn-place-title"></h2></div>
    <div class="vn-tools">
      <button type="button" class="vn-tool" data-tool="auto" aria-pressed="false">Auto <kbd>A</kbd></button>
      <button type="button" class="vn-tool" data-tool="skip">Skip to choice <kbd>Esc</kbd></button>
      <button type="button" class="vn-tool" data-tool="log" aria-expanded="false" aria-controls="vnLog">Log <kbd>L</kbd></button>
    </div>
    <div class="vn-box" hidden>
      <p class="vn-name"></p>
      <p class="vn-text" aria-hidden="true"></p>
      <span class="vn-next" aria-hidden="true">Enter</span>
    </div>
    <div class="st-choice vn-choice" role="dialog" aria-modal="false" aria-labelledby="vnPrompt" hidden>
      <p class="st-prompt" id="vnPrompt"></p>
      <div class="st-options"></div>
    </div>
    <p class="sr-only vn-said" aria-live="polite"></p>
    <section class="vn-log" id="vnLog" role="dialog" aria-modal="true" aria-labelledby="vnLogTitle" hidden>
      <header class="vn-log-head"><h2 id="vnLogTitle">Conversation so far</h2><button type="button" class="vn-tool" data-tool="log-close">Close <kbd>Esc</kbd></button></header>
      <ol class="vn-log-list"></ol>
    </section>`;
  host.appendChild(box);
  const q = (s) => box.querySelector(s);
  const people = new Map(cast.map((c) => [c.id, c]));
  let running = true;

  /* ---------- pictures: every portrait (shut and open) and the first backdrop up front ---------- */
  const faces = new Map();
  let here = null, front = "a";
  await Promise.all([
    ...cast.map(async (c) => {
      try { faces.set(c.id, [await portrait(c.id, 0), await portrait(c.id, 1)]); } catch (err) { console.warn("story-novel: no portrait for", c.id, err); }
    }),
    showBackdrop(start, true)
  ]);

  /* ---------- backdrop: two layers that crossfade ---------- */
  async function showBackdrop(at, first = false) {
    if (!at || at === here) return;
    here = at;
    let url = "";
    try { url = await backdrop(at); } catch (err) { console.warn("story-novel: no backdrop for", at, err); }
    if (!running || !url) return;
    const next = front === "a" ? "b" : "a";
    const img = q(`.vn-bg-${first ? front : next}`);
    img.src = url;
    try { await img.decode(); } catch (_) { /* shown anyway */ }
    if (first) { img.classList.add("is-on"); return; }
    img.classList.add("is-on");
    q(`.vn-bg-${front}`).classList.remove("is-on");
    front = next;
  }
  function showPlace(label) {
    if (!label) return;
    q(".vn-place-title").textContent = label;
    const card = q(".vn-place");
    card.hidden = true;
    void card.offsetWidth;              /* restart its entrance */
    card.hidden = false;
  }

  /* ---------- portraits: Jake on the left, whoever he's talking to on the right ---------- */
  const slots = { left: null, mid: null, right: null };
  function stagePeople(speaker) {
    /* Jake stays on the left; the newest other speaker takes the right and
       the one before steps back to the middle */
    if (people.has("jake")) slots.left = "jake";
    if (speaker !== "jake" && slots.right !== speaker) {
      if (slots.right) slots.mid = slots.right;
      slots.right = speaker;
    }
    if (slots.mid === speaker) slots.mid = null;
    for (const [slot, id] of Object.entries(slots)) {
      const img = q(`.vn-${slot}`);
      const face = id && faces.get(id);
      if (!face) { img.hidden = true; continue; }
      if (img.dataset.who !== id) { img.src = face[0]; img.dataset.who = id; }
      img.hidden = false;
      img.classList.toggle("is-speaking", id === speaker);
    }
  }
  let mouthTimer = 0;
  function talk(id, on) {
    clearTimeout(mouthTimer);
    const face = faces.get(id);
    const img = [...box.querySelectorAll(".vn-person")].find((i) => i.dataset.who === id);
    if (!face || !img) return;
    if (!on || reduceMotion) { img.src = face[0]; return; }
    let open = false;
    const flap = () => {
      open = !open && Math.random() > 0.15;
      img.src = face[open ? 1 : 0];
      mouthTimer = setTimeout(flap, open ? 90 + Math.random() * 70 : 70 + Math.random() * 90);
    };
    flap();
  }

  /* ---------- input ---------- */
  let advance = null, skipping = false, choosing = null, auto = false, logOpen = false;
  const next = () => { if (advance) advance(); };
  const log = [];
  function setAuto(on) {
    auto = on;
    q('[data-tool="auto"]').setAttribute("aria-pressed", String(on));
    if (on) next();
  }
  function skip() { if (!choosing) { skipping = true; next(); } }
  function toggleLog(open = !logOpen) {
    logOpen = open;
    const panel = q(".vn-log");
    q('[data-tool="log"]').setAttribute("aria-expanded", String(open));
    /* a modal: the scene behind it is out of reach until it closes */
    for (const el of box.querySelectorAll(".vn-tools, .vn-box, .vn-choice, .vn-people")) el.inert = open;
    if (open) {
      q(".vn-log-list").innerHTML = log.length
        ? log.map((l) => `<li><b>${esc(l.who)}</b><span>${esc(l.text)}</span></li>`).join("")
        : `<li class="vn-log-empty">Nothing said yet.</li>`;
      panel.hidden = false;
      panel.querySelector(".vn-log-list").scrollTop = 1e6;
      q('[data-tool="log-close"]').focus();
    } else {
      panel.hidden = true;
      const opt = choosing && q(".st-option");
      (opt || q('[data-tool="log"]')).focus();
    }
  }
  const onKey = (e) => {
    /* the scene owns the keyboard: nothing reaches the menus underneath */
    e.stopImmediatePropagation();
    if (e.repeat && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return; }
    if (logOpen) { if (e.key === "Escape" || e.key.toLowerCase() === "l") { e.preventDefault(); toggleLog(false); } return; }
    if (e.key.toLowerCase() === "l") { e.preventDefault(); toggleLog(true); return; }
    if (choosing) {
      const i = "123".indexOf(e.key);
      if (i >= 0) { e.preventDefault(); choosing(i); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); moveFocus(e.key === "ArrowDown" ? 1 : -1); }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); skip(); }
    else if (e.key.toLowerCase() === "a") { e.preventDefault(); setAuto(!auto); }
    else if (e.key === "Enter" || e.key === " ") {
      /* Enter on a focused tool button is that button's own click */
      if (e.target instanceof HTMLButtonElement && box.contains(e.target)) return;
      e.preventDefault(); next();
    }
  };
  function moveFocus(d) {
    const opts = [...box.querySelectorAll(".st-option")];
    if (!opts.length) return;
    const i = opts.indexOf(document.activeElement);
    opts[(i + d + opts.length) % opts.length].focus();
  }
  document.addEventListener("keydown", onKey, true);
  q(".vn-box").addEventListener("click", next);
  q(".vn-people").addEventListener("click", next);
  q(".vn-shade").addEventListener("click", next);
  box.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tool]");
    if (!t) return;
    const tool = t.dataset.tool;
    if (tool === "auto") setAuto(!auto);
    else if (tool === "skip") skip();
    else if (tool === "log") toggleLog(true);
    else if (tool === "log-close") toggleLog(false);
  });
  /* gamepad: A next / pick, Y log, Start skip, X auto, d-pad through the choices */
  const pads = {};
  let raf = 0;
  function poll() {
    if (!running) return;
    for (const pad of (navigator.getGamepads ? navigator.getGamepads() : []) || []) {
      if (!pad) continue;
      const was = pads[pad.index] || [];
      const now = pad.buttons.map((b) => b.pressed);
      const hit = (i) => now[i] && !was[i];
      if (logOpen) { if (hit(1) || hit(3)) toggleLog(false); }
      else if (choosing) {
        if (hit(12)) moveFocus(-1);
        if (hit(13)) moveFocus(1);
        if (hit(0) && document.activeElement && document.activeElement.dataset.i) choosing(+document.activeElement.dataset.i);
      } else {
        if (hit(0)) next();
        if (hit(9)) skip();
        if (hit(2)) setAuto(!auto);
        if (hit(3)) toggleLog(true);
      }
      pads[pad.index] = now;
    }
    raf = requestAnimationFrame(poll);
  }
  raf = requestAnimationFrame(poll);

  /* wait for the reader: a press, Auto's timer, or a skip */
  const waitFor = (autoMs) => new Promise((resolve) => {
    let done = false, timer = 0;
    const finish = () => { if (done) return; done = true; advance = null; clearTimeout(timer); resolve(); };
    if (skipping) { finish(); return; }
    advance = finish;
    const arm = () => { clearTimeout(timer); if (auto || autoMs < 0) timer = setTimeout(finish, Math.abs(autoMs)); };
    arm();
  });

  /* type a line out; a press shows the rest at once */
  function typeOut(el, text) {
    return new Promise((resolve) => {
      if (reduceMotion || skipping) { el.textContent = text; resolve(); return; }
      let n = 0, timer = 0;
      const t0 = performance.now();
      const finish = () => { clearInterval(timer); el.textContent = text; advance = null; resolve(); };
      advance = finish;
      timer = setInterval(() => {
        n = Math.min(text.length, Math.floor(((performance.now() - t0) / 1000) * CPS));
        el.textContent = text.slice(0, n);
        if (n >= text.length) finish();
      }, 24);
    });
  }

  async function sayLine(line, resolve) {
    if (line.mood) onMood(line.mood);
    if (line.at && line.at !== here) { await showBackdrop(line.at); showPlace(place(line.at)); }
    if (line.who === "caption") {
      showPlace(resolve(line.text));
      q(".vn-said").textContent = resolve(line.text);
      q(".vn-box").hidden = true;
      log.push({ who: "", text: resolve(line.text) });
      await waitFor(-3200);
      return;
    }
    const s = people.get(line.who);
    if (!s) return;
    const text = resolve(line.text);
    log.push({ who: s.short || s.name, text });
    stagePeople(s.id);
    q(".vn-name").textContent = s.id === "jake" ? "You" : s.short || s.name;
    q(".vn-box").hidden = false;
    q(".vn-box").classList.toggle("is-jake", s.id === "jake");
    q(".vn-next").hidden = true;
    /* the whole line once for a screen reader; the typing is for the eyes */
    q(".vn-said").textContent = `${s.id === "jake" ? "You" : s.short || s.name}: ${text}`;
    talk(s.id, true);
    await typeOut(q(".vn-text"), text);
    talk(s.id, false);
    q(".vn-next").hidden = false;
    const words = text.split(/\s+/).length;
    await waitFor(Math.max(1600, 900 + words * 260));
  }

  function ask(choice) {
    if (people.has("jake")) stagePeople("jake");
    for (const img of box.querySelectorAll(".vn-person")) img.classList.toggle("is-speaking", img.dataset.who === "jake");
    q(".vn-box").hidden = true;
    q(".st-prompt").textContent = choice.prompt || "Your reply";
    q(".st-options").innerHTML = choice.options.map((o, i) => `
      <button type="button" class="st-option st-tone-${o.tone}" data-i="${i}">
        <span class="st-option-key" aria-hidden="true">${i + 1}</span>
        <span class="st-option-tone">${TONES[o.tone] || o.tone}</span>
        <span class="st-option-text">${esc(o.text)}</span>
      </button>`).join("");
    q(".vn-choice").hidden = false;
    const first = q(".st-option");
    if (first) first.focus();
    /* an Enter still held from reading on must not pick the focused reply */
    const opened = performance.now();
    return new Promise((resolve) => {
      choosing = (i) => {
        if (!choice.options[i] || performance.now() - opened < 700) return;
        choosing = null;
        q(".vn-choice").hidden = true;
        log.push({ who: "You chose", text: choice.options[i].text });
        resolve(choice.options[i]);
      };
      q(".st-options").onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) choosing(+b.dataset.i); };
    });
  }

  async function play(lines, { resolve = (t) => String(t || ""), onChoice = () => {} } = {}) {
    showPlace(place(start));
    for (const line of lines) {
      if (!running) return;
      if (line.choice) {
        /* a skip runs on to the next choice: choices are never made for you */
        skipping = false;
        const option = await ask(line.choice);
        onChoice(option);
        for (const reply of option.reply || []) { if (!running) return; await sayLine(reply, resolve); }
        continue;
      }
      await sayLine(line, resolve);
    }
    q(".vn-box").hidden = true;
  }

  function destroy() {
    if (!running) return;
    running = false;
    clearTimeout(mouthTimer);
    cancelAnimationFrame(raf);
    document.removeEventListener("keydown", onKey, true);
    box.remove();
  }

  return { play, destroy };
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
