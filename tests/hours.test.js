// Tests for hours: the Perspective tab's numbers, time logged by hand, the
// baselines and the Remember card. The sample data here is made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load");
const P = load();
const H = P.hours;

function sample() {
  return {
    schemaVersion: P.seed.SCHEMA_VERSION,
    meta: { createdAt: "2030-03-02" },
    settings: {},
    days: {},
    timeLog: [
      { id: "a", date: "2030-02-27", bucket: "dance", minutes: 90, sessionId: "s1" },    // last month
      { id: "b", date: "2030-03-03", bucket: "dance", minutes: 45 },
      { id: "c", date: "2030-03-04", bucket: "team", minutes: 120 },
      { id: "d", date: "2030-03-05", bucket: "conditioning", minutes: 30, sessionId: "s2" }
    ],
    perspective: { danceBaseline: 100, teamBaseline: 50, remember: "", breakdown: "" }
  };
}

test("dance is the baseline plus logged dance time; the buckets never mix", () => {
  const t = H.totals(sample(), "2030-03-10");
  assert.equal(t.dance, 100 + 135 / 60);
  assert.equal(t.danceMonth, 45 / 60);                // this month only
  assert.equal(t.danceLogged, 135 / 60);              // everything logged in Pocket
  assert.equal(t.team, 52);                           // baseline + logged team time
  assert.equal(t.conditioning, 0.5);                  // logged only: no baseline
  assert.equal(t.since, "2030-02-27");                // the earliest entry, if before Pocket started
  assert.equal(H.totals(sample(), "2030-04-01").danceMonth, 0);
});

test("hours read simply: whole numbers, one decimal, thousands", () => {
  assert.equal(H.fmt(102.25), "102.3");
  assert.equal(H.fmt(12), "12");
  assert.equal(H.fmt(1410), "1,410");
  assert.equal(H.fmt(0), "0");
});

test("time logged by hand needs a date, a bucket and some minutes", () => {
  const d = sample();
  const e = H.addEntry(d, { date: "2030-03-06", bucket: "team", minutes: "90" });
  assert.deepEqual([e.date, e.bucket, e.minutes, "sessionId" in e], ["2030-03-06", "team", 90, false]);
  assert.equal(H.addEntry(d, { date: "2030-03-06", bucket: "rest", minutes: 30 }), null);
  assert.equal(H.addEntry(d, { date: "", bucket: "dance", minutes: 30 }), null);
  assert.equal(H.addEntry(d, { date: "2030-03-06", bucket: "dance", minutes: 0 }), null);
  assert.equal(H.addEntry(d, { date: "2030-03-06", bucket: "dance", minutes: "" }), null);
  assert.equal(d.timeLog.length, 5);
});

test("recent entries: the last 10 logged by hand, newest first; only those can be deleted here", () => {
  const d = sample();
  for (let i = 1; i <= 12; i++) H.addEntry(d, { date: "2030-03-" + String(10 + i), bucket: "dance", minutes: i });
  const list = H.recent(d);
  assert.equal(list.length, 10);
  assert.equal(list[0].date, "2030-03-22");
  assert.ok(list.every((e) => !e.sessionId));
  assert.equal(H.removeEntry(d, list[0].id), true);
  assert.equal(H.removeEntry(d, "a"), false);         // a session's entry stays: untick the session instead
  assert.ok(d.timeLog.some((e) => e.id === "a"));
});

test("baselines can be changed; the Remember card keeps its line breaks", () => {
  const d = sample();
  H.setBaselines(d, { dance: "120", team: "" });
  assert.deepEqual([d.perspective.danceBaseline, d.perspective.teamBaseline], [120, 50]);
  H.setBaselines(d, { dance: -5, team: "abc" });
  assert.deepEqual([d.perspective.danceBaseline, d.perspective.teamBaseline], [0, 50]);
  H.setRemember(d, "First line.\r\n\r\nSecond line.\n\n");
  assert.equal(d.perspective.remember, "First line.\n\nSecond line.");
});

test("after the update, the starter's text fills in only what's still empty", () => {
  const d = sample();
  d.perspective.textPending = true;
  d.perspective.remember = "My own words";
  H.addStarterText(d, { perspective: { remember: "Starter words", breakdown: "Starter sums" } });
  assert.equal(d.perspective.remember, "My own words");
  assert.equal(d.perspective.breakdown, "Starter sums");
  assert.equal(d.perspective.textPending, undefined);
});
