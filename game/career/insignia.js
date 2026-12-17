/* ==========================================================================
   The player's insignia: an abstract crest that stands for the player
   everywhere in Career Mode. Career screens never show the player as a
   person (no face, body, render or silhouette).

   Built from: monogram (initials), home region (code and a restrained colour
   band), role glyph (bat and crease, seam, spin arc, keeper's gloves) and
   the shirt number when there is one. Four lockups:
     full     crest for identity panels
     compact  round glyph for navigation and notifications
     stamp    one-colour impression for documents
     social   simplified round mark for World Social
   ========================================================================== */
import { regionById } from "./states.js";
import { bowlingStyle } from "./life.js";

/* muted heritage colours, picked per region so each state reads differently */
const BANDS = ["#7a2e2a", "#2f5a6b", "#6b5a2a", "#3d5a3a", "#5a3d5e", "#8a5a2b", "#2f4a5e", "#6e3b32", "#4c5f2e", "#3a4f66", "#704a2c", "#55344a"];
export function regionColour(id) {
  let h = 0;
  for (const ch of String(id || "IN")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BANDS[h % BANDS.length];
}
export const monogram = (name) => (name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "P";

/* role glyphs, drawn in a 40x40 box */
function glyph(profile) {
  if (profile.role === "Batter" && profile.keeps) {
    /* two gloves behind three stumps */
    return `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M15 6v24M20 6v24M25 6v24M13 6h14"/>
      <path d="M6 22c0-4 2-6 4-6h2v10c0 3-2 5-4 5s-2-2-2-4z"/><path d="M34 22c0-4-2-6-4-6h-2v10c0 3 2 5 4 5s2-2 2-4z"/></g>`;
  }
  if (profile.role === "Batter") {
    /* a bat across the popping crease */
    return `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 30h32M4 34h32" opacity=".55"/>
      <path d="M12 26 27 8l4 3-15 18z"/><path d="m27 8 4-4"/><circle cx="31" cy="25" r="3.2" fill="currentColor" stroke="none"/></g>`;
  }
  const style = bowlingStyle(profile.bowlingType);
  if (style === "pace" || style === "seam") {
    /* a ball with its seam and the line of the delivery */
    return `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
      <circle cx="20" cy="20" r="11"/><path d="M13 12c4 5 4 11 0 16M27 12c-4 5-4 11 0 16" stroke-dasharray="2 2.4"/>
      ${style === "pace" ? '<path d="M2 34 10 28M2 28l5-4" opacity=".6"/>' : ""}</g>`;
  }
  /* spin: a ball on a curling flight path */
  return `<g fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
    <path d="M4 32c6-16 18-20 30-14" stroke-dasharray="3 3" opacity=".65"/>
    <circle cx="28" cy="14" r="7"/><path d="M24 9c3 3 3 7 0 10" /></g>`;
}

/* the shield outline */
const SHIELD = "M50 4 92 14v38c0 26-18 42-42 54C26 94 8 78 8 52V14z";

export function insigniaSvg(profile, variant = "full", opts = {}) {
  const m = monogram(profile.name);
  const region = regionById(profile.homeRegion);
  const code = profile.homeRegion || "IN";
  const band = regionColour(code);
  const num = profile.shirtPreference ? String(profile.shirtPreference) : "";
  const title = opts.title === false ? "" : `<title>${esc(profile.name)}'s insignia: ${esc(region ? region.name : "")}, ${esc(roleWord(profile))}${num ? `, number ${num}` : ""}</title>`;
  const label = opts.decorative ? 'aria-hidden="true"' : `role="img"`;
  if (variant === "full") {
    return `<svg class="cm-insignia cm-insignia-full" viewBox="0 0 100 112" ${label}>${title}
      <defs><clipPath id="cmShield-${code}"><path d="${SHIELD}"/></clipPath></defs>
      <path d="${SHIELD}" fill="var(--ins-field, #20372B)"/>
      <g clip-path="url(#cmShield-${code})"><path d="M-10 70 110 34v16L-10 86z" fill="${band}" opacity=".9"/>
        <path d="M-10 64 110 28M-10 92 110 56" stroke="var(--ins-metal, #B18A4A)" stroke-width=".8" opacity=".7"/></g>
      <path d="${SHIELD}" fill="none" stroke="var(--ins-metal, #B18A4A)" stroke-width="2.4"/>
      <path d="M50 10 86 19v33c0 22-15 36-36 46C29 88 14 74 14 52V19z" fill="none" stroke="var(--ins-metal, #B18A4A)" stroke-width=".8" opacity=".75"/>
      <text x="50" y="50" text-anchor="middle" class="cm-ins-mono" fill="var(--ins-ink, #F3EAD7)">${esc(m)}</text>
      <g transform="translate(36 62) scale(.7)" color="var(--ins-ink, #F3EAD7)">${glyph(profile)}</g>
      <text x="50" y="27" text-anchor="middle" class="cm-ins-code" fill="var(--ins-metal, #B18A4A)">${esc(code)}${num ? ` · ${esc(num)}` : ""}</text>
    </svg>`;
  }
  if (variant === "stamp") {
    return `<svg class="cm-insignia cm-insignia-stamp" viewBox="0 0 100 100" ${label}>${title}
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-width="1"/>
      <text x="50" y="47" text-anchor="middle" class="cm-ins-mono" fill="currentColor">${esc(m)}</text>
      <g transform="translate(37 52) scale(.65)" color="currentColor">${glyph(profile)}</g>
      <text x="50" y="22" text-anchor="middle" class="cm-ins-code" fill="currentColor">${esc(code)}${num ? ` · ${esc(num)}` : ""}</text></svg>`;
  }
  /* compact and social: a round badge with the monogram and the glyph */
  const social = variant === "social";
  return `<svg class="cm-insignia cm-insignia-${variant}" viewBox="0 0 48 48" ${label}>${title}
    <circle cx="24" cy="24" r="23" fill="var(--ins-field, #20372B)"/>
    <path d="M1 30 47 18v8L1 38z" fill="${band}" opacity=".9"/>
    <circle cx="24" cy="24" r="22" fill="none" stroke="var(--ins-metal, #B18A4A)" stroke-width="1.6"/>
    ${social
      ? `<text x="24" y="29.5" text-anchor="middle" class="cm-ins-mono-sm" fill="var(--ins-ink, #F3EAD7)">${esc(m)}</text>`
      : `<text x="24" y="22" text-anchor="middle" class="cm-ins-mono-sm" fill="var(--ins-ink, #F3EAD7)">${esc(m)}</text><g transform="translate(17 25) scale(.35)" color="var(--ins-metal, #B18A4A)">${glyph(profile)}</g>`}
  </svg>`;
}
export function roleWord(p) {
  if (p.role === "Batter") return p.keeps ? "wicketkeeper-batter" : "batter";
  return (p.bowlingType || "bowler").toLowerCase();
}
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
