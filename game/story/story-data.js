/* ==========================================================================
   Story Mode, Chapter 1: "Accrington to Old Trafford".

   Jake Marlow, 19, from Accrington. Real places (Accrington Cricket Club at
   Thorneyholme Road, Lancashire at Old Trafford, Yorkshire at Headingley);
   every person is fictional.

   The chapter is a list of beats. Each beat is one of:
     scene     3D dialogue (game/story/story-stage.js): cast placed at a spot of
               a ground, lines with a speaker and a camera shot, and choices
     phone     messages, feed posts and mail (game/story/story-ui.js)
     match     a hero-only match (game/practice-match.js, options.story)
     training  the Training page, with points to spend
     end       the chapter summary card

   A line: { who, text, shot, if }  text may be { calm, balanced, fiery,
   default } to vary with Jake's dominant trait, or a function of the state.
   A choice: { choice: { prompt, options: [{ tone, text, effects, reply }] } }
   effects: { p: { calm|balanced|fiery: n }, rel: { who: n }, followers: n,
              flags: { name: value } }
   next: a beat id, or (state) => beat id.
   ========================================================================== */
import { HERO_NAME, RIVAL_NAME } from "./teams.js?v=1";
import { BRANDS as B } from "./brands.js?v=1";

export const CHAPTER = { id: 1, title: "Accrington to Old Trafford", steps: ["Accrington", "The trial", "Second XI", "Twelfth man", "The Roses"] };

/* the cast: fixed faces (game/rig.js setLook), skin, and what they wear.
   outfit: a team code for its kit, or a plain clothes palette */
const CLOTHES = {
  jakeCasual: { shirt: "#2c3442", trousers: "#3b4a63", helmet: "#2c3442", trim: "#e7e3d6" },
  mum: { shirt: "#7a2e3b", trousers: "#2a2f38", helmet: "#2a2f38", trim: "#7a2e3b" },
  dad: { shirt: "#2f5d8a", trousers: "#232a36", helmet: "#232a36", trim: "#f2c230" },
  zekeCasual: { shirt: "#f2c230", trousers: "#1d1f24", helmet: "#1d1f24", trim: "#1d1f24" },
  priya: { shirt: "#34496e", trousers: "#1f2636", helmet: "#1f2636", trim: "#34496e" },
  glen: { shirt: "#1b2a55", trousers: "#1b2a55", helmet: "#1b2a55", trim: "#c8102e" },
  host: { shirt: "#2f6b66", trousers: "#2a2f38", helmet: "#2a2f38", trim: "#2f6b66" },
  ryanCasual: { shirt: "#e7e3d6", trousers: "#2a2f38", helmet: "#2a2f38", trim: "#1c3f94" }
};
export const CAST = {
  jake: { name: HERO_NAME, short: "Jake", skin: "#d9a882", outfit: "ACC", look: { hair: "swept", beard: null, hairColor: "#3b2616", face: { w: 1, h: 1, d: 1 } } },
  mum: { name: "Lorraine Marlow", short: "Mum", skin: "#d9a882", outfit: CLOTHES.mum, look: { hair: "bob", beard: null, hairColor: "#6b4527", face: { w: 0.93, h: 1, d: 0.96 } } },
  dad: { name: "Steve Marlow", short: "Dad", skin: "#e0b48f", outfit: CLOTHES.dad, look: { hair: "buzz", beard: "full", hairColor: "#5a5048", face: { w: 1.06, h: 1, d: 1.04 } } },
  ryan: { name: RIVAL_NAME, short: "Ryan", skin: "#e0b48f", outfit: CLOTHES.ryanCasual, look: { hair: "quiff", beard: null, hairColor: "#a5824f", face: { w: 0.97, h: 1.02, d: 1 } } },
  zeke: { name: "Zeke Mensah", short: "Zeke", skin: "#6f4a33", outfit: CLOTHES.zekeCasual, look: { hair: "hightop", beard: null, hairColor: "#0f0b08", face: { w: 1.02, h: 1, d: 1 } } },
  priya: { name: "Priya Sandhu", short: "Priya", skin: "#a8774f", outfit: CLOTHES.priya, look: { hair: "shoulder", beard: null, hairColor: "#140e0a", face: { w: 0.92, h: 1, d: 0.95 } } },
  glen: { name: "Glen Whitlock", short: "Glen", skin: "#e0b48f", outfit: CLOTHES.glen, look: { hair: "parted", beard: "moustache", hairColor: "#8a8580", face: { w: 1.04, h: 1.01, d: 1.02 } } },
  dwayne: { name: "Dwayne Charles", short: "Dwayne", skin: "#6f4a33", outfit: "ACC", look: { hair: "bald", beard: "goatee", hairColor: "#0f0b08", face: { w: 1.05, h: 1, d: 1.03 } } },
  callum: { name: "Callum Pryce", short: "Callum", skin: "#e0b48f", outfit: "LAN", look: { hair: "crop", beard: "full", hairColor: "#3b2616", face: { w: 1.03, h: 1, d: 1.02 } } },
  host: { name: "Nadia Brook", short: "Nadia", skin: "#c99a76", outfit: CLOTHES.host, look: { hair: "longfall", beard: null, hairColor: "#3a2415", face: { w: 0.92, h: 1.01, d: 0.95 } } }
};
export const CASUAL = CLOTHES;

/* relationships shown on the hub, in order, with their starting values */
export const RELATIONSHIPS = [
  { id: "mum", label: "Mum", start: 40 }, { id: "dad", label: "Dad", start: 60 },
  { id: "ryan", label: "Ryan", start: 30 }, { id: "zeke", label: "Zeke", start: 70 },
  { id: "glen", label: "Glen Whitlock", start: 0 }, { id: "priya", label: "Priya Sandhu", start: 0 }
];
export const START_FOLLOWERS = 640;

/* the grounds the story uses; `ground` is a world-grounds id once it is
   built, `standIn` the ground used until then */
export const VENUES = {
  thorneyholme: { name: "Thorneyholme Road, Accrington", ground: "thorneyholme", standIn: "" },
  oldTrafford: { name: "Old Trafford, Manchester", ground: "old-trafford", standIn: "lords" },
  headingley: { name: "Headingley, Leeds", ground: "headingley", standIn: "lords" }
};

/* where a visual-novel scene can be: a spot at a ground (the scene's hour
   lights it) or a room (game/story/rooms.js). label: the place card.
   A scene starts at its beat's `at`, else `${venue}-${spot}`; a line's `at`
   moves it on. */
export const LOCATIONS = {
  "thorneyholme-boundary": { venue: "thorneyholme", spot: "boundary", label: "Thorneyholme Road, Accrington" },
  "thorneyholme-nets": { venue: "thorneyholme", spot: "nets", label: "Thorneyholme Road. The nets" },
  "oldTrafford-nets": { venue: "oldTrafford", spot: "nets", label: "Old Trafford. The nets" },
  "oldTrafford-boundary": { venue: "oldTrafford", spot: "boundary", label: "Old Trafford, Manchester" },
  "oldTrafford-dugout": { venue: "oldTrafford", spot: "dugout", label: "Old Trafford. The home dugout" },
  "headingley-middle": { venue: "headingley", spot: "middle", label: "Headingley, Leeds" },
  "headingley-boundary": { venue: "headingley", spot: "boundary", label: "Headingley, Leeds" },
  "marlow-kitchen": { room: "kitchen", label: "The Marlows' kitchen, Accrington" },
  "kettlebys": { room: "bakery", hour: 5.6, label: `${B.bakery}, Blackburn Road. 5:40am` },
  "studio": { room: "studio", label: `${B.podcast}. The studio, Manchester` },
  "priya-office": { room: "office", label: `${B.agency}, Manchester` },
  "dressing-room": { room: "dressing", label: "Old Trafford. The home dressing room" }
};
export const locationOf = (beat) => beat.at || `${beat.venue}-${beat.spot}`;

/* the music for each mood (game/story/music.js) */
export const MOODS = ["home", "warm", "drive", "tension", "low", "triumph", "bignight"];

/* ---------- objectives: each one is checked on the finished match ---------- */
const O = {
  win: () => ({ id: "win", text: "Win the match", test: (l) => l.won }),
  runs: (n) => ({ id: `runs${n}`, text: `Score ${n}+ runs`, test: (l) => l.runs >= n }),
  notOut: () => ({ id: "notOut", text: "Finish not out", test: (l) => l.batted && !l.out }),
  sr: (n, minBalls = 6) => ({ id: `sr${n}`, text: `Strike rate ${n}+ (${minBalls}+ balls)`, test: (l) => l.balls >= minBalls && (l.runs * 100) / l.balls >= n }),
  wkts: (n) => ({ id: `wkts${n}`, text: `Take ${n}+ wicket${n === 1 ? "" : "s"}`, test: (l) => l.wkts >= n }),
  econ: (n) => ({ id: `econ${n}`, text: `Economy under ${n}`, test: (l) => l.bowlBalls >= 6 && l.economy < n }),
  outscoreRival: () => ({ id: "outscoreRyan", text: "Outscore Ryan Doherty", test: (l) => l.runs > l.rival.runs }),
  dismissRival: () => ({ id: "dismissRyan", text: "Take Ryan Doherty's wicket", test: (l) => l.rival.outBy === HERO_NAME })
};
/* role → objectives; required ones decide `passed`, the others are bonus */
function byRole(role, { bat, bowl, all = [] }) {
  const req = (o) => ({ ...o, required: true });
  const bonus = (o) => ({ ...o, required: false });
  const b = bat.map((o, i) => (i === 0 ? req(o) : bonus(o)));
  const w = bowl.map((o, i) => (i === 0 ? req(o) : bonus(o)));
  const extra = all.map((o) => req(o));
  if (role === "Bowler") return [...extra, ...w];
  if (role === "All-rounder") return [...extra, ...b.slice(0, 1).map(bonus), ...w.slice(0, 1).map(bonus), ...b.slice(1), ...w.slice(1)];
  return [...extra, ...b];
}

/* ---------- the beats ---------- */
const T = (calm, balanced, fiery) => ({ calm, balanced, fiery });
const won = (s, id) => !!(s.results[id] && s.results[id].line.won);
const passed = (s, id) => !!(s.results[id] && s.results[id].passed);

export const BEATS = [
  /* ---------------- 1 Accrington ---------------- */
  {
    id: "open", kind: "scene", mode: "cinematic", mood: "drive", step: 0, title: "Cup final evening", venue: "thorneyholme", hour: 18.3, spot: "boundary",
    cast: ["jake", "dad", "ryan", "dwayne"], jakeIn: "ACC",
    lines: [
      { who: "caption", text: `Accrington, Lancashire. Thorneyholme Road. The ${B.league} Cup final.` },
      { who: "dad", shot: "close", text: "Listen to that. Half of Accrington's here, Jake. The other half's watching on Zeke's phone." },
      { who: "ryan", shot: "two", text: "Look at you. Same pads you had at fifteen." },
      { who: "jake", shot: "ots", text: "Look at you. Yorkshire tracksuit at our ground. Brave." },
      { who: "ryan", shot: "ots", text: "Came home for this, didn't I? Somebody's got to watch you do it properly." },
      { who: "dwayne", shot: "two", text: "Marls. No speeches. They need you out there in a minute. What's the plan?" },
      { choice: { prompt: "Dwayne wants the plan", options: [
        { tone: "calm", text: "Watch the ball. One at a time. The score comes.", effects: { p: { calm: 2 }, rel: { dad: 2 } },
          reply: [{ who: "dwayne", shot: "close", text: "That's my boy. The game gives back what you put in it." }] },
        { tone: "balanced", text: "Get in, then take the short side. It's there.", effects: { p: { balanced: 2 } },
          reply: [{ who: "dwayne", shot: "close", text: "You see the field. Good. Now go and use it." }] },
        { tone: "fiery", text: "Their quick's been chirping all night. I'm taking him down.", effects: { p: { fiery: 2 }, rel: { ryan: 3 } },
          reply: [{ who: "ryan", shot: "two", text: "There he is." }, { who: "dwayne", shot: "close", text: "Fire's good. Just don't burn the house down with it." }] }
      ] } },
      { who: "dad", shot: "wide", text: "Go on, son. Go on!" }
    ],
    next: "final"
  },
  {
    id: "final", kind: "match", step: 0, title: "League cup final", subtitle: "Accrington v Haslingden",
    venue: "thorneyholme", startHour: 17.5, overs: 6, home: "ACC", away: "HAS", heroTeam: "home", level: "Club",
    /* the batters chase, a bowler defends: Accrington bat first for him */
    battingFirst: (s) => (s.hero.role === "Bowler" ? "home" : "away"),
    objectives: (s) => byRole(s.hero.role, { bat: [O.runs(15), O.runs(25)], bowl: [O.wkts(1), O.wkts(2)], all: [O.win()] }),
    followerScale: 1,
    next: "boundary"
  },
  {
    id: "boundary", kind: "scene", mode: "novel", mood: "warm", step: 0, title: "A stranger on the boundary", venue: "thorneyholme", hour: 18.9, spot: "boundary",
    cast: ["jake", "glen", "ryan", "dad"], jakeIn: "ACC",
    lines: [
      { who: "dad", shot: "wide", if: (s) => won(s, "final"), text: "CHAMPIONS! Somebody get that lad a pint! ...A lemonade. He's in training." },
      { who: "dad", shot: "wide", if: (s) => !won(s, "final"), text: "Head up, son. Head up. There's always next year." },
      { who: "glen", shot: "two", text: "Jake Marlow? Glen Whitlock. I run the academy at Lancashire." },
      { who: "glen", shot: "close", text: (s) => (passed(s, "final")
        ? "I came to watch Haslingden's opener. I'm leaving with your name in my notebook."
        : "Tonight didn't go your way. I'm not here for tonight. I'm here for how you handled it.") },
      { who: "ryan", shot: "ots", text: "Told you they'd come. Told you, didn't I?" },
      { who: "glen", shot: "close", text: "Trial's on Thursday. Old Trafford, nine sharp. Don't be early. Early's nervous." },
      { choice: { prompt: "What do you say to Glen Whitlock?", options: [
        { tone: "calm", text: "Thank you. I'll be there, ready to learn.", effects: { p: { calm: 2 }, rel: { glen: 6 } },
          reply: [{ who: "glen", shot: "close", text: "Ready to learn. I'll hold you to that." }] },
        { tone: "balanced", text: "I'll be there. And I won't waste the chance.", effects: { p: { balanced: 2 }, rel: { glen: 4 } },
          reply: [{ who: "glen", shot: "close", text: "Good. Most of them do." }] },
        { tone: "fiery", text: "You should've come sooner. I've been ready for two years.", effects: { p: { fiery: 2 }, rel: { glen: -2, ryan: 2 }, followers: 40 },
          reply: [{ who: "glen", shot: "close", text: "Have you now. Thursday, then. Show me." }] }
      ] } },
      { who: "ryan", shot: "two", text: "Lancashire, eh? Don't go soft on me, Marls. I want you at your best when we play you." }
    ],
    next: "phone1"
  },
  {
    id: "phone1", kind: "phone", step: 0, title: "The morning after",
    items: [
      { app: "feed", from: "zeke", text: (s) => `${s.results.final && s.results.final.line.won ? "CUP WINNERS 🏆" : "Gutted but proud."} My boy @jakemarlow on a summer night at Thorneyholme Road. ${s.results.final ? s.results.final.summary : ""} #Accrington`, likes: 412 },
      { app: "messages", from: "ryan", text: "Saw your name on the Lancashire academy group chat already. News travels. Proper proud of you mate." },
      { app: "messages", from: "mum", text: `Your dad has told the whole 6:40 ${B.buses}. Come home for tea before Thursday. There's something I want to give you. x` },
      { app: "mail", from: "Lancashire Cricket Academy", subject: "Academy trial: Thursday, 9:00, Old Trafford", text: "Dear Jake, Glen Whitlock has invited you to an academy trial game at Old Trafford on Thursday. Report to the nets at 9:00 with full kit. Lunch is provided." }
    ],
    followers: 260,
    next: "bakery"
  },

  /* ---------------- 2 The trial ---------------- */
  {
    id: "bakery", kind: "scene", mode: "novel", mood: "warm", step: 1, title: "The early shift", at: "kettlebys", hour: 5.6,
    cast: ["jake", "zeke"], jakeIn: "casual",
    lines: [
      { who: "zeke", text: "Two sausage barms and whatever's burnt. Staff discount, yeah?" },
      { who: "jake", text: "There's no staff discount for you, Zeke. You're not staff." },
      { who: "zeke", text: `I'm your media team. The cup final clip's on forty thousand views on ${B.social}. Forty. Thousand.` },
      { who: "jake", text: "It was one evening at Thorneyholme Road." },
      { who: "zeke", text: "Your dad's in the comments. Eleven times. He's commented eleven times." },
      { who: "jake", text: T("Tell him thanks. And tell him to stop.", "Thursday matters more than views.", "Forty thousand. Wait till they see Thursday.") },
      { who: "zeke", text: "Thursday. Old Trafford. Don't burn the barms thinking about it." }
    ],
    next: "cap"
  },
  {
    id: "cap", kind: "scene", mode: "novel", mood: "warm", step: 1, title: "Mum's cap", venue: "oldTrafford", hour: 18.6, at: "marlow-kitchen",
    cast: ["jake", "mum", "dad"], jakeIn: "casual",
    lines: [
      { who: "caption", text: "Accrington. Tea, the night before the trial." },
      { who: "dad", shot: "wide", text: "Right. Alarm's set for six. If anyone at Old Trafford asks, I'm your agent." },
      { who: "mum", shot: "two", text: "Jake. Before you go in." },
      { who: "mum", shot: "close", text: "England cap. Ninety-six. I wore it the day I got my first wicket at Lord's." },
      { who: "jake", shot: "ots", text: "Mum, you never take that out of the drawer." },
      { who: "mum", shot: "close", text: "My knee went at twenty-six. I put it in a drawer and I put cricket in there with it. I don't want that for you." },
      { who: "mum", shot: "close", text: "So it's not for luck. It's so you know somebody from our house has done it already. You're not dreaming. You're catching up." },
      { choice: { prompt: "Mum's cap", options: [
        { tone: "calm", text: "I'll look after it. And I'll look after me.", effects: { p: { calm: 2 }, rel: { mum: 8 } },
          reply: [{ who: "mum", shot: "close", text: "That's all I want. Go on. Go to bed before I cry into the gravy." }] },
        { tone: "balanced", text: "Then I'll earn one of my own and you can have this back.", effects: { p: { balanced: 2 }, rel: { mum: 6, dad: 2 } },
          reply: [{ who: "mum", shot: "close", text: "Deal. Make it soon. That drawer's been lonely." }] },
        { tone: "fiery", text: "Nobody's putting me in a drawer, Mum. Nobody.", effects: { p: { fiery: 2 }, rel: { mum: 3, dad: 4 } },
          reply: [{ who: "dad", shot: "two", text: "That's my lad!" }, { who: "mum", shot: "close", text: "...That's what I was afraid you'd say. Eat your tea, then." }] }
      ] } }
    ],
    next: "trial"
  },
  {
    id: "trial", kind: "match", step: 1, title: "Academy trial", subtitle: "Academy Reds v Academy Blues",
    venue: "oldTrafford", startHour: 11, overs: 6, home: "LAR", away: "LAB", heroTeam: "home", level: "Club",
    battingFirst: () => "home",
    objectives: (s) => byRole(s.hero.role, { bat: [O.runs(18), O.sr(130, 8)], bowl: [O.wkts(1), O.econ(8)] }),
    followerScale: 1,
    next: "agent"
  },
  {
    id: "agent", kind: "scene", mode: "novel", mood: "tension", step: 1, title: "The agent", venue: "oldTrafford", hour: 13.5, spot: "boundary",
    cast: ["jake", "glen", "priya"], jakeIn: "LAR",
    lines: [
      { who: "glen", shot: "two", text: (s) => (passed(s, "trial")
        ? "That'll do. Second XI on Tuesday against Durham. Don't read anything into it. I mean it. Don't."
        : "Not your day with the numbers. But you didn't hide. Second XI, Tuesday, Durham. One more look.") },
      { who: "glen", shot: "close", text: "And Marlow. Whoever comes over in the next five minutes, you don't sign anything today." },
      { who: "priya", shot: "two", text: `Jake! Priya Sandhu. ${B.agency}, Manchester. Your mate Zeke's ${B.social} videos are doing numbers, did you know that?` },
      { who: "priya", shot: "close", text: `${B.bats}, the bat makers in Bolton, want you in their next campaign. Small money now. Big money when you're in the first team. I can make that happen.` },
      { who: "glen", shot: "ots", text: "Five minutes. Told you." },
      { choice: { prompt: "Priya wants to represent you", options: [
        { tone: "calm", text: "Thanks, but I need to get a game first. Can we talk in a month?", effects: { p: { calm: 2 }, rel: { glen: 8, priya: -2 }, flags: { agent: "later" } },
          reply: [{ who: "priya", shot: "close", text: "Patient. I like patient. Patient's rare. I'll call you." }, { who: "glen", shot: "two", text: "Good lad." }] },
        { tone: "balanced", text: "Send me the details. I'll read it with my mum and dad.", effects: { p: { balanced: 2 }, rel: { priya: 4, mum: 3 }, flags: { agent: "reading" }, followers: 120 },
          reply: [{ who: "priya", shot: "close", text: "Family first. Smart. It'll be in your inbox tonight." }] },
        { tone: "fiery", text: "Bat deal? Where do I sign?", effects: { p: { fiery: 2 }, rel: { priya: 8, glen: -8 }, flags: { agent: "signed" }, followers: 900 },
          reply: [{ who: "priya", shot: "close", text: "Now we're talking. Photo shoot's Saturday." }, { who: "glen", shot: "two", text: "...Right." }] }
      ] } }
    ],
    next: "durham"
  },

  /* ---------------- 3 Second XI ---------------- */
  {
    id: "durham", kind: "match", step: 2, title: "Second XI debut", subtitle: "Lancashire Second XI v Durham Second XI",
    venue: "oldTrafford", startHour: 14, overs: 20, home: "LAN2", away: "DUR2", heroTeam: "home", level: "Domestic",
    battingFirst: () => "away",
    objectives: (s) => byRole(s.hero.role, { bat: [O.runs(25), O.notOut()], bowl: [O.wkts(2), O.econ(7.5)], all: [] }),
    followerScale: 3,
    next: "office"
  },
  {
    id: "office", kind: "scene", mode: "novel", mood: "tension", step: 2, title: "Priya's office", at: "priya-office", hour: 16.5,
    cast: ["jake", "priya"], jakeIn: "casual",
    lines: [
      { who: "priya", text: (s) => ({
        signed: `Contracts, coffee, and a ${B.bats} bat with your name on the handle. Welcome to the firm.`,
        reading: "You read it with your mum and dad. Good. What did your mum circle in red?"
      }[s.flags.agent] || "I know. You said a month. It's been three weeks. I'm early, not pushy.") },
      { who: "jake", text: T("I just want to play, Priya.", "Tell me what it costs me, not just what it pays.", "Tell me what it pays.") },
      { who: "priya", text: `${B.boots} rang this morning. They don't ring Second XI players. They ring people who are about to stop being Second XI players.` },
      { who: "priya", text: `You're on ${B.podcast} this afternoon. Nadia's nice. Nadia's also a journalist. Remember that.` }
    ],
    next: "podcast"
  },
  {
    id: "podcast", kind: "scene", mode: "novel", mood: "tension", step: 2, title: "On the podcast", venue: "oldTrafford", hour: 18.2, spot: "boundary", at: "studio",
    cast: ["jake", "host"], jakeIn: "LAN", props: ["mic"],
    lines: [
      { who: "host", shot: "two", text: `This is ${B.podcast}. With me, the lad from Accrington everyone's clipping. Jake Marlow.` },
      { who: "host", shot: "close", text: (s) => (passed(s, "durham") ? "A big day against Durham. Did it feel like you belonged?" : "A quiet day against Durham. Did the step up surprise you?") },
      { who: "jake", shot: "ots", text: "Honestly? It's quicker. Everything. You blink and the over's gone." },
      { who: "host", shot: "close", text: "Your mate Ryan Doherty's knocking on Yorkshire's first team. Who gets there first?" },
      { choice: { prompt: "Who gets there first?", options: [
        { tone: "calm", text: "Ryan's earned his chance. I'm worried about my own game, not his.", effects: { p: { calm: 2 }, rel: { ryan: 6, glen: 4 }, followers: 150 },
          reply: [{ who: "host", shot: "close", text: "Diplomatic. Glen Whitlock's media training?" }, { who: "jake", shot: "ots", text: "My mum's, actually." }] },
        { tone: "balanced", text: "Whoever's best. Ask me again after the Roses game.", effects: { p: { balanced: 2 }, rel: { ryan: 2 }, followers: 320 },
          reply: [{ who: "host", shot: "close", text: "Now that is a headline. Roses, under lights. Imagine it." }] },
        { tone: "fiery", text: "Me. And when we meet, he knows exactly what's coming.", effects: { p: { fiery: 3 }, rel: { ryan: -8, glen: -4 }, followers: 1400, flags: { callout: true } },
          reply: [{ who: "host", shot: "close", text: "Ohhh. Ryan, if you're listening... and you will be." }] }
      ] } },
      { who: "host", shot: "wide", text: "Jake Marlow. Accrington's finest. Thanks for coming on." }
    ],
    next: "twelfth"
  },

  /* ---------------- 4 Twelfth man ---------------- */
  {
    id: "twelfth", kind: "phone", step: 3, title: "The team sheet",
    items: [
      { app: "mail", from: "Lancashire Cricket", subject: "T20 squad v Nottinghamshire", text: "Starting XI: Kershaw, Pryce, Hurst (c), Sefton, Whiteley (wk), Iqbal, Wolstenholme, Atkin, Nwosu, Rao, Kirkham. 12th: J. Marlow. Meet 15:30." },
      { app: "feed", from: "ryan", text: (s) => (s.flags.callout ? "Heard the podcast 😂 Debut tonight at Headingley. See you at the Roses, big mouth." : "First team debut tonight at Headingley. Can't believe it. Accrington lad. 🌹"), likes: 6200 },
      { app: "messages", from: "zeke", text: "Ryan's debut highlights are everywhere bro. You alright?" },
      { app: "mail", from: B.agency, if: (s) => s.flags.agent === "signed", subject: `${B.bats} shoot, and ${B.boots} are calling`,
        text: `Jake, the ${B.bats} shoot is booked for Saturday. ${B.boots} have seen it and want to talk boots. Twelfth man is still Lancashire's first team. Chin up. Priya` },
      { app: "mail", from: B.agency, if: (s) => s.flags.agent === "reading", subject: "The details, as promised",
        text: `Jake, attached is what ${B.bats} are offering. No rush. Read it with your mum and dad, and ring me with questions. Priya` },
      { app: "messages", from: "dad", text: "Twelfth man at Old Trafford. Twelve months ago you were twelfth man at Rishton seconds. Chin up." }
    ],
    next: "drinks"
  },
  {
    id: "drinks", kind: "scene", mode: "novel", mood: "low", step: 3, title: "Carrying the drinks", venue: "oldTrafford", hour: 19.4, spot: "dugout", at: "dressing-room",
    cast: ["jake", "callum", "zeke"], jakeIn: "LAN",
    lines: [
      { who: "callum", shot: "two", text: "You've got a face like a wet weekend in Morecambe, kid." },
      { who: "callum", shot: "two", text: `Grab the ${B.drink} crate. The orange ones. Nobody drinks the blue.` },
      { who: "callum", shot: "close", text: "I know what you're thinking. Old man, my spot. Fair enough. I thought it about somebody once." },
      { who: "callum", shot: "close", text: "Here's the thing nobody tells you. This bit, carrying drinks, watching, it counts. Or it doesn't. Your choice." },
      { who: "zeke", shot: "ots", text: "(on the phone) Marls. People are saying stuff online. Want me to post something back?" },
      { choice: { prompt: "Tonight, you...", options: [
        { tone: "calm", text: "Stay late. Ask Callum to throw me some balls after.", effects: { p: { calm: 2 }, rel: { glen: 6 }, flags: { setback: "train" }, skillPoints: 2 },
          reply: [{ who: "callum", shot: "close", text: "Ha. Go on then. Bring the dog stick." }] },
        { tone: "balanced", text: "Ring Ryan. Congratulate him. Properly.", effects: { p: { balanced: 2 }, rel: { ryan: 10, zeke: 2 }, flags: { setback: "ryan" } },
          reply: [{ who: "zeke", shot: "ots", text: "Proper. I'll tell him to pick up." }] },
        { tone: "fiery", text: "Post it, Zeke. 'Watch this space.'", effects: { p: { fiery: 3 }, rel: { glen: -6, ryan: -4 }, followers: 2200, flags: { setback: "post" } },
          reply: [{ who: "zeke", shot: "ots", text: "Posted. Oh, it's going. It's going." }, { who: "callum", shot: "close", text: "Bold. Now you have to back it up." }] }
      ] } }
    ],
    next: "kitchen"
  },
  {
    id: "kitchen", kind: "scene", mode: "novel", mood: "low", step: 3, title: "Why she stopped", venue: "thorneyholme", hour: 19.1, spot: "nets",
    cast: ["jake", "mum"], jakeIn: "casual",
    lines: [
      { who: "caption", text: "Thorneyholme Road. The nets, last light." },
      { who: "mum", shot: "two", text: "Your dad said you'd be here. You always came here when you were sulking. Since you were nine." },
      { who: "jake", shot: "ots", text: "I'm not sulking. I'm... recalibrating." },
      { who: "mum", shot: "close", text: "When my knee went, they told me I'd be back in a year. I wasn't. And I let it make me small." },
      { who: "mum", shot: "close", text: "I stopped coming here. I stopped watching. I missed ten years of the thing I loved because it hurt to look at." },
      { who: "mum", shot: "close", text: (s) => ({ train: "Callum told your dad you stayed till nine. That's not small. That's the opposite.", ryan: "Ryan rang me after you rang him. He cried, you know. Don't tell him I told you.", post: "And I saw your post. 'Watch this space.' So. Now we watch." }[s.flags.setback] || "So don't you go getting small on me.") },
      { choice: { prompt: "Mum", options: [
        { tone: "calm", text: "Come to the next game. Please. I want you there.", effects: { p: { calm: 2 }, rel: { mum: 12 }, flags: { mumComes: true } },
          reply: [{ who: "mum", shot: "close", text: "...Alright. Front row. Don't look at me while you're batting." }] },
        { tone: "balanced", text: "You're not small, Mum. You're the reason I'm here.", effects: { p: { balanced: 2 }, rel: { mum: 10 }, flags: { mumComes: true } },
          reply: [{ who: "mum", shot: "close", text: "Stop it. Get your pads on. I'll throw. I've still got a bit left." }] },
        { tone: "fiery", text: "I'm not you, Mum. I'm not stopping.", effects: { p: { fiery: 2 }, rel: { mum: -2, dad: 2 } },
          reply: [{ who: "mum", shot: "close", text: "No. You're not. ...Good." }] }
      ] } }
    ],
    next: "training"
  },
  {
    id: "training", kind: "training", step: 3, title: "Back to work", points: 4,
    text: "Glen Whitlock's note: \"Two weeks to the Derbyshire game. Spend them well.\"",
    next: "derby"
  },
  {
    id: "derby", kind: "match", step: 3, title: "One more chance", subtitle: "Lancashire Second XI v Derbyshire Second XI",
    venue: "oldTrafford", startHour: 13, overs: 20, home: "LAN2", away: "DER2", heroTeam: "home", level: "Domestic",
    battingFirst: () => "home",
    objectives: (s) => byRole(s.hero.role, { bat: [O.runs(30), O.sr(120, 12)], bowl: [O.wkts(2), O.econ(7)], all: [] }),
    followerScale: 3,
    next: "recall"
  },
  {
    id: "recall", kind: "scene", mode: "novel", mood: "drive", step: 3, title: "The call", venue: "oldTrafford", hour: 17.5, spot: "dugout",
    cast: ["jake", "glen", "callum"], jakeIn: "LAN",
    lines: [
      { who: "glen", shot: "two", if: (s) => passed(s, "derby"), text: "You've forced it. Friday, Headingley. Roses. You're in the XI on merit, and everyone in that dressing room knows it." },
      { who: "callum", shot: "ots", if: (s) => passed(s, "derby"), text: "And I'm the one carrying the drinks. Funny old game. Go on, kid." },
      { who: "glen", shot: "two", if: (s) => !passed(s, "derby"), text: "Callum's done his hamstring. You're in on Friday. Headingley. Roses." },
      { who: "glen", shot: "close", if: (s) => !passed(s, "derby"), text: "I'll be honest with you, because nobody else will. You're in because of a hamstring. Make it so you stay in because of you." },
      { who: "glen", shot: "close", text: (s) => (s.flags.agent === "signed" ? "And tell your agent the photo shoot can wait till Saturday." : "Get some sleep. Proper sleep.") },
      { who: "glen", shot: "close", text: (s) => (s.flags.callout || s.flags.setback === "post" ? "Ryan Doherty's opening for them. You've said your piece in public. Friday you answer for it." : "Ryan Doherty's opening for them. Bit of history there, I gather. Leave it in Accrington.") }
    ],
    next: "roses-eve"
  },

  /* ---------------- 5 The Roses ---------------- */
  {
    id: "roses-eve", kind: "scene", mode: "cinematic", mood: "bignight", step: 4, title: "Roses night", venue: "headingley", hour: 18.2, spot: "middle",
    cast: ["jake", "ryan"], jakeIn: "LAN", ryanIn: "YOR",
    lines: [
      { who: "caption", text: `Headingley, Leeds. Yorkshire v Lancashire. Under lights, live on ${B.tv}.` },
      { who: "ryan", shot: "two", text: (s) => (s.rel.ryan >= 35 ? "Look at us. Two lads from the juniors at Thorneyholme, warming up at Headingley." : "Didn't think you'd make it. Heard it was a hamstring got you in.") },
      { who: "jake", shot: "ots", text: T("I'm just glad we're both here.", "Here now. That's what counts.", "I'm here. That's your problem now.") },
      { who: "ryan", shot: "close", text: "Whatever happens tonight. Your mum and dad are sat with mine. Don't make it awkward at Christmas." },
      { choice: { prompt: "Ryan, before the toss", options: [
        { tone: "calm", text: "Good luck, mate. Genuinely.", effects: { p: { calm: 2 }, rel: { ryan: 8 } },
          reply: [{ who: "ryan", shot: "close", text: "You too. ...But not too much." }] },
        { tone: "balanced", text: "Loser buys the chippy on the way home.", effects: { p: { balanced: 2 }, rel: { ryan: 6 } },
          reply: [{ who: "ryan", shot: "close", text: "Large chips. Curry sauce. Start saving." }] },
        { tone: "fiery", text: "No mates for three hours. See you in the middle.", effects: { p: { fiery: 2 }, rel: { ryan: -3 }, followers: 300 },
          reply: [{ who: "ryan", shot: "close", text: "Wouldn't have it any other way." }] }
      ] } }
    ],
    next: "roses"
  },
  {
    id: "roses", kind: "match", step: 4, title: "The Roses", subtitle: "Yorkshire v Lancashire",
    venue: "headingley", startHour: 18.5, overs: 20, home: "YOR", away: "LAN", heroTeam: "away", level: "International", broadcast: B.tv,
    battingFirst: () => "home",
    objectives: (s) => {
      const role = s.hero.role;
      const duel = role === "Bowler" ? O.dismissRival() : O.outscoreRival();
      return [...byRole(role, { bat: [O.runs(30), O.sr(140, 10)], bowl: [O.wkts(2), O.econ(8)], all: [O.win()] }), { ...duel, required: false }];
    },
    followerScale: 10,
    next: "ending"
  },
  {
    id: "ending", kind: "scene", mode: "cinematic", mood: (s) => (s.ending === "tough" ? "low" : "triumph"), step: 4, title: "After the Roses", venue: "headingley", hour: 22.2, spot: "boundary",
    cast: ["jake", "glen", "mum", "dad", "ryan"], jakeIn: "LAN",
    lines: [
      { who: "dad", shot: "wide", if: (s) => won(s, "roses"), text: "WE'VE WON AT HEADINGLEY! Somebody tell the 6:40!" },
      { who: "ryan", shot: "two", if: (s) => won(s, "roses"), text: "Chippy's on me, then. Well played, Marls. Really." },
      { who: "ryan", shot: "two", if: (s) => !won(s, "roses"), text: "Chippy's on you. ...You were good, you know. Really good." },
      { who: "mum", shot: "close", if: (s) => !!s.flags.mumComes, text: "I watched every ball. I didn't look away once." },
      { who: "glen", shot: "two", if: (s) => s.ending === "lions", text: "Marlow. Word. I've had a call from England. Lions squad, winter tour. They want a look at you." },
      { who: "jake", shot: "ots", if: (s) => s.ending === "lions", text: "...England?" },
      { who: "glen", shot: "close", if: (s) => s.ending === "lions", text: "Don't get excited. Get ready. It's different again." },
      { who: "mum", shot: "close", if: (s) => s.ending === "lions", text: "Told you. Catching up." },
      { who: "glen", shot: "two", if: (s) => s.ending === "knocking", text: "Not bad. Not yet enough. You keep knocking on that door like tonight, it opens. That's a promise." },
      { who: "glen", shot: "two", if: (s) => s.ending === "tough", text: "Tonight hurt. Good. Remember it. In March, at the nets, when it's six degrees, you remember tonight." },
      { who: "jake", shot: "close", text: T("Same time next year, then.", "Next year. Properly.", "They haven't seen anything yet.") }
    ],
    next: "end"
  },
  { id: "end", kind: "end", step: 4, title: "End of Chapter 1", next: null }
];

export const BEAT_BY_ID = new Map(BEATS.map((b) => [b.id, b]));
export const FIRST_BEAT = BEATS[0].id;

/* ---------- the feed after a match: Zeke, fans, the agent ---------- */
export const MATCH_POSTS = {
  great: [
    (l, b) => ({ from: "zeke", text: `NOBODY. IS. STOPPING. HIM. ${l.summary} in the ${b.title.toLowerCase()} 🔥` }),
    (l) => ({ from: "fan", text: `Who is this Marlow lad?? ${l.summary}. Lancashire have found one.` })
  ],
  good: [(l, b) => ({ from: "fan", text: `Decent shift from Jake Marlow in the ${b.title.toLowerCase()}: ${l.summary}. One to watch.` })],
  quiet: [(l) => ({ from: "fan", text: `Quiet one for Jake Marlow today (${l.summary}). He'll be back.` })],
  sponsor: (l) => ({ from: "jake", text: `Big thanks to ${B.bats} for the support. ${l.summary} 🏏 #ad` })
};
