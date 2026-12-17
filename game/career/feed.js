/* ==========================================================================
   World Feed and World Social: posts made from the schedule and the save.

   Nothing here is random news. Every post comes from a record: a fixture or
   tournament window in schedule.js, a message, document, milestone, injury
   or training session in the save, or the player's own post. Match results
   are never posted: the world's matches aren't simulated in Career Mode, so
   there are previews and match-day notices only.

   The publishers are fictional in-game accounts.
   ========================================================================== */
import { addDays, daysBetween, weekday } from "./models.js";
import { worldSchedule } from "./schedule.js";
import { STAGE_LABEL } from "./life.js";

export const ACCOUNTS = {
  wire: { name: "The Long Room", handle: "@thelongroom", mark: "LR", verified: true, size: 410000 },
  scores: { name: "Scorebook Live", handle: "@scorebooklive", mark: "SB", verified: true, size: 920000 },
  domestic: { name: "Domestic Cricket Desk", handle: "@domesticdesk", mark: "DC", verified: true, size: 88000 },
  fans: { name: "Square Leg", handle: "@squarelegtalk", mark: "SL", verified: false, size: 56000 },
  club: { name: "Your club", handle: "@yourclubcc", mark: "CC", verified: false, size: 900 }
};
export const POST_TYPES = { match: "Match update", news: "News", official: "Official", player: "Player post", career: "Career update" };

/* deterministic "engagement" sized to the account, so numbers never contradict the career */
function hash(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; }
function engagement(id, size) {
  const h = hash(id);
  const likes = Math.round(size * (0.002 + (h % 1000) / 1000 * 0.01));
  return { likes, replies: Math.round(likes * (0.04 + (h % 7) / 100)), reposts: Math.round(likes * (0.08 + (h % 11) / 100)) };
}
const at = (id, from = 6, to = 7.4) => { const h = hash(id); const t = from + (h % 1000) / 1000 * (to - from); const hh = Math.floor(t), mm = Math.floor((t - hh) * 60); return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`; };

export const CLOCK = "07:30";
export function relativeTime(post, today) {
  const days = daysBetween(post.date, today);
  if (days === 0) {
    const [h1, m1] = CLOCK.split(":").map(Number), [h2, m2] = post.time.split(":").map(Number);
    const mins = Math.max(1, h1 * 60 + m1 - (h2 * 60 + m2));
    return mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`;
  }
  if (days === 1) return "Yesterday";
  const d = new Date(`${post.date}T00:00:00Z`);
  return `${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`;
}

/* ---------- the feed ---------- */
export function buildFeed(save, { delivered = [], days = 14 } = {}) {
  const today = save.currentDate;
  const from = addDays(today, -days);
  const posts = [];
  const push = (p) => posts.push({ engagement: null, target: null, pinned: false, ...p, time: p.time || at(p.id) });
  const club = { ...ACCOUNTS.club, name: save.profile.association ? `${save.profile.association} club side` : "Your club" };
  const me = { name: save.profile.name, handle: save.social.handle, self: true };

  /* world: tournament starts, previews and match-day notices */
  for (const e of worldSchedule()) {
    if (!e.date || e.date > today) {
      /* a preview a week out */
      if (e.date && e.type === "window" && daysBetween(today, e.date) <= 7 && daysBetween(today, e.date) >= 0) {
        const pd = addDays(e.date, -7) < from ? from : addDays(e.date, -7);
        if (pd <= today) push({ id: `pv-${e.id}`, date: pd > today ? today : pd, type: "news", category: "cricket", author: ACCOUNTS.wire, text: `${e.title.replace(/ begins$/, "")} is a week away. ${e.description}`, target: { kind: "day", date: e.date, cal: e.calendars[0] }, engagement: engagement(`pv-${e.id}`, ACCOUNTS.wire.size) });
      }
      continue;
    }
    if (e.date < from) continue;
    if (e.type === "window") {
      const domestic = e.calendars.includes("bcci");
      push({ id: `st-${e.id}`, date: e.date, type: "official", category: "cricket", author: domestic ? ACCOUNTS.domestic : ACCOUNTS.scores,
        text: `${e.title.replace(/ begins$/, "")} ${e.endDate ? "starts" : "begins"} today. ${e.description}`, target: { kind: "day", date: e.date, cal: e.calendars[0] }, engagement: engagement(`st-${e.id}`, ACCOUNTS.scores.size) });
    } else if (e.type === "fixture" && !/TBC/.test(e.title)) {
      push({ id: `md-${e.id}`, date: e.date, type: "match", category: "cricket", author: ACCOUNTS.scores, text: `Match day: ${e.title}.`,
        ticker: { title: e.title, competition: e.competition, venue: e.venue, start: e.start }, target: { kind: "day", date: e.date, cal: e.calendars.includes("india") ? "india" : e.calendars[0] }, engagement: engagement(`md-${e.id}`, ACCOUNTS.scores.size) });
      if (e.teams && e.teams.includes("IND")) push({ id: `fan-${e.id}`, date: e.date, type: "player", category: "social", author: ACCOUNTS.fans, text: `${e.title} today. Who opens, and who takes the new ball? Go.`, target: { kind: "day", date: e.date, cal: "india" }, engagement: engagement(`fan-${e.id}`, ACCOUNTS.fans.size) });
    }
  }

  /* career: messages that need something, documents, milestones */
  for (const m of delivered) {
    if (m.arrives < from) continue;
    if (m.actions.some((a) => a !== "acknowledge") || m.important) {
      push({ id: `cu-${m.id}`, date: m.arrives, type: "career", category: "career", author: me, text: `${m.category === "trial" ? "Invitation received" : m.category === "registration" ? "Paperwork" : "Message"}: ${m.subject}.`, target: { kind: "msg", id: m.id } });
    }
  }
  for (const d of save.documents) {
    if (d.signature.status !== "signed") push({ id: `pin-${d.id}`, date: d.issueDate, type: "career", category: "career", author: me, text: `Waiting for your signature: ${d.title}.`, target: { kind: "doc", id: d.id }, pinned: true });
  }
  for (const ms of save.history.milestones) if (ms.date >= from && ms.kind !== "start") push({ id: `ms-${ms.date}-${ms.kind}`, date: ms.date, type: "career", category: "career", author: me, text: ms.text + ".", target: { kind: "player" } });

  /* training, the day after: what got done */
  const byDay = {};
  for (const t of save.training) if (t.date >= from && t.date < today) (byDay[t.date] = byDay[t.date] || []).push(t.label || t.type);
  for (const [date, list] of Object.entries(byDay)) push({ id: `tr-${date}`, date, time: "21:15", type: "career", category: "career", author: me, text: `Training logged: ${list.join(", ")}.`, target: { kind: "day", date, cal: "career" } });

  /* injury news */
  if (save.injury && save.injury.date >= from) {
    const i = save.injury;
    push({ id: `inj-${i.id}`, date: i.date, time: "20:40", type: "career", category: "career", author: me, text: `Injury: ${i.name}. Estimated ${i.range[0]}–${i.range[1]} days out. ${STAGE_LABEL[i.stage]}.`, target: { kind: "player" }, pinned: i.stage !== "cleared" && daysBetween(i.date, today) <= 2 });
  }

  /* the club's own posts, from the club routine */
  for (let d = addDays(today, -3); d <= today; d = addDays(d, 1)) {
    const w = weekday(d);
    if (w === 2 || w === 4) push({ id: `club-${d}`, date: d, type: "official", category: "social", author: club, text: "Nets tonight from 5:30. All age groups welcome, bring your own kit.", engagement: engagement(`club-${d}`, club.size) });
  }

  /* the player's own posts */
  for (const p of save.social.posts) if (p.date >= from) push({ id: p.id, date: p.date, time: p.time || "07:10", type: "player", category: "social", author: me, text: p.text, own: true, engagement: { likes: p.likes || 0, replies: p.replies || 0, reposts: p.reposts || 0 }, target: { kind: "post", id: p.id } });

  const order = (p) => `${p.date}T${p.time}`;
  posts.sort((a, b) => (order(a) < order(b) ? 1 : -1));
  const pinned = posts.filter((p) => p.pinned);
  return [...pinned, ...posts.filter((p) => !p.pinned)].map((p) => ({ ...p, fresh: p.date === today }));
}

export const FEED_FILTERS = [["all", "All"], ["cricket", "Cricket"], ["career", "My career"], ["social", "Social"]];

/* World Social: trending tags come from what's actually on */
export function trending(save) {
  const today = save.currentDate;
  const tags = new Map();
  for (const e of worldSchedule()) {
    if (!e.date) continue;
    const live = e.date <= today && (e.endDate || e.date) >= today;
    const soon = e.date > today && daysBetween(today, e.date) <= 7;
    if ((live || soon) && e.type === "window") tags.set(`#${e.title.replace(/ begins$/, "").replace(/[^A-Za-z0-9]/g, "")}`, live ? "Happening now" : "Starts this week");
  }
  if (!tags.size) tags.set("#DomesticSeason", "2026–27 season");
  return [...tags].slice(0, 5).map(([tag, note]) => ({ tag, note }));
}

/* how a new post of the player's lands: followers and fame from the save */
export function postReach(save, text) {
  const f = save.social.followers;
  const base = Math.max(3, Math.round(f * 0.12));
  const h = hash(text + save.currentDate);
  return { likes: base + (h % Math.max(3, Math.round(base * 0.6))), replies: Math.round(base * 0.1) + (h % 3), reposts: Math.round(base * 0.05) };
}
