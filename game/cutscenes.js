/* ==========================================================================
   Cutscenes: broadcast-style cinematic shots while the ball is dead (a wicket
   and the walk-off, a fifty or hundred, a free hit, the end of an over).
   The pictures are the match itself: each slide's `shot` is handed to
   onShot(), which points the 3D camera and sets the players moving; this
   module only adds the letterbox bars and a lower-third caption.

   const cs = createCutscenes(root, { onShot, onEnd, reduceMotion });
   await cs.play(slides, { hold })
     slides: [{ kicker, title, sub, shot: { ... } , card: html (shown as a
                panel beside the caption), ms }]
     hold:   optional () => ({ busy, done }) - while it says busy (a long
             commentary line is playing) the last shot stays up, up to 40 s.
   onShot(shot, slide)  set up the 3D shot (camera, who plays what)
   onEnd()              everything back to the match camera
   cs.skip()   ends the scene now (the Skip button, Enter or Escape)
   cs.open     a scene is showing
   ========================================================================== */
const HOLD_MAX = 40000;

export function createCutscenes(root, { onShot = null, onEnd = null, reduceMotion = false } = {}) {
  const box = document.createElement("div");
  box.className = "cs-root";
  box.hidden = true;
  box.innerHTML = `
    <div class="cs-bar cs-bar-top"></div><div class="cs-bar cs-bar-bottom"></div>
    <div class="cs-lower" aria-live="polite">
      <div class="cs-caption"><p class="cs-kicker"></p><h2 class="cs-title"></h2><p class="cs-sub"></p></div>
      <div class="cs-panel"></div>
    </div>
    <button type="button" class="g-btn cs-skip">Skip <kbd class="cs-key">Space</kbd></button>`;
  root.appendChild(box);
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

  function show(slide) {
    const lower = q(".cs-lower");
    lower.classList.remove("is-in");
    void lower.offsetWidth;
    q(".cs-kicker").textContent = slide.kicker || "";
    q(".cs-title").textContent = slide.title || "";
    q(".cs-sub").textContent = slide.sub || "";
    q(".cs-panel").innerHTML = slide.card || "";
    q(".cs-panel").hidden = !slide.card;
    lower.classList.add("is-in");
    if (onShot) { try { onShot(slide.shot || { kind: "wide" }, slide); } catch (error) { console.error(error); } }
  }

  async function play(slides, { hold = null } = {}) {
    if (!slides || !slides.length) return;
    if (finish) finish();
    const my = ++token;
    box.hidden = false;
    root.classList.add("cs-on");                 /* the HUD steps aside */
    box.classList.toggle("is-still", !!reduceMotion);
    let stopped = false;
    const ended = new Promise((resolve) => { finish = () => { stopped = true; resolve(); }; });
    const wait = (ms) => Promise.race([ended, new Promise((r) => setTimeout(r, ms))]);
    for (let i = 0; i < slides.length && !stopped; i++) {
      show(slides[i]);
      await wait(slides[i].ms || 3000);
    }
    if (!stopped && hold) {
      const h = hold();
      if (h && h.busy) await Promise.race([ended, h.done, new Promise((r) => setTimeout(r, HOLD_MAX))]);
    }
    if (my === token) {
      finish = null;
      box.hidden = true;
      root.classList.remove("cs-on");
      if (onEnd) onEnd();
    }
  }

  return {
    play, skip,
    get open() { return !box.hidden; },
    destroy() { skip(); window.removeEventListener("keydown", onKey, true); box.remove(); }
  };
}
