const test = require("node:test");
const assert = require("node:assert/strict");
const { load, fakeStorage, starterContent, NEEDS_STARTER } = require("./load");
const P = load();
const S = P.store;

function freshStorage(initial) {
  globalThis.localStorage = fakeStorage(initial);
  return globalThis.localStorage;
}

// Open Pocket in a fresh browser, as if the password had just been typed.
function open() {
  if (!S.load()) S.begin(starterContent(), "2027-01-01");
  return S.get();
}

test("a new browser has no data until the starter content is unlocked", () => {
  freshStorage();
  assert.equal(S.load(), false);
  assert.equal(S.get(), null);
});

test("first run loads the starter content and saves it", { skip: NEEDS_STARTER }, () => {
  const st = freshStorage();
  const data = open();
  assert.equal(S.isFirstRun(), true);
  assert.equal(data.schemaVersion, P.seed.SCHEMA_VERSION);
  assert.ok(P.planner.focusList(data).length >= 3);
  assert.equal(data.upgradeCheck, undefined);
  assert.deepEqual(data.reviews, starterContent().reviews);
  assert.ok(st.getItem("pocket"));
});

test("changes are saved and survive a reload", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  S.change((d) => { d.settings.aboutMe = "Changed"; });
  assert.equal(S.load(), true);
  assert.equal(S.get().settings.aboutMe, "Changed");
  assert.equal(S.isFirstRun(), false);
});

test("unreadable saved data is kept aside, never thrown away", () => {
  const st = freshStorage({ pocket: "{not json" });
  assert.equal(S.load(), false);       // the password screen then opens the starter content
  assert.match(S.problem(), /couldn't read/);
  const kept = [...st._map.keys()].find((k) => k.startsWith("pocket-unreadable-"));
  assert.ok(kept);
  assert.equal(st.getItem(kept), "{not json");
});

test("migrations upgrade old data one version at a time", () => {
  const steps = {
    1: (d) => { d.added1 = true; return d; },
    2: (d) => { d.added2 = d.added1 && true; return d; }
  };
  const orig = P.seed.SCHEMA_VERSION;
  P.seed.SCHEMA_VERSION = 3;
  try {
    const out = S.migrate({ schemaVersion: 1 }, steps);
    assert.equal(out.schemaVersion, 3);
    assert.equal(out.added2, true);
    assert.throws(() => S.migrate({ schemaVersion: 1 }, { 1: steps[1] }), /no way to upgrade data from version 2/i);
    assert.throws(() => S.migrate({ schemaVersion: 4 }, steps), /newer version/);
  } finally {
    P.seed.SCHEMA_VERSION = orig;
  }
  assert.equal(S.migrate({ schemaVersion: orig }).schemaVersion, orig);
});

test("a backup round-trips exactly, and records when it was made", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  S.change((d) => {
    P.planner.addSession(d, "2027-01-11", "rest");
    P.planner.setLog(d, "2027-01-11", "a-1", "32 kg");
  });
  const file = S.backupFile("2027-01-20");
  assert.equal(file.filename, "pocket-backup-2027-01-20.json");
  assert.equal(S.get().settings.lastBackupAt, "2027-01-20");
  const parsed = S.parseBackup(file.text);
  assert.deepEqual(parsed.data, JSON.parse(JSON.stringify(S.get())));
  assert.equal(parsed.summary.daysLogged, 1);
  assert.equal(parsed.summary.firstDay, "2027-01-11");
  assert.equal(parsed.summary.counts.focuses, 6);
  assert.equal(parsed.summary.counts.choreos, 4);
});

test("restore replaces everything; a bad file changes nothing", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  const backup = S.backupFile("2027-01-20").text;
  S.change((d) => { d.settings.aboutMe = "After the backup"; });
  assert.throws(() => S.parseBackup("hello"), /isn't a Pocket backup/);
  assert.throws(() => S.parseBackup('{"app":"pocket","data":{"x":1}}'), /missing the parts/);
  assert.equal(S.get().settings.aboutMe, "After the backup");
  S.restore(S.parseBackup(backup).data);
  assert.notEqual(S.get().settings.aboutMe, "After the backup");
  S.load();
  assert.notEqual(S.get().settings.aboutMe, "After the backup");    // saved, not just in memory
  // A bare data file (no wrapper) and a byte-order mark are both fine.
  assert.ok(S.parseBackup("﻿" + JSON.stringify(S.get())).data.focuses.length);
});

test("reset goes back to the starter content", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  S.change((d) => { d.choreos = []; });
  S.reset(starterContent());
  assert.equal(S.get().choreos.length, 4);
});

test("the backup reminder comes after more than a week", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  S.change((d) => { d.meta.createdAt = "2027-01-01"; d.settings.lastBackupAt = null; });
  assert.equal(S.backupDue("2027-01-08"), false);
  assert.equal(S.backupDue("2027-01-09"), true);
  S.change((d) => { d.settings.lastBackupAt = "2027-01-25"; });
  assert.equal(S.backupDue("2027-02-01"), false);
  assert.equal(S.backupDue("2027-02-02"), true);
});

// ---------- the update to version 2 ----------

// A made-up version 1 save: seasons, energy, daily basics, the old focus format…
function v1Data() {
  return {
    schemaVersion: 1,
    meta: { createdAt: "2030-01-01" },
    settings: { aboutMe: "Me", dailyBasics: { on: true, items: [{ id: "db1", name: "Stretch" }] }, freestyleTimerSec: 200,
      reviewIntervalWeeks: 8, reviewPrompt: "My own prompt {activeFocuses}", fallbackSeasonId: "s1", lastBackupAt: null },
    blockTypes: [
      { id: "conditioning", name: "Conditioning", fill: "routine", low: { becomes: "mobility" } },
      { id: "class", name: "Class", fill: "items", items: [{ id: "class-1", name: "Take class" }] },
      { id: "mobility", name: "Mobility + stretch", fill: "items", items: [] },
      { id: "mine", name: "Swim", fill: "items", items: [] }
    ],
    seasons: [
      { id: "s1", name: "Usual", mode: "dated", ranges: [{ start: "2030-01-01", end: "" }],
        week: { mon: [{ id: "s1-mon", type: "conditioning", routineId: "r2" }, { id: "s1-mon-2", type: "class" }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } }
    ],
    overrides: [],
    routines: [{ id: "r1", name: "A", sections: [] }, { id: "r2", name: "B", sections: [] }],
    conditioningBlock: { name: "Block 1", start: "2030-01-01", weeks: 6, routineIds: ["r1"] },
    inbox: [{ id: "i1", title: "A reel" }],
    focuses: [
      { id: "f-deck", status: "onDeck", order: 1, title: "Deck one", why: "Seen often.", rootCause: "", cue: "c", drills: ["d"], tags: ["t"] },
      { id: "f-old", status: "archived", order: 1, title: "Old one", why: "Done.", rootCause: "" },
      { id: "f-a2", status: "active", order: 2, title: "Second", why: "Looks stiff.", rootCause: "Tight hips.", severity: "high", trend: "new" },
      { id: "f-a1", status: "active", order: 1, title: "First", why: "", rootCause: "Weak core." }
    ],
    strengths: [{ id: "st1", title: "Memory", evidence: "" }],
    reviews: [{ id: "rv1", date: "2030-01-05", summary: "S", parsed: { summary: "S", focuses: [{ title: "First", status: "active", why: "W", rootCause: "R", drills: ["x"] }] } }],
    days: {
      // Monday: a template day, low energy, ticks, a daily-basics tick and a one-off block.
      "2030-01-07": { energy: "low", done: { "s1-mon-2|class-1": true, "basics|db1": true }, logs: { "x": "5 kg" },
        added: [{ id: "b-extra", type: "mine" }], removed: { "s1-mon": true } },
      // Tuesday: only an energy setting, nothing done — dropped.
      "2030-01-08": { energy: "high" },
      // A future day with a block moved there, and a template slot it shouldn't grow.
      "2030-01-14": { done: {}, added: [{ id: "b-moved", type: "conditioning", routineId: "r1", movedFrom: "2030-01-07", movedKey: "s1-mon" }] }
    }
  };
}

test("version 1 data becomes version 2: planned sessions, two-field focuses, no seasons", () => {
  const d = S._toV2(v1Data(), "2030-01-10");
  ["blockTypes", "seasons", "overrides", "conditioningBlock", "inbox"].forEach((k) => assert.equal(d[k], undefined, k));
  assert.equal(d.settings.dailyBasics, undefined);
  assert.equal(d.settings.fallbackSeasonId, undefined);
  assert.equal(d.settings.freestyleTimerSec, 200);
  assert.equal(d.settings.reviewPrompt, "My own prompt {activeFocuses}");      // a changed prompt is kept

  // Active first (in order), then on deck, then past ones; why + root cause merged.
  assert.deepEqual(d.focuses.map((f) => f.title), ["First", "Second", "Deck one", "Old one"]);
  assert.deepEqual(d.focuses.map((f) => f.archived), [false, false, false, true]);
  assert.deepEqual(Object.keys(d.focuses[1]).sort(), ["archived", "id", "title", "why"]);
  assert.equal(d.focuses[0].why, "Weak core.");
  assert.equal(d.focuses[1].why, "Looks stiff.\nTight hips.");
  assert.deepEqual(d.reviews[0].parsed.focuses, [{ priority: 1, title: "First", why: "W\nR" }]);

  // Monday keeps what it showed (the skipped slot stays gone); the old custom type becomes Class.
  assert.deepEqual(d.days["2030-01-07"].sessions.map((s) => s.type), ["class", "class"]);
  assert.deepEqual(d.days["2030-01-07"].done, { "s1-mon-2|class-1": true });
  assert.equal(d.days["2030-01-07"].energy, undefined);
  assert.equal(d.days["2030-01-08"], undefined);
  // The future day keeps only the block that was moved there.
  assert.deepEqual(d.days["2030-01-14"].sessions, [{ id: "b-moved", type: "conditioning", routineId: "r1" }]);
  // The old wording waits in upgradeCheck for upgrade.js.
  assert.deepEqual(d.upgradeCheck.map((c) => c.kind + ":" + c.id), ["focus:f-a1", "focus:f-a2", "focus:f-deck", "focus:f-old", "strength:st1"]);
});

test("low energy that swapped a block for another is kept as the swapped block", () => {
  const v = v1Data();
  v.days["2030-01-07"].removed = {};
  const d = S._toV2(v, "2030-01-10");
  assert.deepEqual(d.days["2030-01-07"].sessions.map((s) => s.type), ["rest", "class", "class"]);
});

test("loading version 1 data from the browser upgrades and saves it", () => {
  const st = freshStorage({ pocket: JSON.stringify(v1Data()) });
  assert.equal(S.load(), true);
  assert.equal(S.get().schemaVersion, P.seed.SCHEMA_VERSION);
  assert.equal(JSON.parse(st.getItem("pocket")).schemaVersion, P.seed.SCHEMA_VERSION);
  // An old backup file restores too.
  const parsed = S.parseBackup(JSON.stringify({ app: "pocket", data: v1Data() }));
  assert.equal(parsed.data.schemaVersion, P.seed.SCHEMA_VERSION);

  assert.equal(parsed.summary.counts.focuses, 3);
});

test("version 2 data becomes version 3: done sessions stay done and their time is logged", () => {
  const d = S._toV3(S._toV2(v1Data(), "2030-01-10"));
  const day = P.planner.planDay(d, "2030-01-07");
  // The class whose one item was ticked counted as done; now its checkbox is ticked.
  assert.deepEqual(day.blocks.map((b) => b.done), [true, false]);
  assert.deepEqual(d.days["2030-01-07"].blockDone, { "s1-mon-2": true });
  assert.deepEqual(d.timeLog.map((e) => [e.date, e.bucket, e.minutes, e.sessionId]), [["2030-01-07", "dance", 90, "s1-mon-2"]]);
  // Baselines are set; the personal text waits for the password (app.js).
  assert.equal(d.perspective.remember, "");
  assert.equal(d.perspective.textPending, true);
  assert.ok(d.perspective.danceBaseline > 0 && d.perspective.teamBaseline > 0);
  // Already version 3 data keeps its own.
  const again = S._toV3({ days: {}, timeLog: [{ id: "t1", date: "2030-01-01", bucket: "team", minutes: 60 }], perspective: { danceBaseline: 7, teamBaseline: 8, remember: "Mine" } });
  assert.equal(again.perspective.remember, "Mine");
  assert.equal(again.timeLog.length, 1);
});

test("a backup keeps the time log and the baselines", () => {
  const d = S._toV3(S._toV2(v1Data(), "2030-01-10"));
  d.schemaVersion = P.seed.SCHEMA_VERSION;
  P.hours.addEntry(d, { date: "2030-01-09", bucket: "team", minutes: 120 });
  P.hours.setBaselines(d, { dance: 12, team: 34 });
  S._setData(d);
  const back = S.parseBackup(S.backupFile("2030-01-10").text);
  assert.deepEqual(back.data.timeLog, d.timeLog);
  assert.deepEqual(back.data.perspective, d.perspective);
  assert.equal(back.summary.counts.timeEntries, 2);
});

test("version 3 data becomes version 4: the first baselines are corrected, changed ones kept", () => {
  const first = S._toV4({ perspective: { danceBaseline: 480, teamBaseline: 930, remember: "R", breakdown: "Old sums" } });
  assert.deepEqual([first.perspective.danceBaseline, first.perspective.teamBaseline], [615, 1060]);
  // The breakdown waits in upgradeCheck for upgrade.js, which swaps it if it's the old starter text.
  assert.deepEqual(first.upgradeCheck, [{ kind: "perspective", id: "breakdown", text: "Old sums" }]);
  assert.equal(first.perspective.remember, "R");
  const mine = S._toV4({ perspective: { danceBaseline: 500, teamBaseline: 930, breakdown: "" } });
  assert.deepEqual([mine.perspective.danceBaseline, mine.perspective.teamBaseline], [500, 1060]);
  assert.equal(mine.upgradeCheck, undefined);                  // nothing to swap: the password screen brings it
  // Straight from version 2, the baselines are the corrected ones already.
  const v2 = S._toV2(v1Data(), "2030-01-10");
  v2.schemaVersion = 2;
  const d = S.migrate(v2);
  assert.deepEqual([d.perspective.danceBaseline, d.perspective.teamBaseline], [615, 1060]);
});

test("version 4 data becomes version 5: done sessions' time follows the 15-minute usual lengths", () => {
  const d = {
    routines: [{ id: "r1", name: "Legs", minutes: 50, sections: [] }], curricula: [], choreos: [], freestyle: [], settings: {},
    days: { "2030-01-07": {
      sessions: [{ id: "a", type: "foundations" }, { id: "b", type: "conditioning", routineId: "r1" }, { id: "c", type: "class", minutes: 40 }, { id: "e", type: "choreo" }],
      blockDone: { a: true, b: true, c: true } } },
    timeLog: [
      { id: "t1", date: "2030-01-07", bucket: "dance", minutes: 20, sessionId: "a" },
      { id: "t2", date: "2030-01-07", bucket: "conditioning", minutes: 50, sessionId: "b" },
      { id: "t3", date: "2030-01-07", bucket: "dance", minutes: 40, sessionId: "c" },
      { id: "t4", date: "2030-01-06", bucket: "team", minutes: 100 }
    ]
  };
  S._toV5(d);
  assert.deepEqual(d.timeLog.map((e) => [e.id, e.minutes]), [["t1", 15], ["t2", 45], ["t3", 40], ["t4", 100]]);   // a time you picked, and one logged by hand, stay
});
