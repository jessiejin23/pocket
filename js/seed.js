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
 *   settings        aboutMe, reviewIntervalWeeks, reviewPrompt, freestyleTimerSec, lastBackupAt
 *   exercises       [{ id, name, tags, note }]
 *   routines        [{ id, name, minutes, note, sections: [{ id, name, rounds, note, oneTick?,
 *                      items: [{ id, exerciseId, dose, note }] }] }]
 *   curricula       [{ id, name, note, items: [{ id, name, cue, link, state: new|learning|solid }] }]
 *   freestyle       [{ id, title, how, watch, tags, archived }]
 *   choreos         [{ id, list: want|drilling|polished, order, choreographer, song, date, link, notes }]
 *   focuses         [{ id, title, why, archived }]   the list's order is the priority order;
 *                   the first 3 that aren't archived are the top 3
 *   strengths       [{ id, title, evidence }]
 *   bigPicture      { center, themes: [8 × { title, cells: [8 strings] }] }  (grid order)
 *   reviews         [{ id, date, summary, notes, extra, prompt, response, parsed, accepted, messages }]
 *   reviewDraft     the review in progress, if any (see review.js)
 *   days            { "YYYY-MM-DD": { sessions: [{ id, type, routineId?, title?, minutes? }], …ticks } }
 *                   what you planned for the day and what you did; see the top of planner.js.
 *                   The six session types are built in (planner.js), not data.
 *   timeLog         [{ id, date, bucket: dance|team|conditioning, minutes, sessionId? }]
 *                   time logged: by sessions marked done (with sessionId) or by hand; see hours.js
 *   perspective     { danceBaseline, teamBaseline, remember, breakdown }  hours before
 *                   Pocket, the Remember card, and how the baselines were worked out
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.seed = (function () {
  var SCHEMA_VERSION = 3;

  // content: the unlocked starter content. Returns a fresh copy, ready to use.
  function build(content, today) {
    var d = JSON.parse(JSON.stringify(content));
    if (!d.schemaVersion) d.schemaVersion = SCHEMA_VERSION;
    d.meta = { createdAt: today || Pocket.dates.today(), starterVersion: 1 };
    if (!d.days) d.days = {};
    return d;
  }

  return { SCHEMA_VERSION: SCHEMA_VERSION, build: build };
})();
