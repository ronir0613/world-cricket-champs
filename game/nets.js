/* ==========================================================================
   Practice Nets in 3D, in a net lane at the training ground (game/net-lane.js
   on the "academy" ground in game/grounds.js):
     Batting practice  "pace" | "spin": you bat against a bowling machine
     Bowling practice  "bowl-pace" | "bowl-spin": you bowl at a net batter,
                       picking the spot and the variation for every ball

   startNets({ drill, level, action, batterKit, batterName, onExit })
   Loaded on demand from features.js, so the menus never pay for Three.js.
   ========================================================================== */
import { graphicsFor, watchFrames } from "./graphics.js";
import * as THREE from "three";
import { PITCH, LEVELS, VARIATIONS, makeRng, planDelivery, planCustomDelivery, releaseFrom, sampleAt, contactPlan, resolveShot, SWING_LEAD } from "./ball.js";
import { cpuTimingSpread } from "./cpu-bat.js";
import { buildNetLanes, buildNetLights, buildBowlingMachine, dressForNets, NETS_KIT } from "./net-lane.js";
import { pickShot, shotSuit } from "./shots.js";
import { makePressClock, timingOffset, TOUCH_WINDOWS } from "./press-time.js";
import { buildWorld, buildBall } from "./world.js";
import { createSquadBatter, createSquadBowler } from "./squad-nets.js";
import { buildFigure, applyPose, batterPose, strokeFor, batterStride, batterFeet, blendFeet, bowlerPose, bowlerZ, bowlerWalk, BATTER_SPOT, KITS } from "./figure.js";

const BALLS = 12;
const BEST_KEY = "world-cricket-champs-nets";
const DRILL_NAMES = { pace: "Facing pace", spin: "Facing spin", "bowl-pace": "Bowling: pace", "bowl-spin": "Bowling: spin" };
/* your pace for each variation (km/h) when you bowl */
const BOWL_SPEED = { seam: 136, in: 132, out: 132, offcut: 128, legcut: 128, slower: 112, off: 86, leg: 84, arm: 92 };

let active = null;

export function startNets(options) {
  if (active) active.destroy();
  active = createSession(options);
  return active;
}

export function readSettings() {
  try { return { sfx: true, sfxVolume: 0.6, reduceMotion: false, ...JSON.parse(localStorage.getItem("wcc-settings") || "{}") }; }
  catch (_) { return { sfx: true, sfxVolume: 0.6, reduceMotion: false }; }
}

function readBest() {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || "{}"); } catch (_) { return {}; }
}
function saveBest(all) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(all)); } catch (_) { /* storage may be blocked */ }
}

/* ---------- Sound: synthesised, no files ---------- */
export function makeAudio(settings) {
  let ctx = null;
  const volume = settings.sfx ? settings.sfxVolume : 0;
  function ensure() {
    if (!volume) return null;
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return null; } }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  }
  function noiseBurst(duration, freq, q, gainValue, when = 0) {
    const a = ensure(); if (!a) return;
    const length = Math.floor(a.sampleRate * duration);
    const buffer = a.createBuffer(1, length, a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3);
    const src = a.createBufferSource(); src.buffer = buffer;
    const filter = a.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = freq; filter.Q.value = q;
    const gain = a.createGain(); gain.gain.value = gainValue * volume;
    src.connect(filter).connect(gain).connect(a.destination);
    src.start(a.currentTime + when);
  }
  function tone(freq, duration, gainValue, type = "sine", when = 0) {
    const a = ensure(); if (!a) return;
    const osc = a.createOscillator(); osc.type = type; osc.frequency.value = freq;
    const gain = a.createGain();
    const t = a.currentTime + when;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(gainValue * volume, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(a.destination);
    osc.start(t); osc.stop(t + duration + 0.02);
  }
  /* Recorded sounds (see assets/sfx/CREDITS.txt; cut by tools/sfx.py). */
  const SFX = new URL("../assets/sfx/", import.meta.url).href;
  const NAMES = ["bat_willow", "bat_hit", "bat_edge", "wood_knock", "step_1", "step_2", "step_3", "step_4", "crowd_wicket",
    "crowd_bed", "crowd_roar", "crowd_cheer", "crowd_ooh", "crowd_groan", "cheer_big", "cheer_small", "crowd_ambience",
    "crowd_claps", "crowd_claps_long"];
  const buffers = {};
  let loading = null, ambience = null, crowdBus = null;
  let lastReaction = 0, chantTimer = null, waveSrcs = [];
  /* a sound placed left or right of the listener (-1 to 1), into the crowd bus */
  function panned(pan) {
    const a = ensure(); if (!a) return null;
    const p = a.createStereoPanner ? a.createStereoPanner() : a.createGain();
    if (p.pan) p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(bus());
    return p;
  }
  /* many hands at once: a few bursts a few milliseconds apart */
  function clap(t, gainValue, to) {
    const a = ensure(); if (!a) return;
    for (let k = 0; k < 4; k++) {
      const len = Math.floor(a.sampleRate * 0.06), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
      const src = a.createBufferSource(); src.buffer = buf;
      const f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1100 + Math.random() * 700; f.Q.value = 0.9;
      const g = a.createGain(); g.gain.value = gainValue * volume * (0.6 + Math.random() * 0.4);
      src.connect(f).connect(g).connect(to);
      src.start(t + Math.random() * 0.035);
    }
  }
  /* A supporters' chant from one side of the ground: the claps,
     "clap clap, clap clap clap", three times over, and a shout at the end.
     (No drum: its low thump read as a stray bass knock under the crowd.) */
  function chant() {
    const a = ensure(); if (!a || a.state !== "running") return;
    const to = panned((Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.4));
    if (!to) return;
    const beat = 60 / (118 + Math.random() * 16), t0 = a.currentTime + 0.1;
    const level = 0.16 + Math.random() * 0.06;
    for (let bar = 0; bar < 3; bar++) {
      const t = t0 + bar * 8 * beat;
      for (const k of [0, 1, 3, 4, 5]) clap(t + k * beat, level, to);
    }
    if (buffers.crowd_cheer) { const src = a.createBufferSource(); src.buffer = buffers.crowd_cheer; const g = a.createGain(); g.gain.value = 0.22 * volume; src.connect(g).connect(to); src.start(t0 + 24 * beat); }
  }
  function load() {
    const a = ensure(); if (!a || loading) return loading;
    loading = Promise.all(NAMES.map((name) =>
      fetch(SFX + name + ".mp3").then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((data) => a.decodeAudioData(data)).then((buf) => { buffers[name] = buf; }).catch(() => {})
    ));
    return loading;
  }
  /* The crowd goes through one bus so the bed can duck under a big roar.
     The bus sits well under the bat and the commentary (CROWD_LEVEL), and is
     spread a little: a left copy and a slightly later, quieter right copy, so
     the crowd feels wide and leans gently to one side, never hard-panned. */
  const CROWD_LEVEL = 0.55;
  function bus() {
    const a = ensure(); if (!a) return null;
    if (!crowdBus) {
      crowdBus = a.createGain(); crowdBus.gain.value = CROWD_LEVEL;
      const side = (pan, gain, delay) => {
        const g = a.createGain(); g.gain.value = gain;
        let node = g;
        if (delay && a.createDelay) { const d = a.createDelay(0.1); d.delayTime.value = delay; g.connect(d); node = d; }
        if (a.createStereoPanner) { const p = a.createStereoPanner(); p.pan.value = pan; node.connect(p); node = p; }
        node.connect(a.destination);
        return g;
      };
      crowdBus.connect(side(-0.4, 0.62, 0));
      crowdBus.connect(side(0.4, 0.42, 0.012));
    }
    return crowdBus;
  }
  function play(name, gainValue, rate = 1, when = 0, to = null) {
    const a = ensure(); if (!a || !buffers[name]) return null;
    const src = a.createBufferSource(); src.buffer = buffers[name]; src.playbackRate.value = rate;
    const gain = a.createGain(); gain.gain.value = gainValue * volume;
    src.connect(gain).connect(to || a.destination);
    src.start(a.currentTime + when);
    return { src, gain };
  }
  const jitter = (n) => 1 + (Math.random() * 2 - 1) * n;
  /* seconds where a buffer's sound starts and ends (skipping encoder silence) */
  function soundSpan(buf) {
    const d = buf.getChannelData(0), n = d.length, th = 0.002;
    let i = 0, j = n - 1;
    while (i < n && Math.abs(d[i]) < th) i++;
    while (j > i && Math.abs(d[j]) < th) j--;
    return [i / buf.sampleRate, (j + 1) / buf.sampleRate];
  }
  /* crowd reactions: a six roars, a four cheers, a wicket cheers lower (the
     fielding side's fans), a near thing draws an "ooh", a let-off a groan */
  const CROWD = {
    six: [["crowd_roar", 1.0], ["crowd_cheer", 0.55]],
    four: [["crowd_cheer", 0.75]],
    wicket: [["crowd_wicket", 0.55]],
    milestone: [["crowd_cheer", 0.7]],
    ooh: [["crowd_ooh", 0.6]],
    groan: [["crowd_groan", 0.65]],
    appeal: [["crowd_ooh", 0.45]]
  };
  /* Applause: many hands, no voices (a Test crowd claps a four, a fifty, a
     wicket). Built once from short filtered bursts, thick in the middle and
     thinning out at the end; varied a little by pitch each time it plays. */
  let applauseBuf = null;
  function applauseBuffer() {
    const a = ensure(); if (!a) return null;
    if (applauseBuf) return applauseBuf;
    const sr = a.sampleRate, dur = 5.5, n = Math.floor(sr * dur);
    const buf = a.createBuffer(2, n, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      const claps = 2600;
      for (let k = 0; k < claps; k++) {
        /* density: a quick swell, a held middle, a long thinning tail */
        const u = Math.random();
        const t = u < 0.7 ? Math.random() * 3.2 : 3.2 + Math.pow(Math.random(), 1.8) * 2.2;
        const env = t < 0.35 ? t / 0.35 : t < 3.2 ? 1 : Math.max(0, 1 - (t - 3.2) / 2.3);
        if (Math.random() > env) continue;
        const at = Math.floor(t * sr), len = Math.floor(sr * (0.012 + Math.random() * 0.02));
        const amp = 0.05 + Math.random() * 0.07;
        /* a clap: a bright crack, quickly damped; a little lowpass by averaging */
        let prev = 0;
        const bright = 0.35 + Math.random() * 0.5;
        for (let i = 0; i < len && at + i < n; i++) {
          const w = Math.random() * 2 - 1;
          prev = prev + (w - prev) * bright;
          d[at + i] += prev * amp * Math.pow(1 - i / len, 3);
        }
      }
    }
    applauseBuf = buf;
    return buf;
  }
  /* applause: the recorded clapping (crowd_claps, or the whole ovation,
     crowd_claps_long), else the synthesized one while it loads */
  function applause(level = 0.6, rate = 1, { long = false } = {}) {
    const a = ensure(); if (!a) return null;
    const rec = buffers[long ? "crowd_claps_long" : "crowd_claps"] || buffers.crowd_claps;
    if (rec) {
      lastReaction = a.currentTime;
      return play(long && buffers.crowd_claps_long ? "crowd_claps_long" : "crowd_claps", level * 1.1, rate * jitter(0.03), 0, bus());
    }
    const buf = applauseBuffer(); if (!buf) return null;
    lastReaction = a.currentTime;
    const src = a.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate * jitter(0.04);
    const hp = a.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 500;
    const pk = a.createBiquadFilter(); pk.type = "peaking"; pk.frequency.value = 2400; pk.gain.value = 3;
    const g = a.createGain(); g.gain.value = level * volume;
    src.connect(hp).connect(pk).connect(g).connect(bus());
    src.start();
    return { src, gain: g };
  }
  /* a Test crowd claps where a white-ball crowd roars */
  let politeCrowd = false;
  const POLITE = { six: [1.0, 0.18], four: [0.75, 0], milestone: [1.0, 0.12], wicket: [0.7, 0.1], ooh: null, groan: null, appeal: null };
  function crowd(kind) {
    const a = ensure(); if (!a) return;
    lastReaction = a.currentTime;
    if (politeCrowd && POLITE[kind]) {
      const [clap, cheer] = POLITE[kind];
      applause(clap);
      if (cheer && buffers.crowd_cheer) play("crowd_cheer", cheer, jitter(0.03), 0.2, bus());
      return;
    }
    const parts = CROWD[kind] || CROWD.four;
    let any = false;
    for (const [name, g] of parts) if (play(name, g, jitter(0.03), 0, bus())) any = true;
    if (!any) {                                   /* older files, or synthesized */
      const old = kind === "six" ? "cheer_big" : "cheer_small";
      if (!play(old, kind === "wicket" ? 0.4 : kind === "six" ? 0.75 : 0.6, 1, 0, bus())) noiseBurst(kind === "six" ? 2.2 : 1.4, 900, 0.4, kind === "six" ? 0.55 : 0.3);
    }
    /* the bed swells with the reaction, then settles */
    if (ambience) {
      const lift = { six: 1.9, four: 1.45, wicket: 1.25, milestone: 1.4 }[kind] || 1.1;
      const g = ambience.gain.gain, t = a.currentTime, base = ambience.level * (ambience.mult || 1);
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(base * lift, t + 0.4); g.linearRampToValueAtTime(base, t + 5);
    }
  }
  return {
    unlock() { ensure(); load(); },
    bat(quality) {
      /* the willow hit, sweeter and deeper from the middle; the old knock under it for body */
      const rate = 1.1 - quality * 0.18;
      const hit = play("bat_willow", 0.7 + quality * 0.45, rate * jitter(0.03));
      play("bat_hit", hit ? 0.25 + quality * 0.2 : 0.55 + quality * 0.5, 1.12 - quality * 0.2);
      if (!hit && !buffers.bat_hit) { noiseBurst(0.09, 1400 + quality * 900, 1.4, 1.1); tone(520 + quality * 260, 0.07, 0.35, "triangle"); }
      /* weight: a short low thump through the body of the bat, fuller from the middle */
      tone(88 + quality * 30, 0.12, 0.25 + quality * 0.35, "sine");
      noiseBurst(0.07, 180 + quality * 60, 0.8, 0.35 + quality * 0.3);
    },
    edge(level = 0.5) { if (!play("bat_edge", 0.35 + level * 0.6, 1.25 * jitter(0.05)) && !play("bat_hit", 0.3, 1.55)) noiseBurst(0.06, 2600, 3, 0.6); },
    stumps() {
      /* wood on wood: the ball, then the stumps and bails knocking and clattering */
      if (buffers.wood_knock) {
        play("wood_knock", 1.0, 0.85);
        for (let i = 0; i < 5; i++) play("wood_knock", 0.75 - i * 0.12, jitter(0.25) * (1 + i * 0.08), 0.03 + i * 0.045 + Math.random() * 0.03);
        noiseBurst(0.12, 1800, 1.2, 0.25, 0.02);
      } else { noiseBurst(0.22, 700, 0.9, 1); tone(240, 0.18, 0.3, "square"); }
    },
    pad() { noiseBurst(0.08, 380, 1, 0.8); tone(140, 0.07, 0.25, "sine"); },
    /* the bowling machine firing: the wheels' whirr, then the ball punched out */
    machine() { noiseBurst(0.35, 1900, 2.5, 0.12); noiseBurst(0.07, 520, 1.2, 0.7, 0.3); tone(110, 0.08, 0.2, "sine", 0.3); },
    /* the run-up: a footfall per stride, quickening into the crease */
    runUp(seconds, spin = false) {
      const a = ensure();
      const steps = ["step_1", "step_2", "step_3", "step_4"].filter((n) => buffers[n]);
      if (!a || !steps.length) return;
      /* soft and a little muffled, under the crowd: dry footfalls taken in turn */
      const lp = a.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
      lp.connect(a.destination);
      const strides = spin ? 6 : 14;
      const start = Math.max(0, seconds - strides * (spin ? 0.3 : 0.3));
      for (let i = 0; i < strides; i++) {
        const k = i / (strides - 1);
        /* the footfalls close up as he gathers pace */
        const t = start + (seconds - start) * (1 - Math.pow(1 - k, spin ? 1.2 : 1.7));
        play(steps[i % steps.length], (0.1 + k * 0.16) * (spin ? 0.8 : 1), jitter(0.05), t, lp);
      }
      /* the front foot lands at the crease */
      play(steps[strides % steps.length], spin ? 0.25 : 0.32, 0.85, seconds - 0.02, lp);
    },
    cheer(big) { crowd(big ? "six" : "four"); },
    /* hold the crowd bed at mult x its level (the teams walking out), ramping over seconds */
    swell(mult = 1, seconds = 2) {
      const a = ensure(); if (!a || !ambience) return;
      const g = ambience.gain.gain, t = a.currentTime;
      ambience.mult = mult;
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(ambience.level * mult, t + seconds);
    },
    crowd,
    /* the supporters chant now and then when play is quiet (the match turns this on) */
    chants(on = true) {
      clearInterval(chantTimer); chantTimer = null;
      if (!on) return;
      let next = 25 + Math.random() * 30;
      chantTimer = setInterval(() => {
        const a = ensure(); if (!a || a.state !== "running") return;
        if (a.currentTime - lastReaction < 12) return;          /* not over a cheer */
        if ((next -= 1) > 0) return;
        chant();
        next = 40 + Math.random() * 50;
      }, 1000);
    },
    chant,
    /* the Mexican wave: a rolling cheer that travels round, left to right and back */
    wave(seconds) {
      const a = ensure();
      for (const s of waveSrcs) { try { s.stop(); } catch (_) { /* done */ } }
      waveSrcs = [];
      if (!a || !seconds || !buffers.crowd_cheer) return;
      lastReaction = a.currentTime;
      for (let t = 0; t < seconds; t += 1.6) {
        const to = panned(Math.sin((t / seconds) * Math.PI * 2.2) * 0.85);
        const src = a.createBufferSource(); src.buffer = buffers.crowd_cheer; src.playbackRate.value = jitter(0.05);
        const g = a.createGain(), at = a.currentTime + t;
        g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.2 * volume, at + 0.5); g.gain.linearRampToValueAtTime(0.0001, at + 2.4);
        src.connect(g).connect(to); src.start(at); src.stop(at + 2.6);
        waveSrcs.push(src);
      }
    },
    tick() { tone(880, 0.05, 0.08); },
    startAmbience() {
      const a = ensure(); if (!a) return;
      load().then(() => {
        const name = buffers.crowd_bed ? "crowd_bed" : "crowd_ambience";
        if (ambience || !buffers[name]) return;
        const src = a.createBufferSource(); src.buffer = buffers[name]; src.loop = true;
        /* MP3 pads the start and end with a little silence: loop only the sound,
           or the crowd drops out for a moment every time round */
        const [from, to] = soundSpan(buffers[name]);
        src.loopStart = from; src.loopEnd = to;
        const level = (name === "crowd_bed" ? 0.38 : 0.45) * volume;
        const gain = a.createGain(); gain.gain.setValueAtTime(0.0001, a.currentTime); gain.gain.linearRampToValueAtTime(level, a.currentTime + 1.5);
        src.connect(gain).connect(bus()); src.start(0, from);
        ambience = { src, gain, level };
      });
    },
    applause,
    /* A boundary on its way. The shot is known to reach the rope `seconds`
       from now, so the noise builds the whole way there, an even S-curve
       from nothing to the peak as it crosses (no cheer jumping in at the
       rope), holds a moment and settles. A white-ball crowd: a second copy
       of the bed rising to a roar, the cheer (and a six's roar) faded in
       under it; a Test crowd: the clapping, rising the same way. */
    boundary(seconds, { six = false } = {}) {
      const a = ensure(); if (!a) return false;
      const t0 = a.currentTime, peakAt = t0 + Math.max(0.8, seconds);
      lastReaction = peakAt;
      const curve = (from, to, n = 96) => Float32Array.from({ length: n }, (_, i) => { const k = i / (n - 1); return from + (to - from) * k * k * (3 - 2 * k); });
      /* (a value curve may not share its start time with another event, so the start level is set as the plain value) */
      const rise = (g, from, to, start, end) => { g.gain.value = from; g.gain.setValueCurveAtTime(curve(from, to), start, Math.max(0.05, end - start)); };
      const settle = (g, peak, at, hold, down) => { g.gain.setValueAtTime(peak, at + hold); g.gain.linearRampToValueAtTime(0.0001, at + hold + down); };
      let any = false;
      const layer = (name, level, start, { loop = false, offset = 0, rate = 1, hold = 0.8, down = 4.5 } = {}) => {
        if (!buffers[name]) return;
        const src = a.createBufferSource(); src.buffer = buffers[name]; src.loop = loop; src.playbackRate.value = rate * jitter(0.03);
        const g = a.createGain();
        const peak = level * volume;
        rise(g, 0.0001, peak, start, peakAt);
        settle(g, peak, peakAt, hold, down);
        src.connect(g).connect(bus());
        src.start(start, offset);
        src.stop(peakAt + hold + down + 0.1);
        any = true;
      };
      if (politeCrowd) {
        /* the claps start a little before the rope and build into it */
        layer("crowd_claps", six ? 1.15 : 0.95, Math.max(t0, peakAt - 1.6), { hold: 1.2, down: 5 });
      } else {
        if (buffers.crowd_bed) layer("crowd_bed", six ? 0.85 : 0.6, t0, { loop: true, offset: Math.random() * 30, rate: 1.04, hold: 0.6, down: 4 });
        layer("crowd_cheer", six ? 0.75 : 0.7, Math.max(t0, peakAt - 1.1), { hold: 0.5, down: 3.5 });
        if (six) layer("crowd_roar", 0.9, Math.max(t0, peakAt - 0.9), { hold: 0.6, down: 3 });
      }
      /* the bed itself lifts along with it, then comes back down */
      if (ambience) {
        const g = ambience.gain.gain, base = ambience.level * (ambience.mult || 1), lift = six ? 1.9 : 1.45;
        const from = g.value;
        g.cancelScheduledValues(t0); g.value = from;
        g.setValueCurveAtTime(curve(from, base * lift), t0, peakAt - t0);
        g.setValueAtTime(base * lift, peakAt + 0.6); g.linearRampToValueAtTime(base, peakAt + 6);
      }
      return any;
    },
    /* a Test: applause in place of roars, and no chanting */
    polite(on = true) { politeCrowd = !!on; if (on) { clearInterval(chantTimer); chantTimer = null; } },
    /* The match is over: the ground goes up (a roar and a cheer, or a long
       ovation at a Test), the bed lifts with it, then settles over many
       seconds to a low murmur, never to silence */
    matchEnd({ big = true } = {}) {
      const a = ensure(); if (!a) return;
      clearInterval(chantTimer); chantTimer = null;
      lastReaction = a.currentTime;
      if (politeCrowd) {
        /* the whole ovation, building, holding and dying away over ~50 s */
        if (!applause(1.0, 1, { long: true }) || !buffers.crowd_claps_long) {
          setTimeout(() => applause(0.8, 0.97), 3800);
          setTimeout(() => applause(0.55, 1.02), 7600);
        }
      } else {
        play("crowd_roar", big ? 1.0 : 0.7, jitter(0.03), 0, bus());
        play("crowd_cheer", 0.75, jitter(0.03), 0.3, bus());
        play("crowd_cheer", 0.55, jitter(0.03), 2.6, bus());
        setTimeout(() => applause(0.6), 1800);
      }
      if (ambience) {
        const g = ambience.gain.gain, t = a.currentTime, base = ambience.level;
        g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(base * 2.0, t + 0.8);
        g.linearRampToValueAtTime(base * 1.3, t + 6);
        g.linearRampToValueAtTime(base * 0.38, t + 22);
        ambience.mult = 0.38;
      }
    },
    /* The outro song: far back under the crowd, through a hall's echo and a
       soft top, so it sounds as if it plays over the ground's speakers.
       Streams from the file (no decode of the whole song). */
    outro(url, { level = 0.35, fadeIn = 6, onEnded = null } = {}) {
      const a = ensure(); if (!a) return null;
      const el = new Audio(url);
      el.preload = "auto";
      el.crossOrigin = "anonymous";
      let src;
      try { src = a.createMediaElementSource(el); } catch (_) { return null; }
      /* the echo: a decaying noise impulse, a big space */
      const sr = a.sampleRate, len = Math.floor(sr * 3.2), ir = a.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6) * (i < sr * 0.03 ? 0.3 : 1);
      }
      const verb = a.createConvolver(); verb.buffer = ir;
      const lp = a.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3200;
      const dry = a.createGain(); dry.gain.value = 0.45;
      const wet = a.createGain(); wet.gain.value = 0.55;
      const out = a.createGain();
      const t = a.currentTime;
      out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(level, t + fadeIn);
      src.connect(lp);
      lp.connect(dry).connect(out);
      lp.connect(verb).connect(wet).connect(out);
      out.connect(a.destination);
      if (onEnded) el.addEventListener("ended", onEnded);
      el.play().catch(() => {});
      return {
        el,
        level(v, seconds = 1) { const n = a.currentTime; out.gain.cancelScheduledValues(n); out.gain.setValueAtTime(out.gain.value, n); out.gain.linearRampToValueAtTime(Math.max(0.0001, v), n + seconds); },
        stop() { el.pause(); try { src.disconnect(); out.disconnect(); } catch (_) { /* gone */ } }
      };
    },
    stop() {
      clearInterval(chantTimer); chantTimer = null;
      if (ambience) { try { ambience.src.stop(); } catch (_) { /* already stopped */ } ambience = null; }
      if (ctx) { ctx.close().catch(() => {}); ctx = null; crowdBus = null; }
    },
    pause(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {}); }
  };
}

/* the hour the nets are set at: sunset, between the evening and night looks (world.js) */
const NETS_HOUR = 19.15;
const kitForCode = (code) => KITS[code] || KITS.IND;

export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function createSession({ drill = "pace", level = "Club", action = "auto", batterKit = "IND", batterName = "You", onExit = () => {} }) {
  const settings = readSettings();
  const audio = makeAudio(settings);
  const levelCfg = LEVELS[level] || LEVELS.Club;
  /* Bowling practice: you bowl, the net batter bats */
  const BOWLING = drill === "bowl-pace" || drill === "bowl-spin";
  const bowlKind = drill === "bowl-spin" ? "spin" : "pace";
  const html = document.documentElement;
  const host = document.querySelector("#gameScreen");
  host.hidden = false;
  html.classList.add("game-on");
  window.dispatchEvent(new Event("wcc:game-start"));

  /* ---------- HUD ---------- */
  host.innerHTML = "";
  const ui = el(`
    <div class="g-root">
      <canvas class="g-canvas" aria-label="Practice nets, batting"></canvas>
      <div class="g-scorebug" aria-live="polite">
        <span class="g-bug-tag">Nets</span>
        <span class="g-bug-drill">${DRILL_NAMES[drill]} · ${level}</span>
        <span class="g-bug-score">${BOWLING ? `<b><span data-g="wkts">0</span>-<span data-g="runs">0</span></b>` : `<b data-g="runs">0</b>`}<small>(<span data-g="balls">0</span>/${BALLS})</small></span>
        <span class="g-bug-overs" data-g="over"></span>
      </div>
      <div class="g-delivery" data-g="delivery" hidden></div>
      <div class="g-callout" data-g="callout" hidden><b></b><span></span></div>
      <div class="g-timing" data-g="timing" hidden>
        <div class="g-timing-bar"><i class="z-miss"></i><i class="z-early"></i><i class="z-good"></i><i class="z-perfect"></i><i class="z-good"></i><i class="z-late"></i><i class="z-miss"></i><em></em></div>
        <div class="g-timing-labels"><span>Early</span><span>Perfect</span><span>Late</span></div>
      </div>
      <div class="g-hints" data-g="hints"></div>
      <button class="g-pause-btn" type="button" data-g="pauseBtn" aria-label="Pause"><span></span><span></span></button>
      <div class="g-touch" data-g="touch">
        <div class="g-aimpad" data-g="aimpad" aria-hidden="true"><span class="g-aim-ring"></span><span class="g-aim-knob"></span></div>
        <div class="g-shots">${BOWLING
          ? `<button type="button" data-bowl-act="vary">Variation</button><button type="button" data-bowl-act="bowl">Bowl</button>`
          : `<button type="button" data-shot="defend">Defend</button>
          <button type="button" data-shot="ground">Ground</button>
          <button type="button" data-shot="loft">Loft</button>`}
        </div>
      </div>
      <div class="g-panel g-intro" data-g="intro">
        <p class="g-kicker">Practice Nets</p>
        <h2>${DRILL_NAMES[drill]}</h2>
        <p class="g-sub">${level} · ${BALLS} balls · ${BOWLING ? (bowlKind === "spin" ? "You bowl spin" : "You bowl pace") : drill === "spin" ? "Bowling machine: spin" : "Bowling machine: pace"}</p>
        <ul class="g-howto" data-g="howto"></ul>
        <div class="g-actions"><button type="button" class="g-btn g-btn-primary" data-act="start">Start</button><button type="button" class="g-btn" data-act="quit">Back to nets</button></div>
      </div>
      <div class="g-panel g-pause" data-g="pause" hidden role="dialog" aria-modal="true" aria-label="Paused">
        <p class="g-kicker">Paused</p>
        <h2>${DRILL_NAMES[drill]}</h2>
        <div class="g-actions g-actions-stack"><button type="button" class="g-btn g-btn-primary" data-act="resume">Resume</button><button type="button" class="g-btn" data-act="restart">Restart</button><button type="button" class="g-btn" data-act="quit">Quit to nets</button></div>
      </div>
      <div class="g-panel g-summary" data-g="summary" hidden role="dialog" aria-modal="true" aria-label="Drill summary"></div>
    </div>`);
  host.append(ui);
  const $ = (name) => ui.querySelector(`[data-g="${name}"]`);
  const canvas = ui.querySelector(".g-canvas");

  /* ---------- Renderer ---------- */
  const coarse = matchMedia("(pointer: coarse)").matches;
  const small = Math.min(innerWidth, innerHeight) < 600;
  /* Settings > Display > Graphics (game/graphics.js) */
  const quality = graphicsFor(readSettings());
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.antialias, powerPreference: "high-performance" });
  const frameWatch = watchFrames(renderer, quality);
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  /* the training ground, and the net lanes on its square */
  const { scene, sun, strikerStumps, update: updateWorld, setTimeOfDay } = buildWorld(renderer, quality, { venue: "academy", pitch: "hard" });
  /* an evening session: the sky at sunset, the light dimming, and the sun
     itself low and orange from the off side, throwing the nets' shadows long
     across the lanes (the dusk look's own sun is already the high floodlight key) */
  setTimeOfDay(NETS_HOUR);
  sun.position.copy(sun.target.position).addScaledVector(new THREE.Vector3(-0.92, 0.24, -0.3).normalize(), 55.2);
  sun.color.set("#ff8f4a");
  sun.intensity = 2.8;
  /* a generous sky fill and a touch more exposure, so the field round the nets stays readable */
  scene.traverse((o) => { if (o.isHemisphereLight) { o.color.set("#c8b8d4"); o.groundColor.set("#4a5c38"); o.intensity = 1.7; } });
  renderer.toneMappingExposure *= 1.12;
  const lanes = buildNetLanes(scene, quality);
  buildNetLights(scene, quality).set(1);
  /* batting practice: a bowling machine at the far end instead of a bowler */
  const machine = BOWLING ? null : buildBowlingMachine();
  if (machine) scene.add(machine.group);
  const ball = buildBall(scene);

  /* the batter wears the practice kit: whites, shorts, thigh and forearm guards */
  const kitFor = () => NETS_KIT;
  /* Simple figures first; the realistic players replace them once loaded. */
  let batter = buildFigure({ kit: kitFor(batterKit), batter: true, skin: "#a8774f" });
  batter.root.position.set(BATTER_SPOT.x, 0, BATTER_SPOT.z);
  batter.root.rotation.y = -Math.PI / 2;
  scene.add(batter.root);
  const bowlerKit = BOWLING ? kitForCode(batterKit) : KITS.NET;
  let bowler = buildFigure({ kit: bowlerKit, skin: "#c99a76" });
  bowler.root.rotation.y = Math.PI;
  if (BOWLING) scene.add(bowler.root);
  const rigs = [];
  const lightSkin = !BOWLING && ["AUS", "ENG", "NZL", "SA"].includes(batterKit);
  /* The squad rig's batter and bowler (game/squad-nets.js); the simple
     figures are the fallback. */
  const rigLod = coarse || small ? 1 : 0;
  let realBowler = null, squadBatter = null;
  const bowlerReady = !BOWLING ? Promise.resolve() : createSquadBowler({ kit: bowlerKit, skin: "#c99a76", lod: rigLod })
    .then((b) => {
      if (destroyed) return;
      realBowler = b;
      /* one action for the whole session: the one picked, or by level for a quick */
      if (action && action !== "auto") b.setStyle(action);
      else if (drill === "bowl-pace") b.setStyle(level === "International" ? "fast" : "medium");
      scene.add(b.root);
    }).catch((error) => { console.warn("Bowler model unavailable, using the simple bowler.", error); });
  const rigsReady = createSquadBatter({ kit: kitFor(batterKit), skin: lightSkin ? "#d9a882" : "#a8774f", lod: rigLod, home: BATTER_SPOT })
    .then((sb) => {
      if (destroyed) return;
      squadBatter = sb;
      dressForNets(sb.player, lightSkin ? "#d9a882" : "#a8774f");
      scene.remove(batter.root);
      scene.add(sb.root);
    }).catch((error) => { console.warn("Squad batter unavailable, using the simple figure.", error); });
  /* Start waits for both, but never more than 8 s. */
  const playersReady = Promise.race([Promise.all([rigsReady, bowlerReady]), new Promise((r) => setTimeout(r, 8000))]);

  /* Aim arrow on the ground in front of the batter */
  const aimArrow = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.07, 0), new THREE.Vector2(0.07, 0), new THREE.Vector2(0.07, 1.1), new THREE.Vector2(0.2, 1.1), new THREE.Vector2(0, 1.45), new THREE.Vector2(-0.2, 1.1), new THREE.Vector2(-0.07, 1.1)])),
    new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, depthWrite: false })
  );
  aimArrow.rotation.x = -Math.PI / 2;
  const aimHolder = new THREE.Group();
  aimHolder.position.set(0.05, 0.02, 1.9);
  aimHolder.add(aimArrow);
  scene.add(aimHolder);
  /* Bowling: the spot you are aiming at, a ring on the strip */
  const target = { x: -0.12, z: bowlKind === "spin" ? 3.4 : 5.2, variation: 0 };
  const targetRing = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.2, 28), new THREE.MeshBasicMaterial({ color: "#ffe14d", transparent: true, opacity: 0.9, depthWrite: false }));
  targetRing.rotation.x = -Math.PI / 2;
  targetRing.visible = false;
  scene.add(targetRing);
  const variations = () => VARIATIONS[bowlKind];

  /* ---------- Camera ---------- */
  const camera = new THREE.PerspectiveCamera(6.2, 16 / 9, 0.5, 1600);
  const BROADCAST = { pos: new THREE.Vector3(0.35, 9, 60), look: new THREE.Vector3(0.12, 0.43, 4) };
  const WICKET_CAM = { pos: new THREE.Vector3(-3.3, 0.8, 3.4), look: new THREE.Vector3(0.05, 0.38, -0.15) };
  const cam = { snap: false, mode: "broadcast", pos: BROADCAST.pos.clone(), look: BROADCAST.look.clone(), fov: 6.2 };
  function baseFov() {
    const aspect = camera.aspect || 16 / 9;
    return Math.min(14, Math.max(5.5, 6.2 * Math.pow(1.78 / aspect, 0.75)));
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (cam.mode === "broadcast") cam.fov = baseFov();
    camera.updateProjectionMatrix();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  resize();

  /* ---------- Input ---------- */
  const input = { aim: { x: 0, y: 0 }, keys: new Set(), touchAim: null, padAim: { x: 0, y: 0 }, device: coarse ? "touch" : "keyboard" };
  const SHOT_KEYS = { " ": "ground", j: "ground", J: "ground", k: "loft", K: "loft", l: "defend", L: "defend" };
  const AIM_KEYS = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
  let clock = { game: 0, frameReal: performance.now() };
  /* a press counts from its event's own time, less the player's calibration (game/press-time.js) */
  const pressTimeNow = makePressClock(clock, () => timingOffset(readSettings()));

  function setDevice(kind) {
    if (input.device === kind) return;
    input.device = kind;
    ui.dataset.device = kind;
    renderHints();
  }
  ui.dataset.device = input.device;

  function panelOpen() {
    return ["intro", "pause", "summary"].map($).find((panel) => panel && !panel.hidden) || null;
  }
  function panelButtons(panel) { return [...panel.querySelectorAll("button")]; }
  function moveFocus(panel, step) {
    const buttons = panelButtons(panel);
    const index = buttons.indexOf(document.activeElement);
    buttons[(index + step + buttons.length) % buttons.length].focus();
  }

  function onKeyDown(event) {
    if (!host.isConnected || host.hidden) return;
    event.stopImmediatePropagation();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (input.device !== "keyboard") setDevice("keyboard");
    const panel = panelOpen();
    if (panel) {
      if (["ArrowDown", "ArrowRight", "s", "d"].includes(event.key)) { event.preventDefault(); moveFocus(panel, 1); }
      else if (["ArrowUp", "ArrowLeft", "w", "a"].includes(event.key)) { event.preventDefault(); moveFocus(panel, -1); }
      else if (event.key === "Escape" && panel === $("pause")) { event.preventDefault(); resume(); }
      else if (event.key === "Escape" && panel === $("intro")) { event.preventDefault(); quit(); }
      return;
    }
    const key = event.key.length === 1 ? event.key : event.key.toLowerCase();
    if (event.key === "Escape" || key === "p" || key === "P") { event.preventDefault(); pause(); return; }
    if (AIM_KEYS[key.toLowerCase()]) { event.preventDefault(); input.keys.add(key.toLowerCase()); return; }
    if (event.key === "Shift") { input.shift = true; return; }
    if (!BOWLING && (key.toLowerCase() === "q" || key.toLowerCase() === "e")) { input.keys.add(key.toLowerCase()); return; }    /* footwork, held */
    if (BOWLING) {
      const k = key.toLowerCase();
      if ((k === " " || k === "j" || k === "enter") && !event.repeat) { event.preventDefault(); bowlNow(); }
      else if ((k === "k" || k === "l" || k === "tab") && !event.repeat) { event.preventDefault(); cycleVariation(k === "k" ? -1 : 1); }
      else if (/^[1-6]$/.test(k)) { event.preventDefault(); setVariation(Number(k) - 1); }
      return;
    }
    const shotKey = SHOT_KEYS[event.key] || SHOT_KEYS[event.key.toLowerCase()];
    if (shotKey && !event.repeat) { event.preventDefault(); input.shift = event.shiftKey; playShot(shotKey, pressTimeNow(event.timeStamp)); }
  }
  function onKeyUp(event) {
    if (host.hidden) return;
    event.stopImmediatePropagation();
    input.keys.delete(event.key.toLowerCase());
    if (event.key === "Shift") input.shift = false;
  }
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);

  /* Touch: drag on the left pad to aim, tap a shot button. */
  const aimpad = $("aimpad");
  const knob = aimpad.querySelector(".g-aim-knob");
  aimpad.addEventListener("pointerdown", (event) => {
    setDevice(event.pointerType === "mouse" ? "keyboard" : "touch");
    aimpad.setPointerCapture(event.pointerId);
    const r = aimpad.getBoundingClientRect();
    input.touchAim = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.width / 2, id: event.pointerId };
    updateTouchAim(event);
  });
  function updateTouchAim(event) {
    if (!input.touchAim || event.pointerId !== input.touchAim.id) return;
    let dx = (event.clientX - input.touchAim.cx) / input.touchAim.r, dy = (input.touchAim.cy - event.clientY) / input.touchAim.r;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    input.touchAim.x = dx; input.touchAim.y = dy;
    knob.style.transform = `translate(${dx * 38}px, ${-dy * 38}px)`;
  }
  aimpad.addEventListener("pointermove", updateTouchAim);
  const endTouchAim = () => { input.touchAim = null; knob.style.transform = ""; };
  aimpad.addEventListener("pointerup", endTouchAim);
  aimpad.addEventListener("pointercancel", endTouchAim);
  ui.querySelector(".g-shots").addEventListener("pointerdown", (event) => {
    const act = event.target.closest("[data-bowl-act]");
    if (act) {
      event.preventDefault();
      setDevice(event.pointerType === "mouse" ? "keyboard" : "touch");
      if (act.dataset.bowlAct === "bowl") bowlNow(); else cycleVariation(1);
      return;
    }
    const button = event.target.closest("[data-shot]");
    if (!button) return;
    event.preventDefault();
    setDevice(event.pointerType === "mouse" ? "keyboard" : "touch");
    playShot(button.dataset.shot, pressTimeNow(event.timeStamp));
  });
  canvas.addEventListener("pointerdown", (event) => { if (event.pointerType !== "mouse") setDevice("touch"); });
  $("pauseBtn").addEventListener("click", () => pause());

  ui.addEventListener("click", (event) => {
    const act = event.target.closest("[data-act]");
    if (!act) return;
    audio.unlock();
    ({ start: begin, resume, restart, quit, again: restart })[act.dataset.act]?.();
  });

  /* Gamepad */
  const padHeld = {};
  function pollPad() {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    if (!pads.length) { input.padAim.x = input.padAim.y = 0; return; }
    const pad = pads[0];
    const button = (i) => Boolean(pad.buttons[i] && pad.buttons[i].pressed);
    let ax = pad.axes[0] || 0, ay = -(pad.axes[1] || 0);
    if (button(14)) ax = -1; if (button(15)) ax = 1; if (button(12)) ay = 1; if (button(13)) ay = -1;
    const len = Math.hypot(ax, ay);
    input.padAim.x = len > 0.25 ? ax : 0; input.padAim.y = len > 0.25 ? ay : 0;
    const edge = (i) => { const down = button(i); const was = padHeld[i]; padHeld[i] = down; return down && !was; };
    const anyPress = [0, 1, 2, 3, 9, 12, 13].some((i) => button(i)) || len > 0.5;
    if (anyPress) setDevice(/054c|playstation|dualsense|dualshock|wireless controller/i.test(pad.id) ? "ps" : "xbox");
    const panel = panelOpen();
    if (panel) {
      if (edge(13) || edge(15)) moveFocus(panel, 1);
      if (edge(12) || edge(14)) moveFocus(panel, -1);
      if (edge(0) && panel.contains(document.activeElement)) document.activeElement.click();
      if (edge(9) && panel === $("pause")) resume();
      if (edge(1) && panel === $("pause")) resume();
      edge(2); edge(3);
      return;
    }
    if (edge(9)) { pause(); return; }
    const t = pressTimeNow(pad.timestamp);
    if (BOWLING) {
      if (edge(0)) bowlNow();
      if (edge(3)) cycleVariation(1);
      if (edge(2)) cycleVariation(-1);
      edge(1); edge(12); edge(13); edge(14); edge(15);
      return;
    }
    if (edge(0)) playShot("ground", t);
    if (edge(3)) playShot("loft", t);
    if (edge(2)) playShot("defend", t);
    edge(1); edge(12); edge(13); edge(14); edge(15);
  }

  function currentAim() {
    if (input.touchAim) return { x: input.touchAim.x || 0, y: input.touchAim.y || 0 };
    if (input.padAim.x || input.padAim.y) return { ...input.padAim };
    let x = 0, y = 0;
    for (const key of input.keys) { const v = AIM_KEYS[key]; if (v) { x += v[0]; y += v[1]; } }
    const len = Math.hypot(x, y);
    return len ? { x: x / len, y: y / len } : { x: 0, y: 0 };
  }

  /* ---------- Hints ---------- */
  const HINTS = {
    keyboard: [["W A S D", "Aim"], ["Space", "Ground shot"], ["K", "Loft"], ["L", "Defend"], ["Esc", "Pause"]],
    xbox: [["Left stick", "Aim"], ["A", "Ground shot"], ["Y", "Loft"], ["X", "Defend"], ["Menu", "Pause"]],
    ps: [["Left stick", "Aim"], ["✕", "Ground shot"], ["△", "Loft"], ["□", "Defend"], ["Options", "Pause"]],
    touch: [["Drag left pad", "Aim"], ["Buttons", "Play a shot"]]
  };
  const BOWL_HINTS = {
    keyboard: [["W A S D", "Move the spot"], ["K L", "Variation"], ["Space", "Bowl"], ["Esc", "Pause"]],
    xbox: [["Left stick", "Move the spot"], ["X Y", "Variation"], ["A", "Bowl"], ["Menu", "Pause"]],
    ps: [["Left stick", "Move the spot"], ["□ △", "Variation"], ["✕", "Bowl"], ["Options", "Pause"]],
    touch: [["Drag left pad", "Move the spot"], ["Buttons", "Variation, bowl"]]
  };
  function renderHints() {
    if (BOWLING) {
      const list = BOWL_HINTS[input.device] || BOWL_HINTS.keyboard;
      $("hints").innerHTML = list.map(([key, label]) => `<span><kbd>${key}</kbd>${label}</span>`).join("");
      $("howto").innerHTML = [
        `<li><b>Pick your spot</b> with ${input.device === "touch" ? "the left pad" : input.device === "keyboard" ? "W A S D or the arrows" : "the left stick"}: up is fuller, down is shorter, left and right move your line.</li>`,
        `<li><b>Choose a variation</b> for each ball, then <b>bowl</b>. You land near your spot, not always on it.</li>`,
        `<li>A good length on or just outside off stump is hard to score off. Yorkers and slower balls take wickets; half-volleys and wide long-hops get hit.</li>`
      ].join("");
      return;
    }
    const list = HINTS[input.device] || HINTS.keyboard;
    $("hints").innerHTML = list.map(([key, label]) => `<span><kbd>${key}</kbd>${label}</span>`).join("");
    $("howto").innerHTML = [
      `<li><b>Aim</b> with ${input.device === "touch" ? "the left pad" : input.device === "keyboard" ? "W A S D or the arrows" : "the left stick"}: down hits it straight back past the bowler, up plays it fine behind, left to the off side, right to the leg side.</li>`,
      `<li><b>Time it:</b> play your shot just before the ball reaches you. Perfect timing finds the rope.</li>`,
      `<li><b>Ground</b> keeps it down, <b>Loft</b> goes for six but can be caught, <b>Defend</b> keeps your wicket.</li>`,
      `<li>Don't play at all to leave the ball, but not if it's hitting the stumps.</li>`
    ].join("");
  }
  renderHints();

  /* ---------- Session state ---------- */
  const rng = makeRng((Date.now() ^ 0x5bd1e995) >>> 0);
  const session = { balls: 0, runs: 0, dots: 0, fours: 0, sixes: 0, outs: 0, grades: { perfect: 0, good: 0, early: 0, late: 0, miss: 0, leave: 0 }, shots: [], over: [] };
  let state = "intro";      /* intro | runup | live | after | summary */
  let paused = false;
  let ballCtx = null;       /* the current delivery and what happened to it */
  let timeouts = [];

  function later(seconds, fn) { timeouts.push({ at: clock.game + seconds, fn }); }

  function begin() {
    $("intro").hidden = true;
    canvas.focus?.();
    audio.unlock();                 /* the training ground is quiet: no crowd bed */
    later(0.6, nextBall);
    state = "between";
  }

  function nextBall() {
    if (session.balls >= BALLS) { showSummary(); return; }
    hideCallout();
    $("timing").hidden = true;
    if (cam.mode !== "broadcast") cam.snap = true;
    cam.mode = "broadcast";
    resetStumps();
    ball.marker.visible = false;
    if (BOWLING) { readyToBowl(); return; }
    let delivery = planDelivery(drill, level, rng, action);
    startDelivery(delivery);
  }
  /* the delivery in hand: the bowler runs in and lets it go */
  function startDelivery(delivery) {
    /* Real bowler: place him, then release the ball from his actual hand. */
    if (realBowler) {
      realBowler.prepare(delivery, level);
      realBowler.update(0);
      realBowler.root.updateMatrixWorld(true);
      const hand = new THREE.Vector3();
      realBowler.ballHold.getWorldPosition(hand);
      delivery = releaseFrom(delivery, { x: hand.x, y: Math.max(1.5, hand.y + 0.08), z: hand.z });
      bowler.root.visible = false;
    }
    /* the machine: lined up on the delivery's line, the ball out of its mouth */
    if (machine) {
      machine.setX(delivery.release.x);
      machine.group.updateMatrixWorld(true);
      const mouth = new THREE.Vector3();
      machine.mouth.getWorldPosition(mouth);
      delivery = releaseFrom(delivery, { x: mouth.x, y: mouth.y, z: mouth.z - 0.12 });
    }
    const spin = delivery.spin;
    const runTime = machine ? 1.6 : realBowler ? (spin ? 1.4 : 2.3) : (spin ? 1.15 : 1.75);
    const releaseAt = clock.game + runTime;
    ballCtx = {
      delivery, plan: contactPlan(delivery), releaseAt,
      bowl: { releaseAt, runTime, spin },
      bat: lastBatterPose ? { phase: "recover", t0: clock.game, from: lastBatterPose } : { phase: "stance", t0: clock.game },
      press: null, result: null, resolved: false, contactDone: false, flightStart: null, calloutShown: false, stumpsBroken: false
    };
    ball.resetTrail();
    if (realBowler) audio.runUp(runTime, spin);
    /* the wheels spin up a moment before the ball is punched out at release */
    if (machine) { const c = ballCtx; later(runTime - 0.32, () => { if (ballCtx === c) audio.machine(); }); later(runTime - 0.02, () => { if (ballCtx === c) machine.fire(); }); }
    bowler.root.position.x = delivery.release.x - 0.21;
    state = "runup";
    if (BOWLING) cpuBat(ballCtx);
  }

  /* ---------- Bowling practice ---------- */
  function readyToBowl() {
    ballCtx = null;
    state = "aim";
    targetRing.visible = true;
    showBowlChoice();
  }
  function showBowlChoice() {
    const v = variations()[target.variation];
    const box = $("delivery");
    box.innerHTML = `<b>${v.label}</b><span>${BOWL_SPEED[v.id]} km/h · ${spotText()}</span>`;
    box.hidden = false;
  }
  function spotText() {
    const z = target.z, x = target.x;
    const len = bowlKind === "spin" ? (z < 2.6 ? "Full" : z < 4.5 ? "Good length" : "Short")
      : (z < 1.2 ? "Yorker" : z < 3.6 ? "Full" : z < 6.5 ? "Good length" : z < 8.4 ? "Back of a length" : "Bouncer");
    const line = x < -0.36 ? "wide of off" : x < -0.12 ? "outside off" : x < 0.12 ? "on the stumps" : "down leg";
    return `${len}, ${line}`;
  }
  function setVariation(i) {
    if (!BOWLING) return;
    const n = variations().length;
    if (i < 0 || i >= n) return;
    target.variation = i;
    if (state === "aim") showBowlChoice();
  }
  function cycleVariation(step) { setVariation((target.variation + step + variations().length) % variations().length); }
  function bowlNow() {
    if (!BOWLING || state !== "aim" || paused) return;
    targetRing.visible = false;
    $("delivery").hidden = true;
    const v = variations()[target.variation];
    /* you land near your spot: closer at a higher level of practice */
    const spread = { Club: 0.5, Domestic: 0.38, International: 0.28 }[level] || 0.4;
    const ang = rng() * Math.PI * 2, k = Math.sqrt(rng()) * spread;
    const tz = THREE.MathUtils.clamp(target.z + Math.sin(ang) * k * (bowlKind === "spin" ? 0.9 : 1.5), 0.2, 11);
    const tx = THREE.MathUtils.clamp(target.x + Math.cos(ang) * k * 0.3, -1.3, 1.0);
    const speed = BOWL_SPEED[v.id] + Math.round((rng() - 0.5) * 6);
    startDelivery(planCustomDelivery({ spin: bowlKind === "spin", variation: v.id, speedKmh: speed, targetX: tx, targetZ: tz, levelName: level, rng }));
  }
  function moveTarget(dt) {
    const aim = currentAim();
    target.x = THREE.MathUtils.clamp(target.x + aim.x * dt * 0.7, -1.1, 0.8);
    target.z = THREE.MathUtils.clamp(target.z - aim.y * dt * 3.2, 0.4, 10);
    targetRing.position.set(target.x, 0.03, target.z);
    if ((aim.x || aim.y) && state === "aim") showBowlChoice();
  }
  /* the net batter decides as you let go (as the CPU does in a match, game/practice-match.js) */
  function gauss() { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function cpuBat(c) {
    const d = c.delivery, at = c.plan.at, atx = at.x;
    const short = d.bounce && d.bounce.z > (d.spin ? 4.6 : 6.6);
    /* a wide one outside off, or a bouncer: let it go */
    if (atx < -0.42 && !d.stumps && rng() < 0.6) return;
    if (d.crossed && d.crossed.y > 1.5 && !d.stumps && rng() < 0.7) return;
    let shot = "ground", a;
    if (short && at.y > 0.85) a = 0.9 + rng() * 0.7;
    else if (atx < -0.2) a = -1.5 + rng() * 1.1;
    else if (atx > 0.12) a = 0.3 + rng() * 1.1;
    else a = -0.5 + rng();
    const good = Math.abs(atx) < 0.16 && d.bounce && d.bounce.z > 3.5 && d.bounce.z < 6.6 && !d.spin;
    if (good && rng() < 0.4) shot = "defend";
    else if (rng() < 0.15) shot = "loft";
    const error = gauss() * cpuTimingSpread({ delivery: d, atx, meter: null, level });
    const pressTime = contactPlan(d).t - SWING_LEAD[shot] + error;
    later(Math.max(0, c.releaseAt + pressTime - clock.game), () => { if (ballCtx === c) pressShot(shot, c.releaseAt + pressTime, { x: Math.sin(a), y: Math.cos(a) }, null); });
  }

  function playShot(shot, at) {
    if (BOWLING) return;
    /* S / down is straight back past the bowler, W / up behind the batter */
    const raw = currentAim();
    const special = !!(input.shift || (input.keys.has("q") && input.keys.has("e")));
    const foot = special ? "front" : input.keys.has("q") ? "front" : input.keys.has("e") ? "back" : null;
    pressShot(shot, at, { x: raw.x, y: -raw.y }, foot, special);
  }
  function pressShot(shot, at, aim, foot, special = false) {
    if (state !== "runup" && state !== "live") return;
    if (!ballCtx || ballCtx.press || ballCtx.resolved) return;
    const tau = at - ballCtx.releaseAt;
    if (tau < -0.15) return;                  /* too early to count: ignore */
    const planB = contactPlan(ballCtx.delivery, foot ? foot === "front" : null);
    const info = pickShot({ aim, shot, foot, special, plan: planB });
    ballCtx.press = { shot, tau, aim, stroke: info };
    resolveNow({ pressTime: tau, shot, aim, angle: info.angle, front: info.front, family: info.family, auto: info.auto, suit: shotSuit(info, planB, ballCtx.delivery),
      windowScale: input.device === "touch" && !BOWLING ? TOUCH_WINDOWS : 1 });
    ballCtx.plan = ballCtx.result.plan;
    const result = ballCtx.result;
    const contactAt = result.grade === "miss" || result.kind === "beaten" || result.kind === "bowled"
      ? at + SWING_LEAD[shot]
      : ballCtx.releaseAt + ballCtx.plan.t;
    const angle = result.angle != null ? Math.max(-1.3, Math.min(1.3, result.angle)) : 0;
    const stroke = strokeFor(shot, ballCtx.plan.front, angle, ballCtx.plan.at.y);
    ballCtx.bat = { phase: "swing", t0: at, contactAt, front: ballCtx.plan.front, aim: angle, shot, stroke, clip: info.clip };
  }

  function resolveNow(inputData) {
    ballCtx.result = resolveShot(ballCtx.delivery, inputData, level, rng);
    ballCtx.resolved = true;
  }

  function finishBall() {
    const r = ballCtx.result;
    session.balls += 1;
    session.runs += r.runs || 0;
    if (r.runs === 4) session.fours += 1;
    if (r.runs === 6) session.sixes += 1;
    if (r.out) session.outs += 1;
    else if (!r.runs) session.dots += 1;
    session.grades[r.grade] = (session.grades[r.grade] || 0) + 1;
    if (r.flight && r.kind !== "caught") {
      const end = r.flight.overRope || r.flight.end;
      session.shots.push({ x: end.x, z: end.z, runs: r.runs });
    }
    if (session.over.length >= 6) session.over = [];
    session.over.push(r.out ? "W" : String(r.runs || 0));
    updateScore();
    later(1.9, nextBall);
    state = "after";
  }

  /* ---------- HUD helpers ---------- */
  function updateScore() {
    $("runs").textContent = session.runs;
    if ($("wkts")) $("wkts").textContent = session.outs;
    $("balls").textContent = session.balls;
    $("over").innerHTML = session.over.map((v) => `<i class="${v === "W" ? "is-out" : v === "4" || v === "6" ? "is-boundary" : v === "0" ? "is-dot" : ""}">${v === "0" ? "•" : v}</i>`).join("");
  }
  function showDelivery(d) {
    const box = $("delivery");
    box.innerHTML = `<b>${d.speedKmh} km/h</b><span>${d.style} · ${d.length}</span>`;
    box.hidden = false;
  }
  function showCallout(result) {
    const box = $("callout");
    box.querySelector("b").textContent = result.label;
    box.querySelector("span").textContent = result.detail || "";
    box.className = `g-callout ${result.out ? "is-out" : result.runs >= 4 ? "is-boundary" : ""}`;
    box.hidden = false;
    void box.offsetWidth;
    box.classList.add("is-in");
  }
  function hideCallout() { $("callout").hidden = true; $("delivery").hidden = true; }
  function showTiming(result) {
    if (result.error == null) return;
    const [perfect, good, ok] = result.windows || levelCfg.windows;
    const box = $("timing");
    const range = ok * 1.25;
    const pct = (v) => `${((v / (range * 2)) * 100).toFixed(2)}%`;
    box.querySelector(".g-timing-bar").style.gridTemplateColumns = [range - ok, ok - good, good - perfect, perfect * 2, good - perfect, ok - good, range - ok].map(pct).join(" ");
    const clamped = Math.max(-1, Math.min(1, result.error / range));
    box.querySelector("em").style.left = `${50 + clamped * 50}%`;
    box.dataset.grade = result.grade;
    box.hidden = false;
  }

  /* ---------- Pause / quit / summary ---------- */
  function pause() {
    if (state === "intro" || state === "summary" || paused) return;
    paused = true;
    audio.pause(true);
    $("pause").hidden = false;
    $("pause").querySelector("button").focus();
  }
  function resume() {
    paused = false;
    audio.pause(false);
    $("pause").hidden = true;
    clock.frameReal = performance.now();
  }
  function restart() {
    destroy(true);
    active = createSession({ drill, level, action, batterKit, batterName, onExit });
  }
  function quit() {
    destroy();
    onExit();
  }

  function showSummary() {
    state = "summary";
    hideCallout();
    $("timing").hidden = true;
    targetRing.visible = false;
    if (BOWLING) { showBowlingSummary(); return; }
    const all = readBest();
    const key = `${drill}:${level}`;
    const previous = all[key] || 0;
    const newBest = session.runs > previous;
    if (newBest) { all[key] = session.runs; saveBest(all); }
    const sr = session.balls ? Math.round((session.runs / session.balls) * 100) : 0;
    const g = session.grades;
    const scale = 52 / PITCH.boundary;
    const lines = session.shots.map((s) => {
      const x = 60 + s.x * scale, y = 60 - s.z * scale;
      const cls = s.runs === 6 ? "w-six" : s.runs === 4 ? "w-four" : s.runs > 0 ? "w-run" : "w-dot";
      return `<line class="${cls}" x1="60" y1="60" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`;
    }).join("");
    $("summary").innerHTML = `
      <p class="g-kicker">Drill complete · ${DRILL_NAMES[drill]} · ${level}</p>
      <h2>${session.runs} <small>off ${session.balls} balls</small></h2>
      ${newBest ? `<p class="g-best">New best for this drill</p>` : previous ? `<p class="g-sub">Best: ${previous}</p>` : ""}
      <div class="g-summary-grid">
        <dl class="g-stats">
          <div><dt>Strike rate</dt><dd>${sr}</dd></div>
          <div><dt>Fours</dt><dd>${session.fours}</dd></div>
          <div><dt>Sixes</dt><dd>${session.sixes}</dd></div>
          <div><dt>Dismissals</dt><dd>${session.outs}</dd></div>
          <div><dt>Perfect</dt><dd>${g.perfect}</dd></div>
          <div><dt>Good</dt><dd>${g.good}</dd></div>
          <div><dt>Early / late</dt><dd>${g.early + g.late}</dd></div>
          <div><dt>Missed / left</dt><dd>${g.miss + g.leave}</dd></div>
        </dl>
        <figure class="g-wagon">
          <svg viewBox="0 0 120 120" role="img" aria-label="Wagon wheel of your scoring shots">
            <circle cx="60" cy="60" r="52" class="w-field"/>
            <rect x="58.5" y="46" width="3" height="14" class="w-pitch"/>
            ${lines}
          </svg>
          <figcaption>Wagon wheel · up is straight</figcaption>
        </figure>
      </div>
      <div class="g-actions"><button type="button" class="g-btn g-btn-primary" data-act="again">Go again</button><button type="button" class="g-btn" data-act="quit">Back to nets</button></div>`;
    $("summary").hidden = false;
    $("summary").querySelector("button").focus();
    try { window.dispatchEvent(new CustomEvent("wcc:nets-complete", { detail: { drill, level, runs: session.runs, balls: session.balls } })); } catch (_) { /* optional */ }
  }

  function showBowlingSummary() {
    const all = readBest();
    const key = `${drill}:${level}`;
    /* best spell: most wickets, then fewest runs; stored as wickets * 1000 - runs */
    const mark = session.outs * 1000 - session.runs;
    const previous = all[key];
    const newBest = previous == null || mark > previous;
    if (newBest) { all[key] = mark; saveBest(all); }
    const best = previous != null ? `${Math.ceil(previous / 1000)}-${Math.ceil(previous / 1000) * 1000 - previous}` : "";
    const overs = `${Math.floor(session.balls / 6)}${session.balls % 6 ? `.${session.balls % 6}` : ""}`;
    const econ = session.balls ? (session.runs * 6 / session.balls).toFixed(1) : "0.0";
    const g = session.grades;
    $("summary").innerHTML = `
      <p class="g-kicker">Spell complete · ${DRILL_NAMES[drill]} · ${level}</p>
      <h2>${session.outs}-${session.runs} <small>off ${overs} overs</small></h2>
      ${newBest && previous != null ? `<p class="g-best">Your best spell in this net</p>` : best ? `<p class="g-sub">Best: ${best}</p>` : ""}
      <div class="g-summary-grid">
        <dl class="g-stats">
          <div><dt>Wickets</dt><dd>${session.outs}</dd></div>
          <div><dt>Runs</dt><dd>${session.runs}</dd></div>
          <div><dt>Economy</dt><dd>${econ}</dd></div>
          <div><dt>Dot balls</dt><dd>${session.dots}</dd></div>
          <div><dt>Fours</dt><dd>${session.fours}</dd></div>
          <div><dt>Sixes</dt><dd>${session.sixes}</dd></div>
          <div><dt>Beaten / left</dt><dd>${g.miss + g.leave}</dd></div>
          <div><dt>Middled</dt><dd>${g.perfect + g.good}</dd></div>
        </dl>
      </div>
      <div class="g-actions"><button type="button" class="g-btn g-btn-primary" data-act="again">Bowl again</button><button type="button" class="g-btn" data-act="quit">Back to nets</button></div>`;
    $("summary").hidden = false;
    $("summary").querySelector("button").focus();
    try { window.dispatchEvent(new CustomEvent("wcc:nets-complete", { detail: { drill, level, wickets: session.outs, runs: session.runs, balls: session.balls } })); } catch (_) { /* optional */ }
  }

  /* ---------- Frame update ---------- */
  const tmp = new THREE.Vector3();
  let raf = 0;
  let destroyed = false;

  function updateBall(now) {
    const c = ballCtx;
    if (!c) { ball.show(false); return; }
    const tau = now - c.releaseAt;
    if (tau < 0) {
      /* the machine's ball is out of sight in the feed until it fires */
      if (machine) { ball.show(false); return; }
      (realBowler && c.delivery ? realBowler.ballHold : bowler.ballHold).getWorldPosition(tmp);
      ball.show(true);
      ball.place(tmp);
      ball.trail.visible = false;
      return;
    }
    if (!c.trailReset) { c.trailReset = true; ball.resetTrail(); ball.show(true); }
    ball.trail.visible = true;
    const r = c.result;
    const hit = r && r.flight && (r.kind === "hit" || r.kind === "edge" || r.kind === "caught");
    if (hit && tau >= c.plan.t) {
      if (!c.contactDone) {
        c.contactDone = true;
        c.flightStart = c.releaseAt + c.plan.t;
        if (r.kind === "hit") audio.bat(r.quality || 0.5); else audio.edge();
        c.netHit = netHitOf(r.flight.samples);
        /* hit back down the ground (in front of the batter, towards the bowler's
           end, within about 50 degrees of straight): the camera stays put and
           watches it go; only shots square or behind are followed */
        const s0 = r.flight.samples[0], s1 = r.flight.samples[r.flight.samples.length - 1];
        const dz = s1 && s0 ? s1.z - s0.z : 0, dx = s1 && s0 ? s1.x - s0.x : 0;
        const inFront = dz > 0 && Math.abs(dx) <= dz * 1.2;
        if (r.flight.distance > 14 && r.kind !== "caught" && !c.netHit && !inFront) later(0.22, () => { if (ballCtx === c) { cam.mode = "follow"; cam.snap = true; } });
      }
      const t = now - c.flightStart;
      /* into the netting: the ball stops there and drops to the foot of the net */
      if (c.netHit && t >= c.netHit.t) {
        const k = t - c.netHit.t;
        const y = Math.max(PITCH.ballRadius, c.netHit.y - 4.9 * k * k);
        ball.place({ x: c.netHit.x, y, z: c.netHit.z }, null);
        return;
      }
      const p = sampleAt(r.flight.samples, t);
      ball.place(p);
      return;
    }
    const p = sampleAt(c.delivery.samples, tau);
    ball.place(p);
    /* Bowled: knock the stumps over as the ball arrives. */
    if (r && r.kind === "bowled" && !c.stumpsBroken && c.delivery.stumps && tau >= c.delivery.stumps.t) {
      c.stumpsBroken = true;
      audio.stumps();
      breakStumps(c.delivery.stumps.x);
      later(0.12, () => { if (ballCtx === c) { cam.mode = "wicket"; cam.snap = true; } });
    }
  }

  /* the first point of a hit's flight where it meets our lane's netting */
  function netHitOf(samples) {
    for (let i = 1; i < samples.length; i++) {
      const hit = lanes.stop(samples[i], samples[i - 1]);
      if (hit) {
        const a = samples[i - 1], b = samples[i];
        const span = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return { ...hit, t: a.t + (b.t - a.t) * Math.min(1, Math.hypot(hit.x - a.x, hit.z - a.z) / span) };
      }
    }
    return null;
  }

  const flying = [];
  function breakStumps(x) {
    strikerStumps.bails.forEach((bail, i) => flying.push({ obj: bail, v: new THREE.Vector3((i ? 1 : -1) * 1.5 + x * 4, 3.2 + i, -2.5), spin: 12 }));
    strikerStumps.stumps.forEach((stump, i) => {
      const lean = (i - 1) * 0.25 + x * 1.5;
      flying.push({ obj: stump, lean: { x: -0.7 + Math.random() * 0.2, z: lean }, t: 0 });
    });
  }
  function resetStumps() {
    flying.length = 0;
    strikerStumps.stumps.forEach((s, i) => { s.position.copy(strikerStumps.home.stumps[i]); s.rotation.set(0, 0, 0); });
    strikerStumps.bails.forEach((b, i) => { b.position.copy(strikerStumps.home.bails[i]); b.rotation.set(0, 0, 0); });
  }
  function updateFlying(dt) {
    for (const f of flying) {
      if (f.v) {
        f.v.y -= 9.81 * dt;
        f.obj.position.addScaledVector(f.v, dt);
        f.obj.rotation.x += f.spin * dt;
        if (f.obj.position.y < 0.01) { f.obj.position.y = 0.01; f.v.multiplyScalar(0.3); f.v.y = Math.abs(f.v.y); f.spin *= 0.5; }
      } else if (f.lean) {
        f.t = Math.min(1, f.t + dt * 4);
        f.obj.rotation.x = f.lean.x * f.t;
        f.obj.rotation.z = f.lean.z * f.t;
      }
    }
  }

  function updateLogic(now) {
    for (const item of timeouts.filter((t) => t.at <= now)) { timeouts = timeouts.filter((t) => t !== item); item.fn(); }
    const c = ballCtx;
    if (!c) return;
    const tau = now - c.releaseAt;

    if (state === "runup") {
      if (c.bat.phase === "recover" && now - c.bat.t0 > 0.6) c.bat = { phase: "stance", t0: now };
      if (tau > -0.36 && (c.bat.phase === "stance" || c.bat.phase === "recover")) c.bat = { phase: "backlift", t0: now };
      if (tau >= 0) {
        state = "live";
        resetStumps();
        showDelivery(c.delivery);
        if (c.delivery.marker && c.delivery.bounce) {
          ball.marker.position.set(c.delivery.bounce.x, 0.02, c.delivery.bounce.z);
          ball.marker.visible = true;
        }
      }
    }
    if (state === "live") {
      if (c.delivery.bounce && tau > c.delivery.bounce.t + 0.1) ball.marker.visible = false;
      const [, , ok] = levelCfg.windows;
      /* No shot by the end of the window: it's a leave. */
      if (!c.press && tau > c.plan.t + ok + 0.05 && !c.resolved) {
        resolveNow({ pressTime: null });
        c.bat = { phase: "leave", t0: now };
      }
      if (c.resolved && !c.calloutShown) {
        const r = c.result;
        let showAt;
        if (r.flight && (r.kind === "hit" || r.kind === "edge" || r.kind === "caught")) {
          const f = r.flight;
          const decisive = r.kind === "caught" ? (f.firstLanding ? f.firstLanding.t * 0.7 : 0.6)
            : f.overRope ? f.overRope.t
            : Math.min(f.end.t, 2.6);
          showAt = c.plan.t + Math.max(0.35, decisive);
        } else if (r.kind === "bowled" && c.delivery.stumps) {
          showAt = c.delivery.stumps.t + 0.1;
        } else {
          showAt = c.plan.t + 0.3;
        }
        if (tau >= showAt) {
          c.calloutShown = true;
          showCallout(r);
          showTiming(r);
          finishBall();
        }
      }
    }
    if (state === "after" && cam.mode === "follow" && c.calloutShown && now - (c.flightStart || now) > 3.2) cam.mode = "broadcast";
  }

  let strideNow = 0, feetNow = null;
  let lastBatterPose = null;
  /* Feet follow the footwork exactly while batting; between balls they step
     back to the stance (the foot with further to go lifts) instead of sliding. */
  function settleFeet(bat, now) {
    const want = batterFeet(bat, now);
    if (!feetNow || !(bat.phase === "stance" || bat.phase === "recover")) { feetNow = want; return feetNow; }
    feetNow = blendFeet(feetNow, want, 0.08);
    const left = Math.hypot(feetNow.L.dx - want.L.dx, feetNow.L.dz - want.L.dz);
    const right = Math.hypot(feetNow.R.dx - want.R.dx, feetNow.R.dz - want.R.dz);
    const foot = left >= right ? feetNow.L : feetNow.R;
    foot.lift = Math.max(foot.lift, Math.min(0.06, Math.max(left, right) * 0.5));
    return feetNow;
  }
  function updateFigures(now, dt = 0) {
    const c = ballCtx;
    const bat = c ? c.bat : { phase: "stance", t0: 0 };
    lastBatterPose = batterPose(bat, now);
    applyPose(batter, lastBatterPose);
    const stride = batterStride(bat, now);
    strideNow += (stride - strideNow) * (bat.phase === "swing" ? 1 : 0.08);
    batter.root.position.z = BATTER_SPOT.z + strideNow;
    const feet = settleFeet(bat, now);
    if (c) {
      applyPose(bowler, bowlerPose(c.bowl, now));
      bowler.root.position.z = bowlerZ(c.bowl, now);
      const walk = bowlerWalk(c.bowl, now);
      bowler.root.position.x = c.delivery.release.x - 0.21 + walk.dx;
      bowler.root.rotation.y = walk.yaw;
    } else {
      applyPose(bowler, bowlerPose({ releaseAt: now + 10, runTime: 1, spin: false }, now));
      bowler.root.position.set(0.3, 0, 30);
    }
    if (realBowler) realBowler.update(c ? now - c.releaseAt : -99);
    const bowlLayer = bowlerLayer(c, now, dt);
    for (const rig of rigs) rig.update(rig.role === "bowler" ? bowlLayer : { dt, feet, stride: strideNow });
    if (squadBatter) squadBatter.update(dt, c, now);
  }

  /* Real animation for the bowler's run-up, walk back and idle; the
     hand-built delivery stride takes over in between. */
  function bowlerLayer(c, now, dt) {
    if (!c) return { clip: "Idle_Loop", weight: 1, dt };
    const t = now - c.releaseAt;
    const gather = c.bowl.spin ? 0.32 : 0.42;
    const run = c.bowl.spin ? "Jog_Fwd_Loop" : "Sprint_Loop";
    const runScale = c.bowl.spin ? 1.15 : 1.05;
    if (t < -gather - 0.12) return { clip: run, weight: 1, timeScale: runScale, dt, fade: 0.2 };
    if (t < -gather) return { clip: run, weight: (-gather - t) / 0.12, timeScale: runScale, dt };
    if (t < 0.7) return { clip: "Walk_Loop", weight: 0, dt, fade: 0.1 };
    const walking = bowlerWalk(c.bowl, now).dx < 3.15;
    if (walking) return { clip: "Walk_Loop", weight: Math.min(1, (t - 0.7) / 0.3), timeScale: 1, dt, fade: 0.3 };
    return { clip: "Idle_Loop", weight: 1, dt, fade: 0.5 };
  }

  function updateAimArrow(dt) {
    if (BOWLING) { if (state === "aim" && !paused) moveTarget(dt); return; }
    const aim = currentAim();
    const live = state === "runup" || state === "live";
    const show = live && (Math.hypot(aim.x, aim.y) > 0.3) && !(ballCtx && ballCtx.press);
    const target = show ? 0.7 : 0;
    aimArrow.material.opacity += (target - aimArrow.material.opacity) * Math.min(1, dt * 10);
    if (show) aimHolder.rotation.y = -Math.atan2(aim.x, aim.y) + Math.PI;
  }

  function updateCamera(dt, now) {
    let targetPos, targetLook, targetFov;
    if (cam.mode === "follow" && ballCtx) {
      const b = ball.ball.position;
      targetLook = new THREE.Vector3(b.x, Math.max(0.3, b.y * 0.8), b.z);
      targetPos = new THREE.Vector3(b.x * 0.3, 22 + Math.max(0, b.y) * 0.4, 52 + b.z * 0.12);
      const radial = Math.hypot(targetPos.x, targetPos.z);
      if (radial > 58) { targetPos.x *= 58 / radial; targetPos.z *= 58 / radial; }
      const reach = targetPos.distanceTo(targetLook);
      targetFov = THREE.MathUtils.radToDeg(2 * Math.atan((9 + Math.max(0, b.y) * 0.5) / reach));
    } else if (cam.mode === "wicket") {
      /* low, side-on close-up of the broken stumps */
      targetPos = WICKET_CAM.pos; targetLook = WICKET_CAM.look; targetFov = 30;
    } else {
      targetPos = BROADCAST.pos; targetLook = BROADCAST.look; targetFov = baseFov();
      /* small push-in as the bowler reaches the crease */
      if (ballCtx && state !== "after") {
        const tau = now - ballCtx.releaseAt;
        const k = Math.max(0, Math.min(1, (tau + 1.2) / 1.2));
        targetFov = baseFov() * (1 - 0.07 * k);
      }
    }
    let rate = settings.reduceMotion ? 1 : Math.min(1, dt * (cam.mode === "follow" ? 2.6 : 5));
    let lookRate = settings.reduceMotion ? 1 : Math.min(1, dt * (cam.mode === "follow" ? 7 : 5));
    if (cam.mode === "wicket") { rate = Math.min(1, dt * 0.6); lookRate = 1; }
    if (cam.snap) { rate = lookRate = 1; cam.snap = false; }
    cam.pos.lerp(targetPos, rate);
    cam.look.lerp(targetLook, lookRate);
    cam.fov += (targetFov - cam.fov) * (cam.mode === "wicket" ? 1 : rate);
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
    if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
    /* Keep the ball readable on screen: never smaller than ~0.7% of the height. */
    const d = camera.position.distanceTo(ball.ball.position);
    /* only far off (a broadcast view of the outfield) is it kept from shrinking to nothing */
    const minSize = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.0055;
    ball.ball.scale.setScalar(Math.max(1, minSize / (PITCH.ballRadius * 2)));
  }

  function frame(real) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    frameWatch.tick((real - clock.frameReal) / 1000);
    const dtReal = Math.min(0.05, (real - clock.frameReal) / 1000);
    clock.frameReal = real;
    tick(dtReal);
  }
  function tick(dtReal) {
    pollPad();
    if (!paused) clock.game += dtReal;
    const now = clock.game;
    const dt = paused ? 0 : dtReal;
    if (!paused) {
      updateLogic(now);
      updateFigures(now, dt);
      updateBall(now);
      updateFlying(dt);
      updateWorld(now, dt);
      if (machine) {
        machine.update(dt);
        const c = ballCtx, tau = c ? now - c.releaseAt : -99;
        machine.fade(c && tau > -0.15 && tau < c.plan.t + 1.2 ? 0.12 : 1, dt);
      }
    }
    updateAimArrow(dtReal);
    updateCamera(dtReal, now);
    renderer.render(scene, camera);
  }

  /* Pause when the tab is hidden. */
  function onVisibility() { if (document.hidden) pause(); }
  document.addEventListener("visibilitychange", onVisibility);

  function destroy(restarting = false) {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(raf);
    audio.stop();
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    document.removeEventListener("visibilitychange", onVisibility);
    resizeObserver.disconnect();
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) [].concat(obj.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    renderer.dispose();
    host.innerHTML = "";
    host.hidden = true;
    html.classList.remove("game-on");
    if (!restarting) window.dispatchEvent(new Event("wcc:game-end"));
    if (active && active.destroy === destroy) active = null;
  }

  updateScore();
  clock.frameReal = performance.now();
  raf = requestAnimationFrame(frame);
  const startButton = ui.querySelector('[data-act="start"]');
  startButton.disabled = true;
  startButton.textContent = "Loading players…";
  playersReady.finally(() => {
    if (destroyed) return;
    startButton.disabled = false;
    startButton.textContent = "Start";
    if (!panelOpen() || panelOpen() === $("intro")) startButton.focus();
  });
  startButton.focus();

  return { ready: playersReady, destroy, freeze(on) { paused = on; clock.frameReal = performance.now(); }, advance(seconds) { const p = paused; paused = false; for (let t = 0; t < seconds; t += 1 / 60) tick(1 / 60); paused = p; clock.frameReal = performance.now(); }, begin, playShot: (shot) => playShot(shot, pressTimeNow()), shotPerfect(shot, offset = 0, aim) { if (aim) { input.padAim.x = aim.x; input.padAim.y = aim.y; } playShot(shot, ballCtx.releaseAt + ballCtx.plan.t - SWING_LEAD[shot] + offset); input.padAim.x = input.padAim.y = 0; }, debug: { session, get state() { return state; }, get ballCtx() { return ballCtx; }, camera, scene, renderer, get batter() { return batter; }, get bowler() { return bowler; }, get realBowler() { return realBowler; }, get squadBatter() { return squadBatter; }, rigs } };
}
