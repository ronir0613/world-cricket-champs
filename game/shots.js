/* ==========================================================================
   The batting shot table: which stroke the player gets for a direction, a
   shot key and the footwork, in the spirit of console cricket games.

   Directions are screen-relative and come in eight (keys can be combined for
   the diagonals; a stick gives any angle in between). In batter space:
     straight     back past the bowler         behind       towards the keeper
     offStraight  mid-off                      legBehind    fine leg
     off          cover / point                leg          midwicket / square leg
     offBehind    third man                    legStraight  mid-on
   Batter space: angle 0 is straight down the ground, + towards the leg side,
   for whichever hand the batter uses (the caller mirrors for a left-hander).

   pickShot({ aim, shot, foot, special, plan, delivery })
     aim      { x, y } batter space, y > 0 straight (length < 0.3: no direction)
     shot     "ground" | "loft" | "defend"
     foot     "front" | "back" | null (null: from the length of the ball)
     special  the sweep family (sweep, reverse sweep, paddle, scoop)
     plan     contactPlan(delivery) in batter space ({ front, at })
   -> { clip, label, angle, front, family, shot, auto }  auto: no direction held
   shotSuit(info, plan, delivery) -> 0.4..1, how well the stroke suits the ball.
   ========================================================================== */

const D = Math.PI / 180;
export const SECTORS = ["straight", "legStraight", "leg", "legBehind", "behind", "offBehind", "off", "offStraight"];

const S = (clip, deg, label, family) => ({ clip, angle: deg * D, label, family });
const TABLE = {
  ground: {
    front: {
      straight: S("straight_drive", 0, "Straight drive", "drive"),
      offStraight: S("off_drive", -24, "Off drive", "drive"),
      off: S("cover_drive", -55, "Cover drive", "drive"),
      offBehind: S("late_cut", -125, "Steer to third man", "glance"),
      behind: S("leg_glance", 158, "Fine glance", "glance"),
      legBehind: S("leg_glance", 132, "Leg glance", "glance"),
      leg: S("flick", 68, "Flick off the pads", "drive"),
      legStraight: S("on_drive", 26, "On drive", "drive")
    },
    back: {
      straight: S("back_punch", 0, "Back-foot punch", "punch"),
      offStraight: S("back_cover_punch", -32, "Back-foot drive", "punch"),
      off: S("cut", -82, "Square cut", "cut"),
      offBehind: S("late_cut", -125, "Late cut", "cut"),
      behind: S("late_cut", -150, "Dab to third man", "glance"),
      legBehind: S("leg_glance", 130, "Tuck off the hip", "glance"),
      leg: S("pull", 75, "Pull", "pull"),
      legStraight: S("pull", 44, "Pull to midwicket", "pull")
    }
  },
  loft: {
    front: {
      straight: S("lofted_drive", 0, "Lofted straight drive", "drive"),
      offStraight: S("lofted_drive", -24, "Lofted off drive", "drive"),
      off: S("inside_out", -52, "Inside-out over cover", "drive"),
      offBehind: S("upper_cut", -120, "Upper cut", "upper"),
      behind: S("scoop", 178, "Scoop over the keeper", "scoop"),
      legBehind: S("scoop", 150, "Ramp over fine leg", "scoop"),
      leg: S("slog", 62, "Slog to cow corner", "slog"),
      legStraight: S("slog", 34, "Lofted on drive", "slog")
    },
    back: {
      straight: S("lofted_drive", 0, "Back-foot loft", "drive"),
      offStraight: S("lofted_drive", -24, "Back-foot loft over mid-off", "drive"),
      off: S("upper_cut", -85, "Upper cut over point", "upper"),
      offBehind: S("upper_cut", -120, "Upper cut", "upper"),
      behind: S("hook", 155, "Hook fine", "hook"),
      legBehind: S("hook", 125, "Hook", "hook"),
      leg: S("pull", 72, "Lofted pull", "pull"),
      legStraight: S("pull", 46, "Pull over midwicket", "pull")
    }
  },
  special: {
    ground: {
      straight: S("sweep", 78, "Sweep", "sweep"),
      legStraight: S("sweep", 70, "Sweep", "sweep"),
      leg: S("sweep", 88, "Sweep square", "sweep"),
      legBehind: S("paddle_sweep", 132, "Paddle sweep", "sweep"),
      behind: S("scoop", 170, "Paddle scoop", "scoop"),
      offBehind: S("reverse_sweep", -125, "Reverse sweep fine", "reverse"),
      off: S("reverse_sweep", -88, "Reverse sweep", "reverse"),
      offStraight: S("reverse_sweep", -62, "Reverse sweep", "reverse")
    },
    loft: {
      straight: S("slog_sweep", 52, "Slog sweep", "sweep"),
      legStraight: S("slog_sweep", 48, "Slog sweep", "sweep"),
      leg: S("slog_sweep", 66, "Slog sweep", "sweep"),
      legBehind: S("paddle_sweep", 140, "Paddle over fine leg", "sweep"),
      behind: S("scoop", 178, "Scoop over the keeper", "scoop"),
      offBehind: S("reverse_sweep", -115, "Reverse ramp", "reverse"),
      off: S("reverse_sweep", -80, "Reverse slog", "reverse"),
      offStraight: S("reverse_sweep", -58, "Reverse hit over cover", "reverse")
    }
  }
};

/* the sector an aim points at, or null with no direction */
export function sectorOf(aim) {
  if (!aim || Math.hypot(aim.x, aim.y) < 0.3) return null;
  const a = Math.atan2(aim.x, aim.y);                    /* + towards leg */
  const i = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return { name: SECTORS[i], angle: a, centre: i * Math.PI / 4 };
}

/* with no direction held, play with the line of the ball */
function autoSector(plan, front) {
  const x = plan.at.x;
  if (x < -0.26) return front ? "off" : "off";
  if (x < -0.1) return "offStraight";
  if (x > 0.2) return front ? "leg" : "leg";
  if (x > 0.06) return "legStraight";
  return "straight";
}

/* how well a lofted stroke suits a good-length ball (see shotSuit) */
export const LOFT_GOOD_LENGTH = 0.88;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function pickShot({ aim, shot = "ground", foot = null, special = false, plan }) {
  const sector = sectorOf(aim);
  if (shot === "defend") {
    const front = foot ? foot === "front" : plan.front;
    const angle = sector ? Math.max(-0.7, Math.min(0.7, sector.angle * 0.35)) : plan.at.x * 0.6;
    return { clip: front ? "forward_defence" : "back_defence", label: front ? "Forward defence" : "Back-foot defence", angle, front, family: "defend", shot, auto: !sector };
  }
  /* sweeps and scoops are played down on one knee: always front foot */
  const front = special ? true : foot ? foot === "front" : plan.front;
  let name = sector ? sector.name : autoSector(plan, front);
  const table = special ? TABLE.special[shot === "loft" ? "loft" : "ground"] : TABLE[shot === "loft" ? "loft" : "ground"][front ? "front" : "back"];
  let entry = table[name];
  /* a ball at the head on the leg side is hooked rather than pulled */
  if (!special && !front && entry.clip === "pull" && plan.at.y > 1.2) entry = { ...entry, clip: "hook", label: shot === "loft" ? "Hook" : "Hook along the ground", family: "hook" };
  /* a wide one outside off on the front foot is reached for: a square drive */
  if (!special && front && shot !== "loft" && entry.clip === "cover_drive" && plan.at.x < -0.32) entry = { ...entry, clip: "square_drive", label: "Square drive", angle: -72 * D };
  /* a stick held between two sectors nudges the stroke that way (half the difference) */
  const nudge = sector ? wrap(sector.angle - sector.centre) * 0.5 : 0;
  return { clip: entry.clip, label: entry.label, angle: wrap(entry.angle + nudge), front, family: entry.family, shot, auto: !sector };
}

/* How well the chosen stroke suits this ball (on top of ball.js's own
   line rules): footwork against the length, sweeps against pace, etc. */
export function shotSuit(info, plan, delivery) {
  if (!info) return 1;
  const spin = !!delivery.spin;
  const pitchZ = delivery.bounce ? delivery.bounce.z : 0;
  const short = pitchZ > (spin ? 4.6 : 6.6);
  const full = !delivery.bounce || pitchZ < (spin ? 2.6 : 3.0);
  const yorker = !delivery.bounce || pitchZ < 1.2;
  let s = 1;
  if (info.family !== "defend") {
    if (info.front && short) s *= 0.62;                     /* lunging at a short ball */
    if (!info.front && yorker) s *= 0.45;                   /* back in the crease to a yorker */
    else if (!info.front && full) s *= 0.68;
  }
  const kneel = info.family === "sweep" || info.family === "reverse" || info.family === "scoop";
  if (kneel && plan.at.y > 0.95) s *= 0.45;                 /* down on one knee to a ball at the chest */
  if (info.family === "sweep") s *= spin ? 1 : 0.6;
  if (info.family === "reverse") s *= spin ? 0.85 : 0.5;
  if (info.family === "scoop") s *= spin ? 0.6 : full ? 0.9 : 0.55;
  if (info.family === "upper" && (plan.at.x > -0.12 || plan.at.y < 0.85)) s *= 0.55;
  if (info.family === "hook" && plan.at.y < 1.0) s *= 0.7;
  if (info.family === "glance" && plan.at.x < -0.25 && info.angle > 0) s *= 0.55;
  if (info.family === "slog" && spin === false && short) s *= 0.75;
  /* going aerial needs the right ball: a full one to drive or slog, a short
     one to pull, hook or upper-cut. Lofting a good length or a yorker is a
     risk that the field punishes. */
  if (info.shot === "loft" && !kneel) {
    const pullFamily = info.family === "pull" || info.family === "hook" || info.family === "upper";
    if (yorker) s *= 0.7;
    else if (!full && !short) s *= LOFT_GOOD_LENGTH;
    else if (short && !pullFamily) s *= 0.75;
  }
  return Math.max(0.35, Math.min(1, s));
}

/* Every stroke, for the controls guide */
export function shotGuide() {
  const rows = [];
  const add = (mode, foot, t) => SECTORS.forEach((k) => rows.push({ mode, foot, dir: k, ...t[k] }));
  add("ground", "front", TABLE.ground.front); add("ground", "back", TABLE.ground.back);
  add("loft", "front", TABLE.loft.front); add("loft", "back", TABLE.loft.back);
  add("sweep", "front", TABLE.special.ground); add("sweep-loft", "front", TABLE.special.loft);
  return rows;
}
