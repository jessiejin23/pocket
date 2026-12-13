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
    // Example for the future:
    // 1: function (data) { data.settings.newThing = "default"; return data; }
  };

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
    if (!d || typeof d !== "object" || !Array.isArray(d.seasons) || !Array.isArray(d.blockTypes) || !d.settings) {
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
        seasons: (d.seasons || []).length,
        routines: (d.routines || []).length,
        exercises: (d.exercises || []).length,
        curricula: (d.curricula || []).length,
        freestyleCards: (d.freestyle || []).length,
        choreos: (d.choreos || []).length,
        focuses: (d.focuses || []).filter(function (f) { return f.status !== "archived"; }).length,
        reviews: (d.reviews || []).length,
        inbox: (d.inbox || []).length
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
    return D.diffDays(last, today) > (days || 30);
  }

  // For tests: use a different data object without touching storage.
  function _setData(d) { data = d; }

  return {
    KEY: KEY, MIGRATIONS: MIGRATIONS,
    load: load, begin: begin, save: save, get: get, change: change, quiet: quiet, subscribe: subscribe, notify: notify,
    persist: persist, migrate: migrate, fresh: fresh, uid: uid, clone: clone,
    backupFile: backupFile, parseBackup: parseBackup, summarize: summarize,
    restore: restore, reset: reset, backupDue: backupDue,
    problem: function () { return problem; },
    clearProblem: function () { problem = null; },
    isFirstRun: function () { return firstRun; },
    _setData: _setData
  };
})();
