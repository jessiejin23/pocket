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
  assert.equal(data.focuses.filter((f) => f.status === "active").length, 3);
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
    P.planner.setEnergy(d, "2027-01-11", "high");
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
  assert.ok(S.parseBackup("﻿" + JSON.stringify(S.get())).data.seasons.length);
});

test("reset goes back to the starter content", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  S.change((d) => { d.choreos = []; });
  S.reset(starterContent());
  assert.equal(S.get().choreos.length, 4);
});

test("the backup reminder appears after 30 days", { skip: NEEDS_STARTER }, () => {
  freshStorage();
  open();
  S.change((d) => { d.meta.createdAt = "2027-01-01"; d.settings.lastBackupAt = null; });
  assert.equal(S.backupDue("2027-01-31"), false);
  assert.equal(S.backupDue("2027-02-01"), true);
  S.change((d) => { d.settings.lastBackupAt = "2027-01-25"; });
  assert.equal(S.backupDue("2027-02-01"), false);
  assert.equal(S.backupDue("2027-02-25"), true);
});
