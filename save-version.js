/* ==========================================================================
   Save versions. Loaded before every other script, so the menus and modes
   only ever read saves in the current shape.

   A save is every key the save slots keep (shell.js isSaveKey). Its version
   is stored with it, so a slot made by an older build is brought up to date
   when it is loaded. To change the shape of a save: add a step to
   SAVE_MIGRATIONS that takes version n to n + 1, and raise SAVE_VERSION.
   ========================================================================== */
const SAVE_VERSION = 1;
const SAVE_VERSION_KEY = "world-cricket-champs-save-version";
const SAVE_MIGRATIONS = {
  /* 0 -> 1: saves from before versions existed need no change */
  0: () => {}
};

function migrateSaves(storage) {
  let from = Number(storage.getItem(SAVE_VERSION_KEY) || 0);
  if (!(from >= 0) || from > SAVE_VERSION) return from;   /* a newer build's save: leave it alone */
  while (from < SAVE_VERSION) {
    const step = SAVE_MIGRATIONS[from];
    if (step) step(storage);
    from += 1;
    storage.setItem(SAVE_VERSION_KEY, String(from));
  }
  return from;
}

try { migrateSaves(window.localStorage); } catch (error) { console.warn("Save migration skipped", error); }
if (typeof module !== "undefined") module.exports = { SAVE_VERSION, migrateSaves };
