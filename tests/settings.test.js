// Tests for the Settings screen's plain helpers: which placeholders a review
// prompt template leaves out, the restore preview's words, and the reminder
// interval. The sample data here is made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load } = require("./load");
const P = load(["js/dates.js", "js/seed.js", "js/store.js", "js/planner.js", "js/settings.js"]);
const T = P.screens.settings._pure;

test("a template's missing placeholders are listed, in the list's order", () => {
  const list = [{ key: "aboutMe" }, { key: "strengths" }, { key: "pastedNotes" }];
  assert.deepEqual(T.missingPlaceholders("Hi {aboutMe}, notes: {pastedNotes}", list), ["{strengths}"]);
  assert.deepEqual(T.missingPlaceholders("{pastedNotes}{strengths}{aboutMe}", list), []);
  assert.deepEqual(T.missingPlaceholders("", list), ["{aboutMe}", "{strengths}", "{pastedNotes}"]);
  assert.deepEqual(T.missingPlaceholders("{ aboutMe }", [{ key: "aboutMe" }]), ["{aboutMe}"]);
});

test("the restore preview counts what's in a backup, without seasons or an inbox", () => {
  const backup = {
    app: "pocket", exportedAt: "2030-02-01T10:00:00.000Z",
    data: {
      schemaVersion: P.seed.SCHEMA_VERSION,
      settings: { aboutMe: "", reviewIntervalWeeks: 8, reviewPrompt: "", freestyleTimerSec: 180, lastBackupAt: null },
      exercises: [{ id: "e1", name: "Squats" }],
      routines: [{ id: "r1", name: "Legs", sections: [] }, { id: "r2", name: "Arms", sections: [] }],
      curricula: [{ id: "c1", name: "Basics", items: [] }],
      freestyle: [], choreos: [{ id: "x", list: "want" }],
      focuses: [{ id: "f1", title: "Posture", why: "", archived: false }, { id: "f2", title: "Old", why: "", archived: true }],
      reviews: [], days: {}
    }
  };
  const words = T.backupSummary(P.store.parseBackup(JSON.stringify(backup)).summary);
  assert.equal(words.days, "No training days in it yet.");
  assert.equal(words.counts, "2 routines · 1 exercise · 1 curriculum · 0 freestyle cards · 1 choreo · 1 focus · 0 reviews · 0 time entries");
  assert.doesNotMatch(words.counts, /season|inbox/);
});

test("the restore preview says how many days of training a backup has", () => {
  const words = T.backupSummary({ daysLogged: 3, firstDay: "2030-03-01", lastDay: "2030-03-09", counts: {} });
  assert.match(words.days, /^3 days of training, from .+ to .+\.$/);
  assert.equal(T.backupSummary({ daysLogged: 1, firstDay: "2030-03-01", lastDay: "2030-03-01", counts: {} }).days.slice(0, 6), "1 day ");
});

test("the review reminder takes whole weeks, at least one", () => {
  assert.equal(T.posInt("6"), 6);
  assert.equal(T.posInt("2.6"), 3);
  assert.equal(T.posInt("0"), null);
  assert.equal(T.posInt(""), null);
  assert.equal(T.posInt("soon"), null);
});

test("Settings doesn't touch the settings that version 2 removed", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "settings.js"), "utf8");
  assert.doesNotMatch(src, /\.seasons\b|blockTypes|\.overrides\b|dailyBasics|fallbackSeasonId|freestyleTimerSec|\.inbox\b/);
});
