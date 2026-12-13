/* Starter content: what Pocket opens with in a new browser, and what
 * "Reset to starter content" goes back to.
 *
 * The content itself is personal, so it isn't here: it's in
 * js/starter.locked.js, encrypted with the password (see js/lock.js). To edit
 * it outside the app: `node tools/lock.js unlock`, edit private/starter.json,
 * then `node tools/lock.js lock`. Almost everything can be edited inside the
 * app instead, which is the point.
 *
 * Shape of the data (one object, saved under one key by store.js):
 *   schemaVersion   number; see SCHEMA_VERSION below and MIGRATIONS in store.js
 *   meta            { createdAt, starterVersion }   added here, on first run
 *   settings        aboutMe, dailyBasics { on, items }, freestyleTimerSec,
 *                   reviewIntervalWeeks, reviewPrompt, fallbackSeasonId, lastBackupAt
 *   blockTypes      [{ id, name, fill, minutes, count, items, note, session, low, high }]
 *                   fill: "routine" | "curriculum" | "choreo" | "freestyle" | "items"
 *                   low / high (energy versions) may set: becomes (another block type),
 *                   label, minutes, addMinutes, count, addCount, note, extras (optional items)
 *                   session: false → doesn't count as a training session (Rest)
 *   seasons         [{ id, name, mode: "dated" | "manual", ranges: [{ start, end }], note,
 *                      week: { mon: [slot], …, sun: [slot] } }]
 *                   slot: { id, type, label?, minutes?, count?, routineId?, curricula?,
 *                           optional?, alt?: { type, minutes?, … } }   ("Class or Choreo drill")
 *   overrides       [{ seasonId, from, until }]   manual seasons switched on
 *   exercises       [{ id, name, tags, note }]
 *   routines        [{ id, name, minutes, note, sections: [{ id, name, rounds, note, oneTick?,
 *                      items: [{ id, exerciseId, dose, note }] }] }]
 *   conditioningBlock { name, start, weeks, routineIds }
 *   inbox           [{ id, title, link, note, dose, addedAt }]
 *   curricula       [{ id, name, note, items: [{ id, name, cue, link, state: new|learning|solid }] }]
 *   freestyle       [{ id, title, how, watch, tags, archived }]
 *   choreos         [{ id, list: want|drilling|polished, order, choreographer, song, date, link, notes }]
 *   focuses         [{ id, status: active|onDeck|archived, order, title, severity, trend, why,
 *                      rootCause, cue, drills, tags, since, archivedAt }]
 *   strengths       [{ id, title, evidence }]
 *   bigPicture      { center, themes: [8 × { title, cells: [8 strings] }] }  (grid order)
 *   reviews         [{ id, date, summary, notes, extra, prompt, response, parsed, accepted }]
 *   days            { "YYYY-MM-DD": … }   what you did; see the top of planner.js
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.seed = (function () {
  var SCHEMA_VERSION = 1;

  // content: the unlocked starter content. Returns a fresh copy, ready to use.
  function build(content, today) {
    var d = JSON.parse(JSON.stringify(content));
    if (!d.schemaVersion) d.schemaVersion = SCHEMA_VERSION;
    d.meta = { createdAt: today || Pocket.dates.today(), starterVersion: 1 };
    if (!d.days) d.days = {};
    if (!d.overrides) d.overrides = [];
    return d;
  }

  return { SCHEMA_VERSION: SCHEMA_VERSION, build: build };
})();
