/* Saved data. This is the ONLY code that reads or writes the browser's
 * storage. Everything Pocket knows lives in one object, saved under one key.
 *
 * Schema versions and migrations: the data carries `schemaVersion`. When a
 * future change alters the shape of the data, bump SCHEMA_VERSION in seed.js,
 * update seed.js to the new shape, and add a step to MIGRATIONS below that
 * upgrades version N to N+1. Old data and old backup files are then upgraded
 * automatically when they're loaded.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.store = (function () {
  var KEY = "pocket";
  var D = Pocket.dates;

  // MIGRATIONS[n] takes data at version n and returns it at version n + 1.
  var MIGRATIONS = {
    // Version 2 ("simplify"): no seasons, energy, block type settings, daily
    // basics, conditioning block or inbox; days hold the sessions you planned;
    // a focus is just a title and a why, in one ranked list.
    1: function (d) { return toV2(d, D.today()); },
    // Version 3 ("perspective"): time is logged in data.timeLog, sessions are
    // done only when marked done, and data.perspective holds the baselines.
    2: function (d) { return toV3(d); },
    // Version 4: the Perspective baselines and breakdown, corrected.
    3: function (d) { return toV4(d); },
    // Version 5: times in 15-minute steps (Foundations 15, routines to the
    // nearest 15), so done sessions' logged time is worked out again.
    4: function (d) { return toV5(d); }
  };

  // ---------- version 2 → 3 ----------

  // Hours before Pocket, as of the starter (corrected in version 4).
  var BASELINES = { dance: 615, team: 1060 };

  function toV3(d) {
    var P = Pocket.planner;
    d.timeLog = d.timeLog || [];
    // A session used to count as done when all its items were ticked, too.
    // Now only the checkbox says so: tick it for those, and log the time of
    // every session that was done.
    if (P) {
      Object.keys(d.days || {}).sort().forEach(function (date) {
        P.planDay(d, date).blocks.forEach(function (b) {
          if (!b.markedDone && !(b.total > 0 && b.doneCount === b.total)) return;
          var day = d.days[date];
          (day.blockDone || (day.blockDone = {}))[b.key] = true;
          P.syncLog(d, date, b.key);
        });
      });
    }
    // The Remember card and the breakdown are personal, so they come from the
    // locked starter: app.js asks for the password once to add them.
    if (!d.perspective) {
      d.perspective = { danceBaseline: BASELINES.dance, teamBaseline: BASELINES.team, remember: "", breakdown: "", textPending: true };
    }
    return d;
  }

  // ---------- version 3 → 4 ----------

  // The first baselines were too low. Ones still at those first numbers get
  // the corrected ones; ones you changed stay yours. The breakdown text is
  // personal, so its correction is locked with the old text and swapped in
  // by upgrade.js (data.upgradeCheck), as the version 2 wording was. Data
  // still waiting for the password gets the corrected text from the starter.
  var FIRST_BASELINES = { dance: 480, team: 930 };

  function toV4(d) {
    var p = d.perspective;
    if (!p) return d;
    if (p.danceBaseline === FIRST_BASELINES.dance) p.danceBaseline = BASELINES.dance;
    if (p.teamBaseline === FIRST_BASELINES.team) p.teamBaseline = BASELINES.team;
    if (p.breakdown) (d.upgradeCheck || (d.upgradeCheck = [])).push({ kind: "perspective", id: "breakdown", text: p.breakdown });
    return d;
  }

  // ---------- version 4 → 5 ----------

  // The usual lengths changed, so every done session's time entry is brought
  // in step with it again. Lengths you picked yourself stay as they are.
  function toV5(d) {
    var P = Pocket.planner;
    if (!P) return d;
    Object.keys(d.days || {}).forEach(function (date) {
      var day = d.days[date] || {};
      (day.sessions || []).forEach(function (s) { if (day.blockDone && day.blockDone[s.id]) P.syncLog(d, date, s.id); });
    });
    return d;
  }

  // ---------- version 1 → 2 ----------

  // A few short fingerprints of the version 1 starter, so untouched starter
  // text can be swapped for the version 2 text (see upgrade.js).
  var V1_DEFAULT_PROMPT = 0x3ac65428;   // fnv1a of the old default review prompt
  var V2_TYPES = { conditioning: 1, foundations: 1, choreo: 1, freestyle: 1, "class": 1, rest: 1 };

  function fnv(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function byId(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  function filled(o) { return !!o && Object.keys(o).length > 0; }

  // Which version 1 season applied on a date (switched on by hand, by date, or the fallback).
  function v1Season(d, date) {
    var seasons = d.seasons || [], ov = null;
    (d.overrides || []).forEach(function (o) {
      if (byId(seasons, o.seasonId) && D.inRange(date, o.from, o.until) && (!ov || o.from >= ov.from)) ov = o;
    });
    if (ov) return byId(seasons, ov.seasonId);
    for (var i = 0; i < seasons.length; i++) {
      var s = seasons[i];
      if (s.mode === "dated" && (s.ranges || []).some(function (r) { return r.start && D.inRange(date, r.start, r.end); })) return s;
    }
    return byId(seasons, (d.settings || {}).fallbackSeasonId) || seasons[0] || null;
  }

  // An old block type becomes one of the six built-in session types.
  function v2Type(d, typeId) {
    if (V2_TYPES[typeId]) return typeId;
    var bt = byId(d.blockTypes, typeId);
    if (!bt) return "rest";
    var byFill = { routine: "conditioning", curriculum: "foundations", choreo: "choreo", freestyle: "freestyle" };
    if (byFill[bt.fill]) return byFill[bt.fill];
    return bt.session === false || /stretch|mobil|rest/i.test(bt.name || "") ? "rest" : "class";
  }

  // The sessions a version 1 day showed: its template (for days up to today)
  // plus its one-off and moved blocks, minus what was skipped or moved away.
  function v1Sessions(d, date, day, today) {
    var removed = day.removed || {}, out = [];
    function add(id, spec) {
      if (removed[id]) return;
      var typeId = spec.type, bt = byId(d.blockTypes, typeId);
      var rule = bt && (day.energy === "low" || day.energy === "high") ? bt[day.energy] : null;
      if (rule && rule.becomes) typeId = rule.becomes;
      var s = { id: id, type: v2Type(d, typeId) };
      if (s.type === "conditioning" && spec.routineId) s.routineId = spec.routineId;
      out.push(s);
    }
    if (date <= today) {
      var season = v1Season(d, date);
      ((season && season.week && season.week[D.weekday(date)]) || []).forEach(function (slot) {
        add(slot.id, slot.alt && day.alts && day.alts[slot.id] ? slot.alt : slot);
      });
    }
    (day.added || []).forEach(function (a) { add(a.id, a); });
    return out;
  }

  function mergeWhy(why, rootCause) {
    why = String(why || "").trim();
    rootCause = String(rootCause || "").trim();
    if (!rootCause || why.indexOf(rootCause) >= 0) return why;
    return why ? why + "\n" + rootCause : rootCause;
  }

  function v2Parsed(p) {
    if (!p || typeof p !== "object") return p || null;
    var out = Object.assign({}, p);
    out.focuses = (p.focuses || []).map(function (f, i) {
      return { priority: i + 1, title: f.title || "", why: mergeWhy(f.why, f.rootCause) };
    });
    return out;
  }

  function toV2(d, today) {
    var check = [];
    d.settings = d.settings || {};

    // Focuses: one list. Active first, then on deck, each in its order; past ones after.
    var rank = { active: 0, onDeck: 1 };
    d.focuses = (d.focuses || []).map(function (f, i) { return { f: f, i: i }; }).sort(function (a, b) {
      var ra = rank.hasOwnProperty(a.f.status) ? rank[a.f.status] : 2, rb = rank.hasOwnProperty(b.f.status) ? rank[b.f.status] : 2;
      return ra - rb || (ra < 2 ? (a.f.order || 0) - (b.f.order || 0) : 0) || a.i - b.i;
    }).map(function (x) {
      var f = x.f;
      check.push({ kind: "focus", id: f.id, text: JSON.stringify([f.title || "", f.why || "", f.rootCause || "", f.cue || "", f.drills || []]) });
      return { id: f.id, title: f.title || "", why: mergeWhy(f.why, f.rootCause), archived: f.status !== "active" && f.status !== "onDeck" };
    });
    (d.strengths || []).forEach(function (s) {
      check.push({ kind: "strength", id: s.id, text: JSON.stringify([s.title || "", s.evidence || ""]) });
    });

    // The review prompt: the untouched old default becomes the new default.
    var newPrompt = Pocket.reviewLogic && Pocket.reviewLogic.DEFAULT_PROMPT;
    if (newPrompt && fnv(String(d.settings.reviewPrompt || "")) === V1_DEFAULT_PROMPT) d.settings.reviewPrompt = newPrompt;
    (d.reviews || []).forEach(function (r) { r.parsed = v2Parsed(r.parsed); });
    if (d.reviewDraft) {
      d.reviewDraft.parsed = v2Parsed(d.reviewDraft.parsed);
      d.reviewDraft.decisions = null;
    }

    // Days: what each day showed becomes its planned sessions. Days with
    // nothing done on them are dropped; with no templates, they'd be empty.
    var days = {};
    Object.keys(d.days || {}).forEach(function (date) {
      var day = d.days[date] || {};
      if (!filled(day.done) && !filled(day.blockDone) && !filled(day.logs) && !(day.added || []).length) return;
      var nd = { sessions: v1Sessions(d, date, day, today) };
      var done = {};
      Object.keys(day.done || {}).forEach(function (k) { if (day.done[k] && k.indexOf("basics|") !== 0) done[k] = true; });
      if (filled(done)) nd.done = done;
      var removed = {};
      Object.keys(day.removed || {}).forEach(function (k) { if (k.indexOf("|") > 0) removed[k] = true; });
      if (filled(removed)) nd.removed = removed;
      ["blockDone", "logs", "used", "swaps", "picks"].forEach(function (k) { if (filled(day[k])) nd[k] = day[k]; });
      if (nd.picks) Object.keys(nd.picks).forEach(function (k) { delete nd.picks[k].focusOnly; });
      if (nd.sessions.length || nd.done || nd.logs) days[date] = nd;
    });
    d.days = days;

    delete d.blockTypes; delete d.seasons; delete d.overrides; delete d.conditioningBlock; delete d.inbox;
    delete d.settings.dailyBasics; delete d.settings.fallbackSeasonId;
    if (check.length) d.upgradeCheck = check;
    return d;
  }

  var data = null;
  var listeners = [];
  var problem = null;   // a plain-language message when storage misbehaves
  var firstRun = false;

  function currentVersion() { return Pocket.seed.SCHEMA_VERSION; }

  function storage() { return globalThis.localStorage; }

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function uid(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function migrate(d, migrations) {
    migrations = migrations || MIGRATIONS;
    if (!d || typeof d !== "object") throw new Error("This isn't Pocket data.");
    var v = d.schemaVersion || 1;
    if (v > currentVersion()) {
      throw new Error("This data comes from a newer version of Pocket (version " + v + "), so this version can't read it.");
    }
    while (v < currentVersion()) {
      if (!migrations[v]) throw new Error("There's no way to upgrade data from version " + v + ".");
      d = migrations[v](d) || d;
      v += 1;
      d.schemaVersion = v;
    }
    return d;
  }

  // A fresh start from the (unlocked) starter content.
  function fresh(content, today) { return migrate(Pocket.seed.build(content, today || D.today())); }

  // Load saved data. Returns true if there was some; false on a new browser
  // (or if the saved data couldn't be read), when begin() needs the starter content.
  function load() {
    var raw = null;
    problem = null;
    firstRun = false;
    data = null;
    try {
      raw = storage().getItem(KEY);
    } catch (e) {
      problem = "This browser isn't letting Pocket save anything, so changes will be lost when you close the tab.";
    }
    if (!raw) return false;
    try {
      var parsed = JSON.parse(raw);
      var before = parsed.schemaVersion;
      data = migrate(parsed);
      if (data.schemaVersion !== before) save();
      return true;
    } catch (e) {
      // Keep the unreadable copy so nothing is lost; the starter content opens instead.
      try { storage().setItem(KEY + "-unreadable-" + D.today(), raw); } catch (_) { /* nothing more to do */ }
      problem = "Pocket couldn't read its saved data (" + e.message + "), so it opened the starter content. " +
        "A copy of the old data was kept in the browser. Restore your latest backup in Settings.";
      data = null;
      return false;
    }
  }

  // First run in this browser: start from the unlocked starter content.
  function begin(content, today) {
    firstRun = true;
    data = fresh(content, today);
    save();
    return data;
  }

  function save() {
    try {
      storage().setItem(KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      problem = "Pocket couldn't save your last change (" + e.message + "). Download a backup in Settings to be safe.";
      return false;
    }
  }

  function get() { return data; }

  // Make a change: fn(data) edits the data in place; then it's saved and the screen redraws.
  function change(fn) {
    var result = fn(data);
    save();
    notify();
    return result;
  }

  // Save a change without redrawing the screen (e.g. while you type a note).
  function quiet(fn) {
    var result = fn(data);
    save();
    return result;
  }

  function subscribe(fn) { listeners.push(fn); }
  function notify() { listeners.forEach(function (fn) { fn(data); }); }

  // Ask Chrome to keep this site's data even when the disk is nearly full.
  function persist() {
    try {
      if (globalThis.navigator && navigator.storage && navigator.storage.persist) {
        return navigator.storage.persist().catch(function () { return false; });
      }
    } catch (e) { /* not available, e.g. opened from a file */ }
    return Promise.resolve(false);
  }

  // ---------- backup and restore ----------

  function backupFile(today) {
    today = today || D.today();
    data.settings.lastBackupAt = today;
    save();
    return {
      filename: "pocket-backup-" + today + ".json",
      text: JSON.stringify({ app: "pocket", exportedAt: new Date().toISOString(), data: data }, null, 1)
    };
  }

  // Read a backup file's text. Returns { data, summary } or throws an Error
  // with a plain message. Nothing is changed until restore() is called.
  function parseBackup(text) {
    var obj;
    try {
      obj = JSON.parse(String(text).replace(/^﻿/, ""));
    } catch (e) {
      throw new Error("That file isn't a Pocket backup: it couldn't be read as JSON.");
    }
    var d = obj && obj.app === "pocket" ? obj.data : obj;
    var v1 = d && d.schemaVersion === 1 ? Array.isArray(d.seasons) && Array.isArray(d.blockTypes) : true;
    if (!d || typeof d !== "object" || !v1 || !Array.isArray(d.focuses) || !d.settings) {
      throw new Error("That file isn't a Pocket backup: it's missing the parts every backup has.");
    }
    d = migrate(clone(d));
    if (!d.days || typeof d.days !== "object") d.days = {};
    return { data: d, summary: summarize(d, obj && obj.exportedAt) };
  }

  function summarize(d, exportedAt) {
    var dayKeys = Object.keys(d.days || {}).sort();
    return {
      exportedAt: exportedAt || null,
      schemaVersion: d.schemaVersion,
      daysLogged: dayKeys.length,
      firstDay: dayKeys[0] || null,
      lastDay: dayKeys[dayKeys.length - 1] || null,
      counts: {
        routines: (d.routines || []).length,
        exercises: (d.exercises || []).length,
        curricula: (d.curricula || []).length,
        freestyleCards: (d.freestyle || []).length,
        choreos: (d.choreos || []).length,
        focuses: (d.focuses || []).filter(function (f) { return !f.archived; }).length,
        reviews: (d.reviews || []).length,
        timeEntries: (d.timeLog || []).length
      }
    };
  }

  function restore(newData) {
    data = migrate(newData);
    save();
    notify();
  }

  function reset(content) {
    data = fresh(content);
    save();
    notify();
  }

  // More than `days` days since the last backup (or since first use, if never)?
  function backupDue(today, days) {
    today = today || D.today();
    var last = (data.settings && data.settings.lastBackupAt) || (data.meta && data.meta.createdAt) || today;
    return D.diffDays(last, today) > (days || 7);
  }

  // For tests: use a different data object without touching storage.
  function _setData(d) { data = d; }

  return {
    KEY: KEY, MIGRATIONS: MIGRATIONS,
    load: load, begin: begin, save: save, get: get, change: change, quiet: quiet, subscribe: subscribe, notify: notify,
    persist: persist, migrate: migrate, fresh: fresh, uid: uid, clone: clone, _toV2: toV2, _toV3: toV3, _toV4: toV4, _toV5: toV5,
    backupFile: backupFile, parseBackup: parseBackup, summarize: summarize,
    restore: restore, reset: reset, backupDue: backupDue,
    problem: function () { return problem; },
    clearProblem: function () { problem = null; },
    isFirstRun: function () { return firstRun; },
    _setData: _setData
  };
})();
