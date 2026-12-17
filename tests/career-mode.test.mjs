/* Career Mode data and clock: fixed starting age, no end year, age-group
   rules, the clock stopping for decisions, the shared calendars, role
   training, workload and injuries, the phone. */
import test from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const models = await import("../game/career/models.js");
const { createStore } = await import("../game/career/store.js");
const { REGIONS, pathwayFor } = await import("../game/career/states.js");
const { INDIA_MAP } = await import("../game/career/india-map-data.js");
const { routineFor, seasonMarkersFor } = await import("../game/career/repository.js");
const schedule = await import("../game/career/schedule.js");
const life = await import("../game/career/life.js");
const { insigniaSvg } = await import("../game/career/insignia.js");
const { buildFeed } = await import("../game/career/feed.js");

function newCareer(extra = {}) {
  mem.clear();
  const store = createStore();
  store.start(models.createPlayerProfile({ name: "Test Player", homeRegion: "KA", pathway: pathwayFor("KA"), role: "Batter", battingHand: "Right-handed", keeps: true, ...extra }));
  return store;
}

test("every career starts on 1 June 2026, aged 15, born 1 June 2011", () => {
  const store = newCareer({ dob: "1999-01-01" });
  assert.equal(store.save.startDate, "2026-06-01");
  assert.equal(store.save.currentDate, "2026-06-01");
  assert.equal(store.season.label, "2026–27");
  assert.equal(store.save.profile.dob, "2011-06-01", "the dob can't be chosen");
  assert.equal(store.age, 15);
  assert.match(store.save.careerStatus, /unattached youth player/i);
  assert.equal(store.save.team, null, "never placed in a state U16 team at the start");
});

test("he turns 16 on 1 June 2027 and age groups are worked out each season", () => {
  assert.equal(models.ageOn("2011-06-01", "2027-05-31"), 15);
  assert.equal(models.ageOn("2011-06-01", "2027-06-01"), 16);
  assert.ok(models.eligibleGroups("2011-06-01", "2026-06-01").includes("U16"), "inside the 2026-27 U16 window (born 1 Sep 2010 or later)");
  assert.ok(!models.eligibleGroups("2011-06-01", "2027-10-01").includes("U16"), "outside the 2027-28 U16 window");
  assert.ok(models.eligibleGroups("2011-06-01", "2027-10-01").includes("U19"));
});

test("an old save keeps its player and restarts at 15", () => {
  mem.clear();
  mem.set("world-cricket-champs-career-mode", JSON.stringify({ version: 1, currentDate: "2026-09-01", profile: models.createPlayerProfile({ name: "Old Save", dob: "2004-02-02", homeRegion: "TN", pathway: pathwayFor("TN"), role: "Bowler", battingHand: "Left-handed", bowlingType: "Leg-spin" }) }));
  const store = createStore();
  assert.equal(store.save.profile.name, "Old Save");
  assert.equal(store.save.profile.dob, "2011-06-01");
  assert.equal(store.save.currentDate, "2026-06-01");
  assert.equal(store.save.version, models.SAVE_VERSION);
  assert.equal(JSON.parse(mem.get("world-cricket-champs-career-mode-v1")).currentDate, "2026-09-01", "the old save is kept");
});

test("36 states and union territories, each with a map shape", () => {
  assert.equal(REGIONS.length, 36);
  assert.equal(REGIONS.filter((r) => r.kind === "Union Territory").length, 8);
  REGIONS.forEach((r) => assert.ok(INDIA_MAP.shapes[r.id], `${r.name} has a shape`));
});

test("age groups follow the BCCI cut-offs", () => {
  assert.deepEqual(models.eligibleGroups("2011-01-10", "2026-06-01"), ["U16", "U19", "U23"]);
  assert.deepEqual(models.eligibleGroups("2006-01-10", "2026-06-01"), ["U23"]);
  assert.deepEqual(models.eligibleGroups("1998-01-10", "2026-06-01"), []);
  assert.equal(models.ageOn("2008-03-14", "2026-06-01"), 18);
  assert.equal(models.ageOn("2008-03-14", "2040-03-14"), 32);
});

test("the ambition moves on after 2031 instead of ending", () => {
  assert.equal(models.ambitionFor("2026-06-01").label, "Road to 2031");
  assert.equal(models.ambitionFor("2026-06-01").years, 5);
  const later = models.ambitionFor("2033-01-01");
  assert.equal(later.label, "Road to 2035");
  assert.equal(later.confirmed, false);
  assert.ok(models.ambitionFor("2060-07-01").year >= 2060);
});

test("the calendar has no terminal year", () => {
  assert.ok(seasonMarkersFor("2045-06-01"));
  assert.ok(routineFor("2052-03-14") || routineFor("2052-03-16"));
  assert.equal(models.seasonOf("2049-01-05").label, "2048–49");
});

test("the clock stops on a blocking deadline until the player answers", () => {
  const store = newCareer();
  let guard = 0;
  while (!store.blockers().length && guard++ < 30) store.advance("next");
  const blocker = store.blockers()[0];
  assert.equal(blocker.id, "msg-registration");
  assert.equal(store.save.currentDate, "2026-06-06");
  assert.equal(store.advance("day").moved, 0);
  store.signDocument(blocker.document);
  assert.equal(store.advance("day").moved, 1);
});

test("continue never skips past a new message", () => {
  const store = newCareer();
  store.signDocument("doc-registration-2026");
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const res = store.advance("next");
    if (res.fresh) res.fresh.forEach((m) => seen.push([m.id, m.arrives, store.save.currentDate]));
  }
  seen.forEach(([, arrives, on]) => assert.equal(arrives, on));
});

test("accepting a trial records a confirmed signal and a document", () => {
  const store = newCareer();
  store.save.messages.find((m) => m.id === "msg-trial").delivered = true;
  store.decide("msg-trial", "accept");
  assert.equal(store.save.scouting.level, 5);
  assert.ok(store.save.documents.some((d) => d.type === "trial-confirmation"));
  assert.equal(store.save.opportunities[0].status, "accepted");
});

test("the registration letter carries its letterhead details and is kept after signing", () => {
  const store = newCareer();
  const doc = store.save.documents.find((d) => d.id === "doc-registration-2026");
  assert.ok(doc.ref && doc.subject && doc.signatory && doc.signatory.name);
  assert.ok(doc.recipient.includes("Test Player"));
  assert.equal(doc.opened, false);
  store.openDocument(doc.id);
  store.signDocument(doc.id);
  const kept = store.save.documents.find((d) => d.id === doc.id);
  assert.equal(kept.opened, true);
  assert.ok(kept.signature, "signed letter keeps its signature for the archive");
});

test("eight calendars share one event store: one id per match", () => {
  const store = newCareer();
  assert.deepEqual(schedule.CALENDARS.map((c) => c.id), ["career", "active", "state", "bcci", "india", "franchise", "icc", "world"]);
  const world = schedule.eventsFor(store.save, "world", "2027-10-01", "2027-11-30", store.eventsOn);
  const icc = schedule.eventsFor(store.save, "icc", "2027-10-01", "2027-11-30", store.eventsOn);
  assert.equal(new Set(world.map((e) => e.id)).size, world.length, "no duplicates");
  const one = icc.find((e) => e.type === "fixture");
  assert.ok(world.some((e) => e.id === one.id), "the same record shows in both");
  const ids = schedule.worldSchedule().map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("browsing a calendar never signs the player up", () => {
  const store = newCareer();
  const before = JSON.stringify(store.save);
  schedule.eventsFor(store.save, "world", "2026-06-01", "2027-12-31", store.eventsOn);
  const e = schedule.worldSchedule().find((x) => x.type === "fixture");
  assert.equal(schedule.involvement(store.save, e, store.ageGroups()).mine, false);
  assert.equal(JSON.stringify(store.save), before);
});

test("nothing unannounced is shown as confirmed", () => {
  for (const e of schedule.worldSchedule()) {
    if (!e.date) assert.equal(e.status, "tbc", `${e.id} has no date so it must be TBC`);
    assert.ok(e.source, `${e.id} has a source`);
  }
  assert.ok(schedule.worldSchedule().some((e) => e.id.startsWith("cwc27-")), "reuses the game's CWC27 schedule");
});

test("the team calendar opens first when he has a team", () => {
  const store = newCareer();
  assert.equal(schedule.defaultCalendar(store.save), "career");
  store.setTeam({ name: "Karnataka U16", competition: "Vijay Merchant" });
  assert.equal(schedule.defaultCalendar(store.save), "active");
});

test("training follows the role: no bowling for a batter, no batting nets for a bowler", () => {
  const bat = life.trainingFor({ role: "Batter", keeps: false });
  assert.ok(bat.some((t) => t.id === "bat-nets"));
  assert.ok(!bat.some((t) => t.id.startsWith("bowl-") || t.id.startsWith("spin-") || t.id.startsWith("keep-")));
  const keeper = life.trainingFor({ role: "Batter", keeps: true });
  assert.ok(keeper.some((t) => t.id.startsWith("keep-")));
  const leggie = life.trainingFor({ role: "Bowler", bowlingType: "Leg-spin" });
  assert.ok(leggie.some((t) => t.id === "spin-googly"));
  assert.ok(!leggie.some((t) => t.id.startsWith("bat-") || t.id === "bowl-yorkers"));
  const quick = life.trainingFor({ role: "Bowler", bowlingType: "Right-arm fast" });
  assert.ok(quick.some((t) => t.id === "bowl-yorkers") && !quick.some((t) => t.id.startsWith("spin-")));
  for (const list of [bat, leggie, quick]) assert.ok(list.some((t) => t.id === "u-fielding") && list.some((t) => t.id === "u-recovery"));
});

test("a day only holds so many hours, and school comes first on weekdays", () => {
  const store = newCareer();
  store.advance("day"); store.advance("day"); // Wednesday 3 June, still holidays
  const b = life.dayBudget(store.save, store.eventsOn(store.save.currentDate));
  assert.equal(b.total, 15);
  assert.ok(life.inTerm("2026-07-01") && !life.inTerm("2026-06-03"));
  let added = 0;
  for (const id of ["bat-nets", "bat-scenario", "u-strength", "bat-power", "bat-spin", "bat-pace", "u-cardio", "bat-footwork", "u-fielding"]) if (store.plan(id).ok) added++;
  assert.ok(life.dayBudget(store.save, store.eventsOn(store.save.currentDate)).used <= 15);
  assert.ok(added < 9, "the day fills up");
});

test("overtraining raises injury risk but never makes it certain", () => {
  const store = newCareer();
  const s = store.save;
  const roll = (iso, spike) => {
    s.workload = spike ? [...Array(7)].map((_, i) => ({ date: models.addDays(iso, -i), load: 900 })) : [];
    s.condition.fatigue = spike ? 95 : 10;
    return life.rollInjury(s, iso, { session: "bat-power" });
  };
  let hurt = 0, calm = 0;
  for (let d = 0; d < 600; d++) {
    const iso = models.addDays("2026-06-01", d);
    if (roll(iso, true)) hurt++;
    if (roll(iso, false)) calm++;
  }
  assert.ok(hurt > 0 && hurt < 600, `some, not all: ${hurt}`);
  assert.ok(calm < hurt, "a rested player gets hurt less often");
});

test("an injury adds rehab to My Career, blocks hard sessions and is kept in history", () => {
  const store = newCareer();
  const s = store.save;
  store.injure({ id: "inj-test", name: "Side strain", part: "side", severity: "moderate", context: "Test.", date: s.currentDate, range: [14, 20], cause: "incident" });
  assert.ok(s.events.some((e) => e.type === "medical" && e.calendars.includes("career")));
  assert.ok(life.blockedBy(s, life.activityById(s.profile, "bat-power"), store.eventsOn(s.currentDate)));
  assert.equal(s.injuries.length, 1);
  assert.equal(life.injuryStage(s.injury, models.addDays(s.injury.date, s.injury.estimate)), "cleared");
});

test("the insignia is drawn as SVG in every lockup", () => {
  const store = newCareer({ shirtPreference: 18 });
  for (const v of ["full", "compact", "stamp", "social"]) {
    const svg = insigniaSvg(store.save.profile, v);
    assert.match(svg, /^<svg/);
    assert.ok(!/<image|<img/.test(svg));
  }
  assert.match(insigniaSvg(store.save.profile, "full"), />TP</);
});

test("the phone has exactly three apps, and the feed posts no results", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../career-mode.js", import.meta.url), "utf8");
  const apps = src.match(/const APPS = (\[.*?\]);/)[1];
  assert.deepEqual(JSON.parse(apps.replace(/'/g, '"')).map(([id]) => id), ["messages", "social", "music"]);
  const store = newCareer();
  for (let i = 0; i < 20; i++) { const r = store.advance("day"); if (r.blocked) store.decide(r.blocked.id, r.blocked.actions[0]); }
  const feed = buildFeed(store.save, { delivered: store.delivered() });
  assert.ok(!feed.some((p) => /\bwon by\b|\bbeat\b/i.test(p.text)));
});
