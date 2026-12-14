# World Cricket Champs: review and fix plan

Written 10 December 2026, after commit `88bbe6d` (batting rebalance) on `cwc27-full-scale`.
Goal: a small indie cricket game released on Android.

How this was checked: reading the code, simulating thousands of balls through the game's
own batting and fielding code (`ball.js`, `shots.js`, `fielding.js`), running the match
simulator (`tests/sim-distribution.mjs`), and loading the game at phone size in a browser.
Not yet checked by hand: how bowling and fielding feel to play, and frame rate on a real phone.

---

## The short version

The cricket engine is good. The T20 simulator gives believable scores: a first innings of 155 ± 31,
with about 6.5 wickets falling. The rules, umpiring, DRS and commentary systems are deeper than most
mobile cricket games have.

What stands between this and a Play Store release, in order:

1. **Legal.** Real players, real photos, a commercial-looking music rip and non-commercial assets.
   This can get the app removed, so it must be settled first.
2. **The match loop.** Batting is boundary-or-nothing, lofting every ball is still the best way to
   score in a match, and the player can barely get a CPU batter out.
3. **Touch timing.** Timing is the core skill, and it isn't yet measured or tuned for a phone.
4. **The Android build.** There's no wrapper, the first install downloads about 25 MB (half of it
   one file that may be unused), there's a single quality level, and saves live only in the browser.
5. **Scope.** Three large modes. Ship one polished loop first.

---

## 1. Gameplay findings

### 1.1 Batting in a real match: too many dot balls, and lofting every ball still wins (critical)
Simulated batting against the real field (`fielding.js` `playOut` + `chooseRuns`), Domestic level,
phone-like timing:

| How you bat | Runs/over | Balls per wicket | Dot balls | Sixes/over |
|---|---|---|---|---|
| Aim yourself, loft 1 ball in 4 | 7.3 | 28 | 58% | 0.5 |
| Auto-aim (no direction held) | 2.6 | 14 | 68% | 0.0 |
| **Loft every ball** | **20.0** | 8 | 8% | 2.2 |

- Real T20 batting has about 35–40% dot balls. Here 58–70% of balls are dots, because ground shots
  that beat the infield rarely turn into singles. Batting feels like "boundary or nothing".
- Lofting every ball scores about 27 runs per wicket, against about 34 for careful batting, at three
  times the speed. A whole T20 innings of slogging makes about 260; careful batting makes about 150.
  Slogging wins.
- The nets numbers from the rebalance looked fine only because nets have no fielders.

**Fix direction:**
- Make ground shots into gaps earn singles and twos: gap-aware placement, quicker calls, and a
  "push for a single" stroke.
- Make good lofts in the deep more catchable, especially with fielders on the boundary.
- Give the CPU field captain set fields against slogging (more fielders out in the deep).
- Add the calibration sim as a test (see 5.3) so the balance can't drift unnoticed.

### 1.2 The CPU batter is almost impossible to get out (critical)
In the same sim, a CPU batter at International skill lasts 60–81 balls per wicket. That's more than
a whole 5-over innings of 30 balls. Unless your bowling is clearly better than random, bowling is
dull. CPU timing error is `AI_SIGMA` (34–60 ms) in `practice-match.js`, and good bowling only makes
it 1.25–1.55× worse.

**Fix direction:**
- Make CPU wickets come from the bowler's skill: a well-placed line and length plus a "perfect"
  release on the meter should raise the CPU's error a lot.
- Make CPU batters take more risk when the required rate climbs, and in the last overs.
- Target about 20 balls per wicket for a CPU batter facing an average human bowler at Domestic.

### 1.3 Touch timing isn't measured precisely (high)
- A tap is timed when the game handles it (`pressTimeNow`, `practice-match.js:590`), not when the
  finger landed (`event.timeStamp`). Slow phones add random error to every shot.
- There's no calibration for screen and audio delay in settings.
- The "perfect" window at International is ±20 ms, which is very tight for a thumb.

**Fix:**
- Time taps from `event.timeStamp`.
- Add a calibration screen: tap along to a bowled ball, and save the offset.
- Make the timing windows about 20% wider on touch.

### 1.4 Timing feedback is text only in matches (high)
Nets already show an early | perfect | late bar after every shot; matches only showed the text
("Slightly late"). Show the same bar in matches.

### 1.5 The Quick Match setup screen is ignored (high, a broken promise)
The setup page offers format (T20, One-day, Test), venue, pitch, weather and time of day.
`startQuickMatch` in `features.js` ignores all of it: it's always India v Australia, 5 overs, and
only the difficulty is used. Either wire the choices through or remove them. The format text also
says "about 3 hours", which a 5-over game never is.

### 1.6 Long ceremony before the first ball (medium)
The intro card, walk-out, toss and coin take well over 20 seconds before ball one. That's fine once,
but tiring every match on a phone. Add "Quick start (skip toss)" and remember the choice.

### 1.7 Commentary can hold up play with no fallback (medium)
`sayAndWait` waits for a clip's `ended` event with no timeout (`game/commentary.js` `start`). On
Android, a phone call or the system taking audio away can stop a clip without `ended` ever firing,
and the match would hang. Add a watchdog: clip length + 1 s, then carry on.

### 1.8 Small fixes (low)
- The nets intro card says "up hits it straight", but down is straight (`nets.js:572`).
- The difficulty names differ: nets say Club / Domestic / International, while Quick Match says
  Easy / Medium / Hard. Pick one set.

---

## 2. Android and performance findings

### 2.1 No Android build yet (critical for release)
It's a PWA on GitHub Pages. Wrap it with **Capacitor**: it works offline, gives haptics, keeps the
screen awake and holds the audio focus. A Trusted Web Activity is the alternative, but it needs
hosting to stay up forever.

### 2.2 First download and repo weight (high)
- The service worker pre-caches **105 files, 24.6 MB** on first visit. The biggest is
  `assets/players/cricketer/bowler.fbx` at **11.7 MB**, loaded through the 4,300-line FBX loader
  (`game/bowler.js`). The newer rig (`assets/players/rig/character.glb`, 2.6 MB) seems to have
  replaced it in matches. If nets is the only user, moving nets to the new rig halves the install.
- Two character pipelines exist side by side: the old `player.gltf` + `anims.glb`, and the new
  `rig/`. Keep one.
- The repo holds **92 MB of raw `.wav` commentary** in `commentary/`, including a `New folder`,
  and 20 MB of menu music. Move the source recordings out of git and ship compressed audio only.

### 2.3 One quality level for phones (high)
Phones get pixel ratio 1.5, soft shadows and MSAA, always (`practice-match.js:265`). There's no
"Low" tier and no adaptive frame rate. Add Low / Medium / High in settings: Low means pixel ratio 1,
no shadows and no MSAA. Pick the starting level from the device (`navigator.deviceMemory`, the
first few seconds of frame times).

### 2.4 Saves live only in `localStorage` (medium)
The career, story and CWC27 progress are browser storage. On Android that's cleared when someone
clears the app's data, and it isn't backed up. Under Capacitor, use Preferences or SQLite. Add a
`version` to every save (only `cwc-season.js` has one) so later updates can migrate old saves.

---

## 3. Legal and content findings (blockers for any store release)

| Item | Where | Problem |
|---|---|---|
| Real current players | `game/squads.js`, `game/story/teams.js`, commentary | Needs player-association licences |
| Recorded lines naming real players | `commentary/bumrah.wav`, Kohli lines | Same |
| Photos of real players | `assets/keyart/` (de Villiers, Smith, Warner) | From wallpaperaccess.com: copyrighted, no licence |
| Menu music | `music/2-01. Music - Aggrolites.mp3` etc. | No source or licence recorded; looks like an album rip |
| Non-commercial images | `assets/photos/harare.jpg`, `bulawayo.jpg` | CC BY-NC / BY-NC-SA |
| Non-commercial sound | `assets/sfx/bat_willow.mp3` | CC BY-NC 3.0 (credits already say replace it) |
| Unity Asset Store model | `assets/players/cricketer/` | Standard EULA: check it allows shipping the raw FBX in a web or Android app |
| "CWC27" / World Cup format | `cwc27.js`, `CWC27_SPEC.md` | ICC trademark; rename the tournament |

**Fix direction:** fictional teams and players, with an in-game roster editor so fans can rename
them (the standard approach in indie sports games). Re-record or cut commentary that names real
players. Replace the flagged images, music and sound. Story mode's original cast (Jake Marlow,
Accrington) already shows this direction works.

---

## 4. Scope

Three big modes are in progress: Quick or practice match, a 57-match CWC27 tournament, and story
mode. Each is a game's worth of work. For a first Android release:

- **v1:** Quick Match (5 or 10 overs, with the setup choices that actually work), nets, and a
  short tournament of about 8 teams with knockouts.
- **v1.1+:** story mode chapters, then the full-scale tournament.

---

## 5. Code health

### 5.1 The same module loads twice
`features.js` loads `game/nets.js?v=40`, while `practice-match.js` imports `./nets.js?v=32`.
Different query strings make the browser load **two copies** of `nets.js`. Changes to nets helpers
can silently not reach matches, and memory doubles. This comes from cache-busting by hand with
`?v=` on every import.

**Fix:** add a small build step (Vite). It gives hashed file names (no more `?v=` bumps and no
`sw.js` cache bumps), minifies the code for Android, and generates the service worker list.

### 5.2 Very large files
- `game/practice-match.js`: 3,700 lines in one closure.
- `index.html`: 2,400 lines, including about 930 lines of inline script.

Split the match into input, batting, bowling, fielding and presentation modules as each one gets
reworked. Don't do it in one big rewrite.

### 5.3 No balance tests
There are 63 tests, all on rules, umpiring, season and story. Nothing checks the gameplay numbers
that just went wrong twice. Turn the batting and fielding sims into tests with target ranges:
runs/over, balls per wicket, dot-ball %, and "loft every ball must score fewer runs per wicket than
aimed batting".

---

## 6. The plan

Estimates assume one person part-time. Each phase ends playable, and is committed and deployed.

### Phase 0: decide (this week)
- [ ] Choose the licensing route: fictional players and teams with an editor (recommended), or stay
      a non-commercial personal project.
- [ ] Choose the v1 scope (section 4).

### Phase 1: the match loop (2–3 weeks)
- [x] Balance tests first (5.3): `tests/balance-sim.mjs`, `tests/balance.test.mjs`.
- [x] Placement: a well-timed, aimed ground shot finds the gap; dot balls 58% -> 40% (1.1).
- [x] Lofting needs the right ball (full, or short to pull); slogging now loses to careful
      batting: T20 ~99 v ~166 at Domestic (1.1).
- [x] CPU timing depends on the ball bowled (`game/cpu-bat.js`): about 23 balls per wicket v
      average bowling, 11 v tight bowling, at Domestic (1.2).
- [x] Touch timing from the event's own time, Settings > Controls > Shot timing calibration,
      20% wider windows on touch (`game/press-time.js`) (1.3).
- [x] Timing bar after every shot in matches (1.4).
- [x] Commentary watchdog: a clip with no progress for 4 s is given up (1.7); nets aim text (1.8).
- [ ] Difficulty names (Club / Domestic / International v Easy / Medium / Hard): needs a decision.
- [ ] Playtest by hand on a phone: 3 full 5-over matches.

### Phase 2: Quick Match that keeps its promises (1 week)
- [x] Quick Match opens the setup and plays it: any two teams, 5 / 10 / 20 / 50 overs (Test
      removed), venue, pitch (new Green pitch helps seam), weather (Overcast and Humid swing the
      ball and grey the sky), Day or Day-night start time (1.5).
- [x] The setup is remembered: next time it opens on the summary, one tap from the match.
- [x] Quick start on the summary: the coin is tossed off camera, no walk-out or commentary (1.6).
      The setup screen's own coin toss is gone, so there is one toss, in the match.
- [ ] Team sheets on the versus screen edit lineups the match doesn't use (waits on Phase 0's
      licensing choice: fictional or real squads).

### Phase 3: Android build (2 weeks)
- [x] Build step: `npm run build` (`tools/build.mjs`, esbuild, not Vite: the menus are classic
      scripts sharing globals). No `?v=` in the source any more; the build stamps one id on all
      code, minifies it (1.3 MB -> 0.8 MB) and writes the service worker list. Pages deploys
      `dist/`. Dev server: `npm run dev` (`tools/serve.mjs`, no caching) (5.1).
- [x] Old character pipeline out of the build (FBX bowler, `players.js`, the movement lab);
      music re-encoded to 96 kbps; venue photos, commentary and music cached on first use.
      Offline install 23.5 MB -> 6.3 MB; whole build 56 MB (2.2).
- [ ] Source recordings (`commentary/` 92 MB of wav, `sounds-src/`) are still in git: they feed
      `tools/commentary.py`, so move them only once they are backed up elsewhere.
- [x] Settings > Display > Graphics: Auto / Low / Medium / High (`game/graphics.js`). Auto starts
      from memory, cores and screen, and steps down if a match runs under 28 fps (2.3).
- [x] Saves carry a version (`save-version.js`, migrations run before any script reads a save);
      Settings > Save data can back up to a file and restore; CWC27 progress now belongs to the
      save slot (2.4).
- [x] Capacitor 9 Android project (`android/`, `npm run android`): landscape, full screen,
      screen kept on; backups share through Android's share sheet (2.1).
- [ ] Test on a budget Android phone (around ₹10–15k): 30+ fps in a match on Low.

### Phase 4: content and legal clean-up (2–3 weeks, can overlap phase 3)
- [ ] Fictional teams and squads, plus a roster editor (3).
- [ ] Re-record or cut the commentary that names real players.
- [ ] Replace the key art, menu music, NC photos and the NC bat sound; confirm the Unity model
      licence or replace it.
- [ ] Rename the tournament away from CWC / World Cup.

### Phase 5: v1 release
- [ ] Short tournament mode (section 4).
- [ ] Store listing, privacy policy (needed even without accounts), and a closed test on Google
      Play. New personal developer accounts must run one before production; the last published
      rule was at least 12 testers for 14 days, so check the current rule when you get there.

### Later
- Story mode chapters, the full-scale tournament, bowling and fielding feel passes (not reviewed
  by hand yet), online leaderboards.
- **Stadium announcer** (asked 2026-12-14): a public-address voice heard over the ground's
  speakers, between the commentary, with a big stadium echo. Lines: the welcome to the ground,
  next batter to the crease, DRS review in progress and the decision, drinks, milestones (50s,
  100s), end of innings and the target, the result. Not decided yet: the voice (recorded by hand
  like Richard and Daniel, an AI voice such as Higgsfield with a sample and cost shown first, or a
  free Windows voice as a placeholder), and whether it says player names (names need a clip per
  player, so only with a generated voice). Play through the crowd bus in game/nets.js makeAudio
  with a convolver or delay echo, kept off the commentary's priority clips.
