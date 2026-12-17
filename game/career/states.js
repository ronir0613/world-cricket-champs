/* ==========================================================================
   Career Mode: Indian states and union territories, and the mapping layer
   from a home region to a domestic cricket pathway.

   The mapping is configuration, not a rule of the game. Real association
   structures differ (some states have more than one member association,
   some territories have none of their own), and they change. Every entry
   carries a `status` so the UI can say how sure it is. Verify before any
   season-specific data relies on it.
   ========================================================================== */

export const REGIONS = [
  { id: "AP", name: "Andhra Pradesh", kind: "State" },
  { id: "AR", name: "Arunachal Pradesh", kind: "State" },
  { id: "AS", name: "Assam", kind: "State" },
  { id: "BR", name: "Bihar", kind: "State" },
  { id: "CG", name: "Chhattisgarh", kind: "State" },
  { id: "GA", name: "Goa", kind: "State" },
  { id: "GJ", name: "Gujarat", kind: "State" },
  { id: "HR", name: "Haryana", kind: "State" },
  { id: "HP", name: "Himachal Pradesh", kind: "State" },
  { id: "JH", name: "Jharkhand", kind: "State" },
  { id: "KA", name: "Karnataka", kind: "State" },
  { id: "KL", name: "Kerala", kind: "State" },
  { id: "MP", name: "Madhya Pradesh", kind: "State" },
  { id: "MH", name: "Maharashtra", kind: "State" },
  { id: "MN", name: "Manipur", kind: "State" },
  { id: "ML", name: "Meghalaya", kind: "State" },
  { id: "MZ", name: "Mizoram", kind: "State" },
  { id: "NL", name: "Nagaland", kind: "State" },
  { id: "OD", name: "Odisha", kind: "State" },
  { id: "PB", name: "Punjab", kind: "State" },
  { id: "RJ", name: "Rajasthan", kind: "State" },
  { id: "SK", name: "Sikkim", kind: "State" },
  { id: "TN", name: "Tamil Nadu", kind: "State" },
  { id: "TG", name: "Telangana", kind: "State" },
  { id: "TR", name: "Tripura", kind: "State" },
  { id: "UP", name: "Uttar Pradesh", kind: "State" },
  { id: "UK", name: "Uttarakhand", kind: "State" },
  { id: "WB", name: "West Bengal", kind: "State" },
  { id: "AN", name: "Andaman and Nicobar Islands", kind: "Union Territory" },
  { id: "CH", name: "Chandigarh", kind: "Union Territory" },
  { id: "DH", name: "Dadra and Nagar Haveli and Daman and Diu", kind: "Union Territory" },
  { id: "DL", name: "Delhi", kind: "Union Territory" },
  { id: "JK", name: "Jammu and Kashmir", kind: "Union Territory" },
  { id: "LA", name: "Ladakh", kind: "Union Territory" },
  { id: "LD", name: "Lakshadweep", kind: "Union Territory" },
  { id: "PY", name: "Puducherry", kind: "Union Territory" }
];

/* status: "mapped" = one association represents the region in this shell,
   "choice" = more than one association covers parts of the region,
   "unconfirmed" = no standalone pathway is assumed; to be configured. */
const ASSOCIATIONS = {
  GJ: { status: "choice", options: ["Gujarat", "Baroda", "Saurashtra"] },
  MH: { status: "choice", options: ["Maharashtra", "Mumbai", "Vidarbha"] },
  TG: { status: "mapped", options: ["Hyderabad"] },
  AN: { status: "unconfirmed", options: [] },
  DH: { status: "unconfirmed", options: [] },
  LA: { status: "unconfirmed", options: [] },
  LD: { status: "unconfirmed", options: [] }
};

export function regionById(id) { return REGIONS.find((r) => r.id === id) || null; }

/** The domestic pathway for a region. Placeholder data: shown as provisional. */
export function pathwayFor(id) {
  const region = regionById(id);
  if (!region) return null;
  const entry = ASSOCIATIONS[id] || { status: "mapped", options: [region.name] };
  return {
    regionId: id,
    status: entry.status,
    options: entry.options.slice(),
    label: entry.status === "unconfirmed"
      ? "Pathway to be confirmed"
      : entry.status === "choice"
        ? `${entry.options.join(", ")} (by district)`
        : entry.options[0]
  };
}
