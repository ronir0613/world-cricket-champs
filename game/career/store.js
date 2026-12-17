/* ==========================================================================
   Career Mode store: the save, the clock and the event engine.

   Time moves a day at a time. Each day the player's plan is lived (life.js),
   then the night passes. Messages arrive on their date; a message with a
   blocking deadline holds the clock until the player answers. "Continue"
   moves on to the next day with something in it and never skips past a new
   message, a decision, an invitation or an injury.
   ========================================================================== */
import { createCareerSave, addDays, ageOn, seasonOf, toDate, CAREER_START, SAVE_VERSION, createEvent, createMessage, createPlayerProfile, eligibleGroups } from "./models.js";
import { seedCareer, routineFor, seasonMarkersFor, makeTrialDocument, inviteFor, CONTACTS } from "./repository.js";
import { createCondition, createAttributes, liveDay, startInjury, injuryStage, monthlyDrift, activityById, blockedBy, STAGE_LABEL } from "./life.js";
import { postReach, CLOCK } from "./feed.js";

const KEY = "world-cricket-champs-career-mode";
const MAX_SKIP = 90;

export function createStore() {
  let save = load();
  const listeners = new Set();

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!s) return null;
      if (s.version === SAVE_VERSION) return s;
      if (s.version === 1 && s.profile) return migrate(s);
      return null;
    } catch (_) { return null; }
  }
  /* version 1 let players pick any age. Version 2 always starts at 15, so an
     old career keeps its player (name, state, role) and starts again on
     1 June 2026. */
  function migrate(old) {
    const p = old.profile;
    const profile = createPlayerProfile({ ...p, name: p.name });
    profile.association = p.association || null;
    const fresh = build(profile);
    fresh.migratedFrom = { version: 1, date: old.currentDate };
    try {
      /* the old save is kept untouched beside the new one, never thrown away */
      if (!localStorage.getItem(`${KEY}-v1`)) localStorage.setItem(`${KEY}-v1`, JSON.stringify(old));
      localStorage.setItem(KEY, JSON.stringify(fresh));
    } catch (_) { /* ignore */ }
    return fresh;
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (_) { /* storage may be unavailable */ }
    listeners.forEach((fn) => fn(save));
  }

  /* ---------- queries ---------- */
  /* the player's own events on a day: stored, routine and season markers */
  function eventsOn(iso) {
    if (!save) return [];
    const list = save.events.filter((e) => e.date === iso || (e.endDate && e.date <= iso && iso <= e.endDate));
    const marker = seasonMarkersFor(iso);
    if (marker && !list.some((e) => e.id === marker.id)) list.push(marker);
    if (!list.some((e) => ["match", "trial", "medical"].includes(e.type))) { const r = routineFor(iso); if (r) list.push(r); }
    return list;
  }
  function trainedOn(iso) { return save ? save.training.filter((t) => t.date === iso) : []; }
  const delivered = () => (save ? save.messages.filter((m) => m.delivered).sort((a, b) => (a.arrives < b.arrives ? 1 : a.arrives > b.arrives ? -1 : 0)) : []);
  const unread = () => delivered().filter((m) => !m.read).length;
  const unreadChats = () => (save ? save.chats.reduce((a, c) => a + (c.unread || 0), 0) : 0);
  const blockers = () => (save ? save.messages.filter((m) => m.delivered && m.blocking && !m.decision && m.deadline && m.deadline <= save.currentDate) : []);
  const pending = () => (save ? save.messages.filter((m) => m.delivered && !m.decision && m.actions.some((a) => a !== "acknowledge")) : []);
  const invitesOn = (iso) => eventsOn(iso).filter((e) => e.type === "social" && e.participation === "invited");
  const ageGroups = () => (save ? eligibleGroups(save.profile.dob, save.currentDate) : []);

  function deliver() {
    const fresh = [];
    save.messages.forEach((m) => { if (!m.delivered && m.arrives <= save.currentDate) { m.delivered = true; fresh.push(m); } });
    return fresh;
  }
  function chatLine(id, text, extra = {}) {
    const c = save.chats.find((x) => x.id === id);
    if (!c) return;
    c.lines.push({ from: "them", text, date: save.currentDate, time: extra.time || CLOCK, ...extra });
    c.unread = (c.unread || 0) + 1;
    if (extra.replies) c.replies = extra.replies;
  }

  /* ---------- time ---------- */
  function liveToday() {
    const iso = save.currentDate;
    const today = eventsOn(iso);
    const happened = liveDay(save, iso, today);
    for (const id of happened.trained) { const a = activityById(save.profile, id); save.training.unshift({ id: `tr-${iso}-${id}`, date: iso, type: id, label: a ? a.label : id }); }
    for (const e of today) if (e.participation === "accepted" && e.date === iso && ["social", "match", "trial", "media", "training"].includes(e.type)) e.participation = "done";
    if (happened.injury) injure(happened.injury);
    return happened;
  }
  function injure(inj) {
    const i = startInjury(save, inj);
    const day = (n) => addDays(i.date, n);
    const med = (id, date, title, description, hours = 2) => save.events.push(createEvent({ id, date, type: "medical", title, description, status: "personal", calendars: ["career"], compulsory: true, hours }));
    med(`${i.id}-assess`, day(1), "Medical assessment", `${i.name}: the physio checks it and gives a recovery plan.`);
    for (let d = 3; d < i.estimate; d += 3) med(`${i.id}-physio-${d}`, day(d), "Physio session", "Treatment and rehab exercises.", 1);
    med(`${i.id}-clear`, i.clearOn, "Clearance review", "If it's healed, you're cleared to play.", 1);
    /* commitments in the recovery window are missed */
    for (const e of save.events) if (e.date > i.date && e.date < i.clearOn && ["match", "trial"].includes(e.type) && ["accepted", "invited", "none"].includes(e.participation)) e.participation = "injured";
    const msg = createMessage({ id: `msg-${i.id}`, arrives: i.date, sender: "Club physio", category: "club", important: true, subject: `Injury: ${i.name}`,
      body: `${i.context} It looks ${i.severity === "minor" ? "minor" : i.severity === "moderate" ? "like a few weeks" : "serious"}: likely ${i.range[0]}–${i.range[1]} days. We'll assess it properly tomorrow. Until then, rest it; your training plan is limited until you're cleared.`, actions: ["acknowledge"] });
    msg.delivered = true;
    save.messages.push(msg);
    chatLine("mum", "Coach called. How's it feeling? Come home and rest, I'll make your favourite.", { time: "20:55", replies: [{ id: `mum-inj-${i.id}`, label: "I'll be fine", text: "It's sore but I'll be fine. Home soon.", effects: { morale: 3, relationships: 2 } }] });
    chatLine("coach", `Rest the ${i.part} and do exactly what the physio says. Plenty of cricket ahead of you.`, { time: "21:02" });
    return i;
  }
  function tickInjury() {
    const i = save.injury;
    if (!i || i.stage === "cleared") return null;
    const stage = injuryStage(i, save.currentDate);
    if (stage === i.stage) return null;
    i.stage = stage;
    if (stage === "cleared") {
      save.history.milestones.push({ date: save.currentDate, text: `Cleared to play after ${i.name.toLowerCase()}`, kind: "fitness" });
      chatLine("coach", "Physio's cleared you. Ease back in this week, no heroics.");
    }
    return stage;
  }
  function inviteAhead() {
    const ahead = addDays(save.currentDate, 3);
    const inv = inviteFor(ahead, save.seed);
    if (!inv || save.events.some((e) => e.id === inv.id)) return null;
    save.events.push(inv);
    const who = inv.action.who;
    chatLine(who, `${inv.title}, ${new Date(`${ahead}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" })}. Can you come?`, { link: { kind: "day", date: ahead, label: "See the day in your calendar" } });
    return inv;
  }

  function advance(mode = "day") {
    if (!save) return { moved: 0 };
    if (blockers().length) return { moved: 0, blocked: blockers()[0] };
    let moved = 0, fresh = [], injury = null, invites = [], stage = null;
    do {
      const lived = liveToday();
      if (lived.injury) injury = save.injury;
      save.currentDate = addDays(save.currentDate, 1);
      moved += 1;
      if (save.currentDate.slice(8) === "01") monthlyDrift(save, save.currentDate);
      stage = tickInjury() || stage;
      const inv = inviteAhead();
      if (inv) invites.push(inv);
      fresh = deliver();
      const today = eventsOn(save.currentDate);
      const hasEvent = today.some((e) => e.source !== "Club routine" && e.type !== "rest");
      if (mode === "day" || fresh.length || blockers().length || hasEvent || injury || inv) break;
    } while (moved < MAX_SKIP);
    save.age = ageOn(save.profile.dob, save.currentDate);
    persist();
    return { moved, fresh, blocked: blockers()[0] || null, injury, invites, stage };
  }

  /* ---------- actions ---------- */
  function build(profile) {
    const s = createCareerSave(profile);
    s.pathwayLabel = profile.association ? `${profile.association} association` : "Home association";
    s.seed = [...`${profile.name}|${profile.homeRegion}`].reduce((a, ch) => (a * 33 + ch.charCodeAt(0)) >>> 0, 5381) % 100000;
    Object.assign(s, seedCareer(s));
    s.condition = createCondition();
    s.attributes = createAttributes(profile, s.seed);
    s.social.handle = `@${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 15) || "player"}`;
    s.social.followers = 38;
    s.history.milestones.push({ date: CAREER_START, text: "Career began, aged 15", kind: "start" });
    s.messages.forEach((m) => { if (m.arrives <= s.currentDate) m.delivered = true; });
    s.age = ageOn(profile.dob, s.currentDate);
    return s;
  }
  function start(profile) {
    save = build(profile);
    persist();
    return save;
  }
  function reset() { save = null; try { localStorage.removeItem(KEY); } catch (_) { /* ignore */ } listeners.forEach((fn) => fn(save)); }
  function setSection(section) { if (save) { save.section = section; persist(); } }
  function markRead(id) { const m = save.messages.find((x) => x.id === id); if (m && !m.read) { m.read = true; persist(); } }

  /* decision: accept | decline | confirm | acknowledge | sign */
  function decide(id, decision) {
    const m = save.messages.find((x) => x.id === id);
    if (!m || m.decision) return null;
    m.decision = decision; m.decidedOn = save.currentDate; m.read = true;
    save.history.decisions.push({ date: save.currentDate, message: m.subject, decision });
    const yes = decision === "accept" || decision === "confirm" || decision === "sign";
    const ev = save.events.find((e) => e.action && e.action.id === id);
    if (ev && decision !== "acknowledge") ev.participation = yes ? "accepted" : "declined";
    if (m.opportunity) {
      const o = save.opportunities.find((x) => x.id === m.opportunity);
      if (o) { o.status = yes ? "accepted" : "declined"; o.outcome = null; }
    }
    if (id === "msg-trial" && yes) {
      save.scouting.level = Math.max(save.scouting.level, 5);
      save.scouting.confirmed.push({ date: save.currentDate, text: "Trial invitation accepted" });
      if (!save.documents.some((d) => d.id === "doc-trial-2026")) save.documents.push(makeTrialDocument(save, save.currentDate));
      chatLine("coach", "Good. Trial's a chance to show them, nothing more. Sleep well the night before.", { link: { kind: "msg", id: "msg-trial", label: "Open in Inbox" } });
    }
    persist();
    return m;
  }
  function signDocument(docId) {
    const doc = save.documents.find((d) => d.id === docId);
    if (!doc || doc.signature.status === "signed") return doc;
    doc.signature = { status: "signed", signedOn: save.currentDate };
    const m = save.messages.find((x) => x.document === docId);
    if (m && !m.decision) { m.decision = "sign"; m.decidedOn = save.currentDate; m.read = true; }
    const ev = save.events.find((e) => e.action && m && e.action.id === m.id);
    if (ev) ev.participation = "done";
    if (doc.type === "registration") { save.careerStatus = "Local prospect · registered youth player"; save.history.milestones.push({ date: save.currentDate, text: "Registered for the 2026–27 season", kind: "registration" }); }
    persist();
    return doc;
  }
  function openDocument(docId) {
    const doc = save.documents.find((d) => d.id === docId);
    if (doc && !doc.opened) { doc.opened = true; persist(); }
    return doc;
  }

  /* the day plan: today only; the store checks the same rules as the UI */
  function plan(activityId) {
    const a = activityById(save.profile, activityId);
    if (!a) return { ok: false, reason: "Unknown activity" };
    const reason = blockedBy(save, a, eventsOn(save.currentDate));
    if (reason) return { ok: false, reason };
    (save.plans[save.currentDate] = save.plans[save.currentDate] || []).push(a.id);
    persist();
    return { ok: true };
  }
  function unplan(activityId) {
    const list = save.plans[save.currentDate] || [];
    const i = list.indexOf(activityId);
    if (i >= 0) { list.splice(i, 1); persist(); }
  }
  function respondInvite(eventId, yes) {
    const e = save.events.find((x) => x.id === eventId);
    if (!e || e.participation !== "invited") return null;
    e.participation = yes ? "accepted" : "declined";
    if (!yes) save.condition.relationships = Math.max(0, save.condition.relationships - 2);
    const c = e.action && save.chats.find((x) => x.id === e.action.who);
    if (c) { c.lines.push({ from: "me", text: yes ? "I'll be there." : "Can't make it, sorry. Cricket.", date: save.currentDate, time: CLOCK }); }
    persist();
    return e;
  }
  function chatReply(chatId, replyId) {
    const c = save.chats.find((x) => x.id === chatId);
    const r = c && (c.replies || []).find((x) => x.id === replyId);
    if (!r) return null;
    c.lines.push({ from: "me", text: r.text, date: save.currentDate, time: CLOCK });
    c.replies = c.replies.filter((x) => x.id !== replyId);
    for (const [k, v] of Object.entries(r.effects || {})) save.condition[k] = Math.max(0, Math.min(100, save.condition[k] + v));
    persist();
    return c;
  }
  function readChat(chatId) { const c = save.chats.find((x) => x.id === chatId); if (c && c.unread) { c.unread = 0; persist(); } }
  function post(text) {
    const reach = postReach(save, text);
    const today = save.social.posts.filter((p) => p.date === save.currentDate).length;
    const p = { id: `p-${save.currentDate}-${save.social.posts.length}`, date: save.currentDate, time: CLOCK, text: text.trim(), ...reach };
    save.social.posts.unshift(p);
    save.social.followers += 1 + (reach.likes > 10 ? 2 : 0);
    save.condition.fame = Math.min(100, save.condition.fame + 0.4);
    if (today >= 2) save.condition.stress = Math.min(100, save.condition.stress + 3);
    persist();
    return p;
  }
  function like(postId) {
    save.social.likes = save.social.likes || {};
    save.social.likes[postId] = !save.social.likes[postId];
    persist();
  }
  function setMusic(prefs) { Object.assign(save.music, prefs); persist(); }
  /* selection systems call this; tests use it to check the team calendar */
  function setTeam(team) { save.team = team; persist(); }

  return {
    get save() { return save; },
    get season() { return save ? seasonOf(save.currentDate) : null; },
    get age() { return save ? ageOn(save.profile.dob, save.currentDate) : null; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    eventsOn, trainedOn, delivered, unread, unreadChats, blockers, pending, invitesOn, ageGroups,
    advance, start, reset, setSection, markRead, decide, signDocument, openDocument,
    plan, unplan, respondInvite, chatReply, readChat, post, like, setMusic, setTeam, injure,
    contacts: CONTACTS, stageLabel: STAGE_LABEL,
    dayIndex: () => (save ? Math.round((toDate(save.currentDate) - toDate(CAREER_START)) / 86400000) : 0)
  };
}
