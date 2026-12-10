/* ==========================================================================
   Fifteen grounds from round the world, from heritage grounds to mega
   bowls and a few that are simply spectacular. Built from the same parts as
   the CWC27 grounds (see grounds.js for the parts and the angle rules: 0 is
   the scoreboard end, 180 behind the striker, 270 the dugouts).

   Made-up grounds in the spirit of each venue, not copies of the real ones.
   ========================================================================== */

export const WORLD_GROUNDS = {
  /* A red-brick pavilion with turrets, a white media pod across the ground,
     tented stands, plane trees and the city beyond */
  lords: {
    seats: ["#c8102e", "#e6e9ef", "#1d2b5a"],
    land: "#4f7a3c", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.95,
    parts: [
      { type: "pavilion", a: 270, r: 97, w: 56, floors: 3, wall: "#a8553f", roof: "#4a5560", trim: "#efe8da" },
      { type: "tower", a: 259, r: 104, w: 5, h: 19, colour: "#a8553f", cap: "spire", capColour: "#4a5560" },
      { type: "tower", a: 281, r: 104, w: 5, h: 19, colour: "#a8553f", cap: "spire", capColour: "#4a5560" },
      { type: "stand", from: 248, to: 292, tiers: [[88, 1, 95, 5]], fill: 0.6, seats: ["#2f5a3a"], wall: "#2f3a2f", facade: "#d9cdb5" },
      { type: "stand", from: 60, to: 120, tiers: [[88, 2, 102, 11]], fill: 0.7, facade: "#d6dbe2" },
      { type: "pod", a: 90, r: 110, y: 25, w: 52 },
      { type: "stand", from: 120, to: 200, tiers: [[88, 2, 104, 13], [105, 15, 114, 22]], band: "led", fill: 0.72,
        roof: { style: "flat", r: 100, h: 27, colour: "#ffffff", tents: 6 }, facade: "#d6dbe2" },
      { type: "stand", from: 200, to: 248, tiers: [[88, 2, 102, 12], [103, 15, 113, 24]], fill: 0.72, roof: { style: "arc", r: 101, h: 30, rise: 3, colour: "#f4f6f8" }, facade: "#d6dbe2" },
      { type: "stand", from: 292, to: 420, tiers: [[88, 2, 104, 13]], fill: 0.7, roof: { style: "flat", r: 97, h: 19, colour: "#ffffff", tents: 5 }, facade: "#d6dbe2" },
      { type: "trees", kind: "oak", from: 120, to: 200, r0: 118, r1: 132, n: 22, seed: 31 },
      { type: "city", from: 150, to: 230, r0: 250, r1: 380, n: 20, hMin: 18, hMax: 60, seed: 32 },
      { type: "screen", a: 180, r: 113, y: 30, w: 22, h: 11 },
      { type: "screen", a: 0, r: 106, y: 26, w: 22, h: 11, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 116, h: 56 },
    spider: false
  },

  /* A colossal bowl of four different stands: the members' side with its
     glass boxes and cream facade, a towering three-tier stand opposite under a
     sweeping roof, two end stands with the giant screens sitting on their
     roof edges, six tall light towers, the city skyline beyond */
  mcg: {
    still: [150, 205],
    seats: ["#1d2b5a", "#2453a8", "#e6e9ef"],
    land: "#5b7c3a", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 1.0,
    parts: [
      { type: "stand", from: 232, to: 308, tiers: [[88, 2, 103, 13], [104, 17, 115, 27], [116, 31, 127, 41]], band: "glass", fill: 0.8,
        seats: ["#7a1f3d", "#a8324f", "#e6e9ef"], facade: "#e6dcc6", back: "#d9cdb5", roof: { style: "arc", r: 100, h: 49, rise: 4, colour: "#e3e7ec" } },
      { type: "stand", from: 28, to: 152, tiers: [[88, 2, 104, 14], [105, 18, 118, 30], [119, 34, 134, 48]], band: "led", fill: 0.84,
        seats: ["#1d2b5a", "#2453a8", "#e6e9ef"], roof: { style: "arc", r: 103, h: 58, rise: 8, colour: "#eef1f5" } },
      { type: "stand", from: 308, to: 388, tiers: [[88, 2, 104, 14], [105, 18, 117, 29], [118, 33, 128, 42]], band: "glass", fill: 0.82,
        seats: ["#1f5fbf", "#c9a227", "#e6e9ef"], roof: { style: "flat", r: 103, h: 51, colour: "#e9edf2" } },
      { type: "stand", from: 152, to: 232, tiers: [[88, 2, 104, 14], [105, 18, 117, 29], [118, 33, 128, 42]], band: "led", fill: 0.82,
        seats: ["#2f6fd6", "#e6e9ef", "#c8102e"], roof: { style: "flat", r: 103, h: 51, colour: "#e9edf2" } },
      { type: "trees", kind: "oak", from: 200, to: 330, r0: 150, r1: 190, n: 40, seed: 60 },
      { type: "city", from: 280, to: 350, r0: 380, r1: 500, n: 34, hMin: 60, hMax: 200, seed: 33 },
      { type: "screen", a: 180, r: 102, y: 59.5, w: 34, h: 15, legs: false },
      { type: "screen", a: 0, r: 102, y: 59.5, w: 34, h: 15, legs: false, score: true }
    ],
    lights: { type: "towers", angles: [30, 90, 150, 210, 270, 330], r: 165, h: 112 },
    spider: [{ a: 45, r: 140, h: 62 }, { a: 135, r: 140, h: 62 }, { a: 225, r: 140, h: 62 }, { a: 315, r: 140, h: 62 }]
  },

  /* A steep, packed two-tier bowl under white tented roofs, palms outside,
     the city in the humid haze */
  eden: {
    still: [140, 200],   /* card camera [height, distance]: above the roof */
    seats: ["#1f5fbf", "#f2c230", "#c8102e", "#3aa35b"],
    land: "#5a7a3a", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.65,
    parts: [
      { type: "stand", from: 0, to: 360, tiers: [[88, 2, 108, 18], [109, 22, 130, 40]], band: "led", fill: 0.92,
        roof: { style: "flat", r: 113, h: 48, colour: "#f6f7f8", tents: 5 }, facade: "#c9ced6" },
      { type: "trees", kind: "palm", from: 0, to: 360, r0: 140, r1: 165, n: 44, seed: 34 },
      { type: "city", from: 120, to: 240, r0: 280, r1: 420, n: 30, hMin: 20, hMax: 70, seed: 35 },
      { type: "screen", a: 180, r: 107, y: 26, w: 30, h: 13 },
      { type: "screen", a: 0, r: 107, y: 26, w: 28, h: 13, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 146, h: 92 },
    spider: [{ a: 45, r: 130, h: 50 }, { a: 135, r: 130, h: 50 }, { a: 225, r: 130, h: 50 }, { a: 315, r: 130, h: 50 }]
  },

  /* The biggest of them all: three vast tiers all the way round and no
     towers, only a ring of lights along the roof */
  ahmedabad: {
    still: [170, 220],   /* card camera [height, distance]: above the roof */
    seats: ["#1f4f9a", "#2a5fae", "#e6e9ef", "#f08a3c"],
    land: "#9a8a62", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.85,
    parts: [
      { type: "stand", from: 0, to: 360, tiers: [[88, 2, 106, 16], [107, 20, 124, 34], [125, 38, 146, 56]], band: "glass", fill: 0.85,
        roof: { style: "flat", r: 128, h: 66, colour: "#eef1f5" }, facade: "#c9ced6" },
      { type: "screen", a: 180, r: 106, y: 25, w: 30, h: 12 },
      { type: "screen", a: 0, r: 106, y: 25, w: 30, h: 12, score: true }
    ],
    lights: { type: "ring", r: 128, h: 65 },
    spider: [{ a: 45, r: 126, h: 64 }, { a: 135, r: 126, h: 64 }, { a: 225, r: 126, h: 64 }, { a: 315, r: 126, h: 64 }]
  },

  /* Tall, steep stands packed close to the field under a row of white
     fabric peaks on masts, the Arabian Sea and Marine Drive's curve of
     towers beyond the open end behind the striker */
  wankhede: {
    seats: ["#1f5fbf", "#2f6fd6", "#f2c230"],
    land: "#5a7a40", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.75,
    parts: [
      { type: "stand", from: 205, to: 515, tiers: [[88, 2, 103, 14], [104, 18, 116, 31]], band: "led", fill: 0.9,
        roof: { style: "flat", r: 101, h: 38, colour: "#ffffff", tents: 10 }, facade: "#d6dbe2" },
      { type: "stand", from: 155, to: 205, tiers: [[88, 1.5, 96, 7]], fill: 0.85, facade: "#d6dbe2", roof: { style: "flat", r: 92, h: 13, colour: "#ffffff", tents: 4 } },
      { type: "trees", kind: "palm", from: 150, to: 210, r0: 101, r1: 116, n: 14, seed: 36 },
      { type: "water", from: 115, to: 245, r0: 200, r1: 1100, colour: "#3f7fa0", shore: "#b8b2a4" },
      { type: "city", from: 232, to: 300, r0: 220, r1: 360, n: 34, hMin: 50, hMax: 170, seed: 37 },
      { type: "city", from: 60, to: 128, r0: 220, r1: 360, n: 30, hMin: 40, hMax: 150, seed: 38 },
      { type: "city", from: 300, to: 420, r0: 260, r1: 400, n: 26, hMin: 30, hMax: 110, seed: 61 },
      { type: "screen", a: 180, r: 100, y: 12, w: 22, h: 11 },
      { type: "screen", a: 0, r: 117, y: 47, w: 24, h: 12, score: true }
    ],
    lights: { type: "towers", angles: [40, 140, 220, 320], r: 126, h: 86 },
    spider: [{ a: 45, r: 120, h: 45 }, { a: 135, r: 120, h: 45 }, { a: 225, r: 120, h: 45 }, { a: 315, r: 120, h: 45 }]
  },

  /* Chennai's old ground by the Bay of Bengal: stands of yellow seats under
     wavy white membrane roofs, the pavilion on the dugout side, the sea and
     its breeze beyond the low end, palms all round */
  chepauk: {
    seats: ["#f2c230", "#e8b020", "#f6d65a", "#1f5fbf"],
    land: "#6a7a48", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.8,
    parts: [
      { type: "stand", from: 245, to: 295, tiers: [[88, 2, 100, 10], [101, 13, 110, 21]], band: "glass", fill: 0.85,
        roof: { style: "arc", r: 98, h: 27, rise: 3, colour: "#f4f6f8" }, facade: "#e6e0d2", seats: ["#1f5fbf", "#f2c230"] },
      { type: "stand", from: 295, to: 430, tiers: [[88, 2, 102, 12], [103, 16, 114, 26]], band: "led", fill: 0.9,
        roof: { style: "flat", r: 99, h: 31, rise: 3, colour: "#ffffff", wave: 7, bay: 20 }, facade: "#e6e0d2" },
      { type: "stand", from: 130, to: 245, tiers: [[88, 2, 102, 12], [103, 16, 114, 26]], band: "led", fill: 0.9,
        roof: { style: "flat", r: 99, h: 31, rise: 3, colour: "#ffffff", wave: 7, bay: 20 }, facade: "#e6e0d2" },
      { type: "stand", from: 70, to: 130, tiers: [[88, 1.5, 98, 8]], fill: 0.85, facade: "#e6e0d2",
        roof: { style: "flat", r: 93, h: 15, rise: 2, colour: "#ffffff", wave: 4, bay: 16 } },
      { type: "trees", kind: "palm", from: 60, to: 140, r0: 102, r1: 150, n: 30, seed: 62 },
      { type: "trees", kind: "palm", from: 140, to: 440, r0: 128, r1: 160, n: 50, seed: 63 },
      { type: "city", from: 120, to: 300, r0: 190, r1: 320, n: 50, hMin: 12, hMax: 45, seed: 64 },
      { type: "water", from: 40, to: 140, r0: 300, r1: 1100, colour: "#2f7fa6" },
      { type: "screen", a: 180, r: 112, y: 30, w: 24, h: 12 },
      { type: "screen", a: 90, r: 104, y: 18, w: 22, h: 11, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 124, h: 84 },
    spider: false
  },

  /* Between an old sea fort and the ocean: ramparts, a lighthouse and a
     clock tower behind the striker, palms and the sea round the rest */
  galle: {
    seats: ["#1f5fbf", "#f2c230", "#c8102e"],
    land: "#6a8a4a", grass: "#ffffff", apron: "#3f7a35", fence: "picket", air: 0.8,
    parts: [
      { type: "rampart", from: 130, to: 230, r: 108, h: 9, width: 8, colour: "#b3a688" },
      { type: "tower", a: 207, r: 120, w: 5, h: 26, shape: "round", colour: "#f4f4f0", cap: "lamp", capColour: "#5b6770" },
      { type: "tower", a: 152, r: 121, w: 5, h: 19, colour: "#e8e0cc", cap: "clock", capColour: "#7a4a3a" },
      { type: "water", from: 110, to: 250, r0: 135, r1: 1100, colour: "#2f7fa6" },
      { type: "water", from: 290, to: 430, r0: 130, r1: 1100, colour: "#2f7fa6" },
      { type: "pavilion", a: 270, r: 96, w: 30, floors: 2, wall: "#f2ece0", roof: "#8a3f2a", trim: "#ffffff" },
      { type: "stand", from: 250, to: 290, tiers: [[88, 1, 94, 4]], fill: 0.5, facade: "#d9d2bf" },
      { type: "stand", from: 30, to: 100, tiers: [[88, 1.2, 98, 7]], fill: 0.5, roof: { style: "flat", r: 92, h: 12, colour: "#e3e6ea" }, facade: "#d9d2bf" },
      { type: "bank", from: 100, to: 250, r1: 100, h1: 3, fill: 0.45 },
      { type: "bank", from: 290, to: 390, r1: 99, h1: 2.5, fill: 0.35 },
      { type: "trees", kind: "palm", from: 290, to: 400, r0: 101, r1: 125, n: 26, seed: 39 },
      { type: "trees", kind: "palm", from: 100, to: 125, r0: 101, r1: 106, n: 5, seed: 40 },
      { type: "screen", a: 0, r: 100, y: 8, w: 16, h: 8, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 104, h: 45 },
    spider: false
  },

  /* High in the hills, 1,450 m up: the whole Dhauladhar range towering
     behind the striker, snow down its gullies and cloud along its foot,
     dark pine ridges in front of it and pines right up to the rope. Small
     stands of red, yellow, blue and green seats under rows of red gabled
     roofs, a cream pavilion with steep gables, grass banks in between */
  dharamsala: {
    still: [42, 170],
    seats: ["#c8102e", "#f2c230", "#1f5fbf", "#3aa35b"],
    land: "#3f5f36", grass: "#ffffff", apron: "#3f7a35", fence: "picket", air: 1.6,
    parts: [
      { type: "massif", from: 85, to: 350, crest: 940, h: 420, n: 28, seed: 7, snow: 0.4, low: "#29432c", mid: "#5f6658", rock: "#474a52", fog: 0.26 },
      { type: "hills", from: 100, to: 320, r: 380, h: 30, colour: "#2b4a2e", seed: 3, depth: 90, forest: 1800, treeLine: 1.1, forestColour: "#1f3823" },
      { type: "hills", r: 215, h: 15, colour: "#34553a", seed: 8, depth: 50, forest: 1000, treeLine: 1.1, forestColour: "#24402a" },
      { type: "pavilion", a: 270, r: 97, w: 40, floors: 3, depth: 16, roofH: 5.5, wall: "#f1ebdd", roof: "#8e2f27", trim: "#ffffff", gables: 5 },
      { type: "stand", from: 250, to: 290, tiers: [[88, 1, 94, 4]], fill: 0.55, facade: "#e6dfcf", seats: ["#8e2f27", "#e6e9ef"] },
      { type: "stand", from: 296, to: 336, tiers: [[88, 1.5, 100, 8]], fill: 0.55, facade: "#ece5d5", seats: ["#c8102e", "#e04848"], roof: { style: "gable", r: 93, h: 13, colour: "#a8322a", bay: 9, pitch: 3 } },
      { type: "stand", from: 336, to: 384, tiers: [[88, 1.5, 100, 8]], fill: 0.55, facade: "#ece5d5", seats: ["#f2c230", "#f5d460"], roof: { style: "gable", r: 93, h: 13, colour: "#a8322a", bay: 9, pitch: 3 } },
      { type: "stand", from: 24, to: 72, tiers: [[88, 1.5, 100, 8]], fill: 0.55, facade: "#ece5d5", seats: ["#1f5fbf", "#3f7fd8"], roof: { style: "gable", r: 93, h: 13, colour: "#a8322a", bay: 9, pitch: 3 } },
      { type: "stand", from: 72, to: 118, tiers: [[88, 1.5, 100, 8]], fill: 0.55, facade: "#ece5d5", seats: ["#3aa35b", "#5cbf78"], roof: { style: "gable", r: 93, h: 13, colour: "#a8322a", bay: 9, pitch: 3 } },
      { type: "bank", from: 118, to: 250, r1: 98, h1: 3, fill: 0.3 },
      { type: "trees", kind: "pine", from: 118, to: 158, r0: 102, r1: 170, n: 45, seed: 41 },
      { type: "trees", kind: "pine", from: 202, to: 250, r0: 102, r1: 170, n: 50, seed: 43 },
      { type: "trees", kind: "pine", from: 158, to: 202, r0: 140, r1: 185, n: 26, seed: 44 },
      { type: "trees", kind: "pine", from: 290, to: 480, r0: 112, r1: 175, n: 90, seed: 42 },
      { type: "screen", a: 0, r: 103, y: 18, w: 16, h: 8, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 108, h: 50 },
    spider: false
  },

  /* Grass banks by a lake, jagged snowy peaks over the water, autumn trees */
  queenstown: {
    seats: ["#1d2b5a", "#e6e9ef"],
    land: "#5f7a45", grass: "#ffffff", apron: "#3f7a35", fence: "picket", air: 1.4,
    parts: [
      { type: "water", from: 110, to: 260, r0: 150, r1: 1100, colour: "#2f7fa0" },
      { type: "mountain", a: 182, r: 470, width: 130, h: 175, depth: 220, jagged: true, snow: 0.45, low: "#5a5a58", high: "#8c8a86" },
      { type: "hills", from: 290, to: 430, r: 380, h: 110, colour: "#6a7a5a", jagged: true, snow: 0.6, seed: 4, forest: 300, treeLine: 0.35 },
      { type: "pavilion", a: 270, r: 95, w: 26, floors: 1, wall: "#f4efe6", roof: "#3a4a5a", trim: "#ffffff" },
      { type: "bank", from: 285, to: 615, r1: 100, h1: 3.5, fill: 0.5 },
      { type: "trees", kind: "willow", from: 300, to: 420, r0: 104, r1: 122, n: 20, seed: 43 },
      { type: "trees", kind: "pine", from: 40, to: 110, r0: 104, r1: 130, n: 22, seed: 44 },
      { type: "trees", kind: "msasa", from: 120, to: 245, r0: 104, r1: 125, n: 22, seed: 45 },
      { type: "screen", a: 0, r: 100, y: 6, w: 14, h: 7, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 106, h: 45 },
    spider: false
  },

  /* A ground in the middle of town: grass banks, a heritage stand, houses
     all round and green hills over the roofs */
  basin: {
    seats: ["#1d2b5a", "#e6e9ef", "#c8102e"],
    land: "#5b7c3a", grass: "#ffffff", apron: "#3f7a35", fence: "picket", air: 1.1,
    parts: [
      { type: "pavilion", a: 270, r: 97, w: 44, floors: 2, wall: "#e9e4d8", roof: "#9a3a2a", trim: "#ffffff" },
      { type: "stand", from: 245, to: 295, tiers: [[88, 1, 95, 5]], fill: 0.55, facade: "#d9d2bf" },
      { type: "stand", from: 60, to: 110, tiers: [[88, 1.5, 99, 8]], fill: 0.55, roof: { style: "flat", r: 93, h: 13, colour: "#e3e6ea" }, facade: "#d6dbe2" },
      { type: "bank", from: 110, to: 245, r1: 100, h1: 3.5, fill: 0.45 },
      { type: "bank", from: 295, to: 420, r1: 100, h1: 3.5, fill: 0.45 },
      { type: "trees", kind: "oak", from: 120, to: 240, r0: 104, r1: 114, n: 12, seed: 46 },
      { type: "city", kind: "houses", from: 0, to: 360, r0: 135, r1: 250, n: 220, seed: 47 },
      { type: "city", from: 140, to: 215, r0: 270, r1: 360, n: 18, hMin: 20, hMax: 70, seed: 59 },
      { type: "hills", r: 360, h: 90, colour: "#4f6a42", seed: 6, forest: 600, treeLine: 0.7, forestColour: "#3a5a34" },
      { type: "screen", a: 0, r: 100, y: 8, w: 16, h: 8, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 104, h: 45 },
    spider: false
  },

  /* Island colours: blue-and-gold stands, a party stand, palms and a
     turquoise sea behind the striker */
  kensington: {
    seats: ["#00267f", "#ffc726"],
    land: "#5a8a40", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.9,
    parts: [
      { type: "stand", from: 200, to: 320, tiers: [[88, 2, 100, 10], [101, 13, 110, 21]], band: "led", fill: 0.75, roof: { style: "arc", r: 99, h: 28, rise: 4, colour: "#ffffff" }, facade: "#e2e6ea" },
      { type: "stand", from: 320, to: 420, tiers: [[88, 2, 100, 10]], fill: 0.72, seats: ["#f08a3c", "#ffc726"], roof: { style: "flat", r: 94, h: 15, colour: "#ffffff" }, facade: "#e2e6ea" },
      { type: "stand", from: 60, to: 150, tiers: [[88, 2, 100, 10]], fill: 0.72, seats: ["#3aa35b", "#ffc726"], roof: { style: "flat", r: 94, h: 15, colour: "#ffffff", tents: 5 }, facade: "#e2e6ea" },
      { type: "stand", from: 150, to: 200, tiers: [[88, 1.5, 96, 5]], fill: 0.92, seats: ["#d43c3c", "#f2c230", "#3aa35b", "#1f5fbf", "#f08a3c"], facade: "#e2e6ea" },
      { type: "water", from: 130, to: 240, r0: 170, r1: 1100, colour: "#1f9ab8" },
      { type: "trees", kind: "palm", from: 140, to: 240, r0: 100, r1: 150, n: 30, seed: 48 },
      { type: "trees", kind: "palm", from: 20, to: 60, r0: 104, r1: 120, n: 8, seed: 49 },
      { type: "screen", a: 180, r: 100, y: 12, w: 20, h: 10 },
      { type: "screen", a: 0, r: 104, y: 17, w: 20, h: 10, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 118, h: 70 },
    spider: false
  },

  /* Sweeping sail roofs on both sides, a grassy hill under fig trees at the
     scoreboard end and twin cathedral spires beyond it */
  adelaide: {
    seats: ["#1d2b5a", "#c8102e", "#e6e9ef"],
    land: "#5b7c3a", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 1.05,
    parts: [
      { type: "stand", from: 200, to: 340, tiers: [[88, 2, 102, 12], [103, 15, 116, 28], [117, 31, 124, 38]], band: "glass", fill: 0.72,
        roof: { style: "arc", r: 104, h: 46, rise: 9, colour: "#f4f6f8" }, facade: "#d6dbe2" },
      { type: "stand", from: 30, to: 160, tiers: [[88, 2, 102, 12], [103, 15, 116, 28], [117, 31, 124, 38]], band: "glass", fill: 0.72,
        roof: { style: "arc", r: 104, h: 46, rise: 9, colour: "#f4f6f8" }, facade: "#d6dbe2" },
      { type: "stand", from: 160, to: 200, tiers: [[88, 2, 100, 10]], fill: 0.7, facade: "#d6dbe2" },
      { type: "bank", from: 340, to: 390, r1: 101, h1: 4, fill: 0.55 },
      { type: "trees", kind: "fig", from: 338, to: 392, r0: 104, r1: 118, n: 10, seed: 50 },
      { type: "tower", a: 352, r: 250, w: 9, h: 46, colour: "#b8a888", cap: "spire", capColour: "#6a6f72" },
      { type: "tower", a: 8, r: 250, w: 9, h: 46, colour: "#b8a888", cap: "spire", capColour: "#6a6f72" },
      { type: "tower", a: 0, r: 262, w: 16, h: 24, colour: "#b8a888", cap: "flat" },
      { type: "city", from: 150, to: 215, r0: 300, r1: 420, n: 22, hMin: 30, hMax: 95, seed: 51 },
      { type: "screen", a: 180, r: 100, y: 16, w: 24, h: 12 },
      { type: "screen", a: 0, r: 104, y: 13, w: 26, h: 12, score: true }
    ],
    lights: { type: "towers", angles: [40, 140, 220, 320], r: 132, h: 86 },
    spider: false
  },

  /* The desert ground: arched stands round the bowl, dunes beyond, a
     minaret and a dome against the sky */
  sharjah: {
    seats: ["#d9cdb0", "#c8102e", "#3aa35b"],
    land: "#c9a878", grass: "#ffffff", apron: "#6a8a3a", fence: "led", air: 1.0,
    parts: [
      { type: "stand", from: 200, to: 340, tiers: [[88, 1.5, 102, 10]], fill: 0.6, roof: { style: "flat", r: 94, h: 15, colour: "#e8dcc0" }, facade: "#e2d6b8", arches: { wall: "#d9c8a0", arch: "#f2ead8" } },
      { type: "stand", from: 20, to: 160, tiers: [[88, 1.5, 100, 8]], fill: 0.55, facade: "#e2d6b8", arches: { wall: "#d9c8a0", arch: "#f2ead8" } },
      { type: "stand", from: 160, to: 200, tiers: [[88, 1.5, 96, 5]], fill: 0.5, facade: "#e2d6b8" },
      { type: "stand", from: 340, to: 380, tiers: [[88, 1.5, 96, 5]], fill: 0.5, facade: "#e2d6b8" },
      { type: "tower", a: 176, r: 220, w: 4, h: 42, shape: "round", colour: "#f2ead8", cap: "spire", capColour: "#d9c08a" },
      { type: "tower", a: 186, r: 232, w: 18, h: 11, colour: "#efe4cc", cap: "dome", capColour: "#e8d8a8" },
      { type: "city", from: 120, to: 240, r0: 250, r1: 360, n: 24, hMin: 10, hMax: 35, seed: 52 },
      { type: "hills", r: 300, h: 26, colour: "#d9b98a", seed: 3, depth: 120 },
      { type: "hills", r: 500, h: 50, colour: "#e2c79a", seed: 8 },
      { type: "screen", a: 180, r: 100, y: 12, w: 20, h: 10 },
      { type: "screen", a: 0, r: 100, y: 12, w: 20, h: 10, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 116, h: 70 },
    spider: false
  },

  /* A modern bowl lit by a ring of lights round its roof, the desert city
     and one impossibly tall tower on the skyline */
  dubai: {
    seats: ["#2453a8", "#e6e9ef", "#c8102e"],
    land: "#d8b98a", grass: "#ffffff", apron: "#6a8a3a", fence: "led", air: 0.9,
    parts: [
      { type: "stand", from: 0, to: 360, tiers: [[88, 2, 104, 13], [105, 17, 118, 30]], band: "glass", fill: 0.7,
        roof: { style: "flat", r: 102, h: 40, colour: "#e9edf2" }, facade: "#c9ced6" },
      { type: "city", from: 140, to: 220, r0: 360, r1: 480, n: 32, hMin: 60, hMax: 220, seed: 53 },
      { type: "tower", a: 190, r: 460, w: 16, h: 330, shape: "round", colour: "#cfd6de", cap: "spire", capColour: "#cfd6de" },
      { type: "hills", r: 300, h: 22, colour: "#e0c18f", seed: 5, depth: 120 },
      { type: "screen", a: 180, r: 104, y: 22, w: 26, h: 11 },
      { type: "screen", a: 0, r: 104, y: 22, w: 26, h: 11, score: true }
    ],
    lights: { type: "ring", r: 102, h: 39 },
    spider: false
  },

  /* In a green valley: grass banks, tea bushes up the hillsides, misty
     hills all round */
  pallekele: {
    seats: ["#1f5fbf", "#f2c230"],
    land: "#4f7a3c", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.6,
    parts: [
      { type: "stand", from: 250, to: 290, tiers: [[88, 2, 100, 10], [101, 13, 108, 19]], band: "glass", fill: 0.6, roof: { style: "arc", r: 99, h: 25, rise: 3, colour: "#e9edf2" }, facade: "#d6dbe2" },
      { type: "stand", from: 70, to: 110, tiers: [[88, 2, 100, 10]], fill: 0.55, roof: { style: "arc", r: 94, h: 15, rise: 3, colour: "#e9edf2" }, facade: "#d6dbe2" },
      { type: "bank", from: 110, to: 250, r1: 102, h1: 4, fill: 0.4 },
      { type: "bank", from: 290, to: 430, r1: 102, h1: 4, fill: 0.4 },
      { type: "trees", kind: "tea", from: 110, to: 250, r0: 115, r1: 200, n: 360, seed: 54 },
      { type: "trees", kind: "tea", from: 290, to: 430, r0: 115, r1: 200, n: 360, seed: 55 },
      { type: "trees", kind: "gum", from: 0, to: 360, r0: 160, r1: 210, n: 40, seed: 56 },
      { type: "hills", r: 240, h: 70, colour: "#3f6e36", seed: 4, depth: 120, forest: 500, treeLine: 0.95, forestColour: "#2f5a2c" },
      { type: "hills", r: 420, h: 130, colour: "#58805a", seed: 9, forest: 700, treeLine: 0.8, forestColour: "#3a6236" },
      { type: "screen", a: 180, r: 104, y: 12, w: 20, h: 10 },
      { type: "screen", a: 0, r: 104, y: 12, w: 20, h: 10, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 108, h: 55 },
    spider: false
  },

  /* An enclosed bowl wrapped in terracotta arches, green seats, a domed
     building and minarets on the skyline */
  lahore: {
    seats: ["#2f8a4c", "#e6e9ef"],
    land: "#8a7a50", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.75,
    parts: [
      { type: "stand", from: 240, to: 300, tiers: [[88, 2, 104, 13], [105, 16, 114, 23]], band: "led", fill: 0.82, roof: { style: "flat", r: 102, h: 30, colour: "#eef1f5" }, facade: "#c9a688", arches: { wall: "#b5583a", arch: "#efe2c4" } },
      { type: "stand", from: 300, to: 600, tiers: [[88, 2, 104, 13], [105, 16, 114, 23]], band: "led", fill: 0.82, facade: "#c9a688", arches: { wall: "#b5583a", arch: "#efe2c4" } },
      { type: "tower", a: 180, r: 300, w: 30, h: 18, colour: "#c9b6a0", cap: "dome", capColour: "#e9e0d0" },
      { type: "tower", a: 172, r: 300, w: 4, h: 46, shape: "round", colour: "#c9b6a0", cap: "dome", capColour: "#e9e0d0" },
      { type: "tower", a: 188, r: 300, w: 4, h: 46, shape: "round", colour: "#c9b6a0", cap: "dome", capColour: "#e9e0d0" },
      { type: "city", from: 140, to: 220, r0: 230, r1: 380, n: 26, hMin: 15, hMax: 55, seed: 57 },
      { type: "trees", kind: "oak", from: 0, to: 360, r0: 125, r1: 145, n: 40, seed: 58 },
      { type: "screen", a: 180, r: 114, y: 31, w: 26, h: 13 },
      { type: "screen", a: 0, r: 114, y: 31, w: 26, h: 13, score: true }
    ],
    lights: { type: "towers", angles: [35, 145, 215, 325], r: 124, h: 78 },
    spider: false
  },
  /* ---------- Story Mode grounds (Lancashire and Yorkshire) ---------- */

  /* Headingley, Leeds. Behind the striker the big double-decker stand it
     shares with the rugby ground next door, under one deep cantilever roof;
     opposite, the Kirkstall Lane end and the red-brick terraces of the
     streets round it; the open, steep Western Terrace on one side, the
     glass-fronted modern pavilion by the dugouts; four tall masts */
  headingley: {
    seats: ["#1f4f9a", "#2a5fae", "#e6e9ef"],
    land: "#4f7a3c", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.9,
    parts: [
      { type: "stand", from: 140, to: 220, tiers: [[88, 2, 104, 14], [105, 18, 118, 31]], band: "glass", fill: 0.86,
        seats: ["#1f4f9a", "#2a5fae", "#e6e9ef"], facade: "#c9ced6", back: "#b9c0c8", roof: { style: "flat", r: 100, h: 39, colour: "#e9edf2" } },
      { type: "stand", from: 245, to: 295, tiers: [[88, 2, 98, 9], [99, 12, 107, 20]], band: "glass", fill: 0.7,
        seats: ["#1f4f9a", "#e6e9ef"], facade: "#d6dbe2", roof: { style: "flat", r: 96, h: 25, colour: "#eef1f5" } },
      { type: "stand", from: 40, to: 140, tiers: [[88, 1.5, 106, 13]], fill: 0.88, seats: ["#e6e9ef", "#cfd6de", "#1f4f9a"], facade: "#b5ad9c" },
      { type: "stand", from: 220, to: 245, tiers: [[88, 2, 100, 10]], fill: 0.7, facade: "#c9c2b0", roof: { style: "flat", r: 94, h: 15, colour: "#e3e6ea" } },
      { type: "stand", from: 295, to: 400, tiers: [[88, 2, 100, 10]], fill: 0.74, facade: "#c9c2b0", roof: { style: "flat", r: 95, h: 16, colour: "#e3e6ea" } },
      { type: "city", kind: "terraces", from: 320, to: 420, r0: 112, r1: 190, n: 46, seed: 71 },
      { type: "city", kind: "terraces", from: 30, to: 150, r0: 118, r1: 200, n: 40, seed: 72 },
      { type: "trees", kind: "oak", from: 300, to: 430, r0: 106, r1: 125, n: 18, seed: 73 },
      { type: "city", from: 100, to: 160, r0: 420, r1: 560, n: 18, hMin: 25, hMax: 95, seed: 74 },
      { type: "hills", r: 620, h: 55, colour: "#6d7a52", seed: 75 },
      { type: "screen", a: 120, r: 107, y: 15, w: 24, h: 12 },
      { type: "screen", a: 0, r: 102, y: 12, w: 22, h: 11, score: true }
    ],
    lights: { type: "towers", angles: [38, 142, 218, 322], r: 128, h: 78 },
    spider: false
  },

  /* Emirates Old Trafford, Manchester. The old red-brick pavilion by the
     dugouts with its glass extensions; the tall hotel block at the scoreboard
     end; a long modern stand under white tented peaks; the dark-red events
     building behind the striker; the city skyline and the Pennines far off */
  "old-trafford": {
    seats: ["#1d2b5a", "#2453a8", "#c8102e"],
    land: "#4f7a3c", grass: "#ffffff", apron: "#3a7232", fence: "led", air: 0.88,
    parts: [
      { type: "pavilion", a: 270, r: 97, w: 48, floors: 3, wall: "#a8553f", roof: "#4a5058", trim: "#efe8da", clock: true },
      { type: "stand", from: 250, to: 290, tiers: [[88, 1, 95, 5]], fill: 0.6, seats: ["#1d2b5a"], wall: "#2f3640", facade: "#d9cdb5" },
      { type: "stand", from: 290, to: 340, tiers: [[88, 2, 100, 10], [101, 13, 109, 20]], band: "glass", fill: 0.72, facade: "#d6dbe2", roof: { style: "flat", r: 95, h: 24, colour: "#eef1f5" } },
      { type: "stand", from: 340, to: 380, tiers: [[88, 2, 98, 9]], fill: 0.7, facade: "#c9ced6" },
      { type: "city", from: 352, to: 368, r0: 108, r1: 112, n: 2, hMin: 34, hMax: 38, seed: 81 },
      { type: "stand", from: 30, to: 150, tiers: [[88, 2, 104, 13], [105, 17, 115, 27]], band: "led", fill: 0.8,
        seats: ["#1d2b5a", "#2453a8", "#e6e9ef"], facade: "#d6dbe2", roof: { style: "flat", r: 101, h: 34, colour: "#ffffff", tents: 9 } },
      { type: "stand", from: 150, to: 210, tiers: [[88, 2, 100, 10]], fill: 0.72, seats: ["#c8102e", "#1d2b5a"], facade: "#8a2a2e", back: "#7a2428", band: "glass",
        roof: { style: "flat", r: 95, h: 22, colour: "#e3e6ea" } },
      { type: "stand", from: 210, to: 250, tiers: [[88, 2, 101, 11]], fill: 0.7, facade: "#c9ced6", roof: { style: "arc", r: 96, h: 19, rise: 2, colour: "#eef1f5" } },
      { type: "city", kind: "terraces", from: 150, to: 250, r0: 130, r1: 200, n: 30, seed: 82 },
      { type: "trees", kind: "oak", from: 200, to: 330, r0: 118, r1: 140, n: 22, seed: 83 },
      { type: "city", from: 30, to: 95, r0: 360, r1: 520, n: 30, hMin: 30, hMax: 150, seed: 84 },
      { type: "hills", from: 40, to: 200, r: 650, h: 80, colour: "#6a7550", seed: 85 },
      { type: "screen", a: 180, r: 104, y: 26, w: 24, h: 12 },
      { type: "screen", a: 20, r: 103, y: 22, w: 22, h: 11, score: true }
    ],
    lights: { type: "masts", angles: [40, 140, 220, 320], r: 120, h: 66 },
    spider: false
  },

  /* Thorneyholme Road, Accrington. A Lancashire League club ground: the
     red-brick clubhouse with its clock by the gate, benches in front of it,
     a white picket fence and low grass banks, trees round the far side,
     rows of terraced streets climbing away, and the moors behind. No
     floodlights. */
  thorneyholme: {
    still: [60, 150],
    seats: ["#2a3f7a", "#c8102e", "#e6e9ef"],
    land: "#56803e", grass: "#ffffff", apron: "#3f7a35", fence: "picket", air: 1.0,
    parts: [
      { type: "pavilion", a: 270, r: 96, w: 30, floors: 2, wall: "#a04a34", roof: "#4b5158", trim: "#f1ece2", clock: true },
      { type: "stand", from: 250, to: 290, tiers: [[88, 1, 93, 3]], fill: 0.55, seats: ["#2a3f7a"], wall: "#3a2f2a", facade: "#c9b9a2" },
      { type: "stand", from: 300, to: 322, tiers: [[88, 1, 92, 2.5]], fill: 0.4, roof: { style: "flat", r: 89.5, h: 6.5, colour: "#5a6068" }, facade: "#8e4330" },
      { type: "bank", from: 322, to: 610, r1: 96, h1: 2, fill: 0.3 },
      { type: "trees", kind: "oak", from: 100, to: 230, r0: 98, r1: 118, n: 34, seed: 91 },
      { type: "trees", kind: "oak", from: 330, to: 420, r0: 100, r1: 112, n: 12, seed: 92 },
      { type: "city", kind: "terraces", from: 330, to: 470, r0: 112, r1: 230, n: 70, seed: 93 },
      { type: "city", kind: "terraces", from: 230, to: 320, r0: 120, r1: 220, n: 30, seed: 94 },
      { type: "city", kind: "houses", from: 100, to: 230, r0: 125, r1: 200, n: 24, seed: 95 },
      { type: "hills", r: 380, h: 34, colour: "#6f7a4a", seed: 96, depth: 220 },
      { type: "hills", r: 600, h: 58, colour: "#7a7458", seed: 97, depth: 260 },
      { type: "screen", a: 0, r: 97, y: 4, w: 10, h: 5, score: true }
    ],
    lights: { type: "none" },
    spider: false
  }
};
