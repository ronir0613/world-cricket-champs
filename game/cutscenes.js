/* ==========================================================================
   Cutscenes: broadcast-style slideshows while the ball is dead (a fifty or
   hundred, a wicket and the walk-off, a free hit, the card after every over).

   const cs = createCutscenes(root, { photo, reduceMotion });
   await cs.play(slides, { hold })
     slides: [{ kicker, title, sub, photo: { pose, kit, skin, role } | null,
                card: html (in place of a photo), ms }]
     hold:   optional () => ({ busy, done }) - while it says busy (a long
             commentary line is playing) the last slide stays up, up to 40 s.
   cs.skip()   ends the scene now (the Skip button, Enter or Escape)
   cs.open     a scene is showing
   Photos come from game/player-photos.js; one that fails is left out.
   ========================================================================== */
const HOLD_MAX = 40000;

export function createCutscenes(root, { photo = null, reduceMotion = false } = {}) {
  const box = document.createElement("div");
  box.className = "cs-root";
  box.hidden = true;
  box.innerHTML = `
    <div class="cs-frame"><div class="cs-media"></div></div>
    <div class="cs-caption" aria-live="polite"><p class="cs-kicker"></p><h2 class="cs-title"></h2><p class="cs-sub"></p></div>
    <button type="button" class="g-btn cs-skip">Skip</button>`;
  root.appendChild(box);
  const media = box.querySelector(".cs-media");
  const q = (s) => box.querySelector(s);
  let finish = null;
  let token = 0;

  const skip = () => { if (finish) finish(); };
  q(".cs-skip").addEventListener("click", skip);
  const onKey = (e) => {
    if (box.hidden) return;
    if (e.key === "Enter" || e.key === "Escape" || e.key === " ") { e.preventDefault(); e.stopImmediatePropagation(); skip(); }
  };
  window.addEventListener("keydown", onKey, true);

  function show(slide, i) {
    q(".cs-kicker").textContent = slide.kicker || "";
    q(".cs-title").textContent = slide.title || "";
    q(".cs-sub").textContent = slide.sub || "";
    const pane = document.createElement("div");
    pane.className = `cs-pane${slide.card ? " is-card" : ""}${reduceMotion ? "" : i % 2 ? " pan-left" : " pan-right"}`;
    if (slide.card) pane.innerHTML = slide.card;
    else if (slide.src) { const img = new Image(); img.alt = slide.alt || slide.title || ""; img.src = slide.src; pane.appendChild(img); }
    media.querySelectorAll(".cs-pane").forEach((p) => { p.classList.add("is-leaving"); setTimeout(() => p.remove(), 400); });
    media.appendChild(pane);
    requestAnimationFrame(() => pane.classList.add("is-in"));
  }

  async function play(slides, { hold = null } = {}) {
    if (!slides || !slides.length) return;
    if (finish) finish();
    const my = ++token;
    /* render the photos first (cached after the first time) */
    const ready = await Promise.all(slides.map(async (s) => {
      if (!s.photo || !photo) return s.card || !s.photo ? s : null;
      try { return { ...s, src: await photo({ ...s.photo, as: "dataURL", size: 640 }) }; } catch { return s.card ? s : { ...s, card: `<div class="cs-plain">${s.title || ""}</div>` }; }
    }));
    if (my !== token) return;
    const list = ready.filter(Boolean);
    if (!list.length) return;
    box.hidden = false;
    let stopped = false;
    const ended = new Promise((resolve) => { finish = () => { stopped = true; resolve(); }; });
    const wait = (ms) => Promise.race([ended, new Promise((r) => setTimeout(r, ms))]);
    for (let i = 0; i < list.length && !stopped; i++) {
      show(list[i], i);
      await wait(list[i].ms || 2600);
    }
    if (!stopped && hold) {
      const h = hold();
      if (h && h.busy) await Promise.race([ended, h.done, new Promise((r) => setTimeout(r, HOLD_MAX))]);
    }
    if (my === token) {
      finish = null;
      box.hidden = true;
      media.innerHTML = "";
    }
  }

  return {
    play, skip,
    get open() { return !box.hidden; },
    destroy() { skip(); window.removeEventListener("keydown", onKey, true); box.remove(); }
  };
}
