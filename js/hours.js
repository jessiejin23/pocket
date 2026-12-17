/* Hours: the time behind the Perspective tab, in three buckets that never mix.
 *
 *   dance          classes, choreo drills, foundations, freestyle (the headline)
 *   team           team or crew rehearsals; logged by hand only
 *   conditioning   gym and conditioning sessions
 *
 * data.timeLog holds every entry: { id, date, bucket, minutes, sessionId? }.
 * Entries with a sessionId come from sessions marked done, and the planner
 * keeps them in step with their session (planner.js, syncLog). Entries
 * without one were logged by hand with "+ Log time".
 *
 * data.perspective holds what came before Pocket, and the Remember card:
 *   danceBaseline, teamBaseline   hours before Pocket (as of the starter)
 *   remember                      the Remember card's text
 *   breakdown                     how the baselines were worked out (read-only text)
 *   textPending                   set by the update to version 3: the two texts
 *                                 come from the locked starter, so the app asks
 *                                 for the password once to add them (app.js)
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.hours = (function () {
  var D = Pocket.dates;

  var BUCKETS = [
    { id: "dance", name: "Dance" },
    { id: "team", name: "Team" },
    { id: "conditioning", name: "Conditioning" }
  ];
  function bucketName(id) {
    var b = BUCKETS.filter(function (x) { return x.id === id; })[0];
    return b ? b.name : id;
  }

  function perspective(data) { return data.perspective || (data.perspective = {}); }

  // The numbers on the Perspective tab, in hours.
  function totals(data, today) {
    today = today || D.today();
    var month = today.slice(0, 7), min = { dance: 0, team: 0, conditioning: 0 }, danceMonth = 0;
    var first = (data.meta && data.meta.createdAt) || today;
    (data.timeLog || []).forEach(function (e) {
      if (!min.hasOwnProperty(e.bucket)) return;
      min[e.bucket] += e.minutes || 0;
      if (e.bucket === "dance" && String(e.date).slice(0, 7) === month) danceMonth += e.minutes || 0;
      if (e.date < first) first = e.date;
    });
    var p = data.perspective || {};
    return {
      dance: (p.danceBaseline || 0) + min.dance / 60,     // the big number
      danceMonth: danceMonth / 60,                         // "This month"
      danceLogged: min.dance / 60,                         // "Logged in Pocket since…"
      since: first,                                        // …this date's month
      team: (p.teamBaseline || 0) + min.team / 60,
      conditioning: min.conditioning / 60
    };
  }

  // 4.5 → "4.5", 12 → "12", 1410 → "1,410". At most one decimal.
  function fmt(hours) {
    var n = Math.round((hours || 0) * 10) / 10;
    return n.toLocaleString("en-US", { maximumFractionDigits: 1 });
  }

  // Log time by hand. fields: { date, bucket, minutes }. Returns the entry, or null if it isn't valid.
  function addEntry(data, fields) {
    var date = fields && fields.date, bucket = fields && fields.bucket;
    var minutes = Math.round(Number(fields && fields.minutes));
    if (!D.isYmd(date) || !BUCKETS.some(function (b) { return b.id === bucket; })) return null;
    if (!(minutes > 0)) return null;
    var entry = { id: Pocket.store.uid("t"), date: date, bucket: bucket, minutes: Math.min(minutes, 1440) };
    (data.timeLog || (data.timeLog = [])).push(entry);
    return entry;
  }

  // Delete an entry logged by hand. (A session's entry goes when you untick the session.)
  function removeEntry(data, id) {
    var before = (data.timeLog || []).length;
    data.timeLog = (data.timeLog || []).filter(function (e) { return e.id !== id || e.sessionId; });
    return data.timeLog.length < before;
  }

  // The last n entries logged by hand, newest date first.
  function recent(data, n) {
    return (data.timeLog || []).map(function (e, i) { return { e: e, i: i }; })
      .filter(function (x) { return !x.e.sessionId; })
      .sort(function (a, b) { return a.e.date < b.e.date ? 1 : a.e.date > b.e.date ? -1 : b.i - a.i; })
      .slice(0, n || 10).map(function (x) { return x.e; });
  }

  // Hours before Pocket. fields: { dance?, team? }; blank or nonsense leaves one as it was.
  function setBaselines(data, fields) {
    var p = perspective(data);
    ["dance", "team"].forEach(function (k) {
      var v = fields && fields[k];
      if (v === "" || v == null || isNaN(v)) return;
      p[k + "Baseline"] = Math.max(0, Math.min(100000, Math.round(Number(v) * 10) / 10));
    });
  }

  // The Remember card. Line breaks are kept.
  function setRemember(data, text) {
    perspective(data).remember = String(text == null ? "" : text).replace(/\r\n?/g, "\n").replace(/^\s*\n|\s+$/g, "");
  }

  // After the update to version 3: fill in the Remember card and the
  // breakdown from the unlocked starter content, where they're still empty.
  function addStarterText(data, content) {
    var p = perspective(data), from = (content && content.perspective) || {};
    ["remember", "breakdown"].forEach(function (k) { if (!p[k] && from[k]) p[k] = from[k]; });
    delete p.textPending;
  }

  return {
    BUCKETS: BUCKETS, bucketName: bucketName, totals: totals, fmt: fmt,
    addEntry: addEntry, removeEntry: removeEntry, recent: recent,
    setBaselines: setBaselines, setRemember: setRemember, addStarterText: addStarterText
  };
})();
