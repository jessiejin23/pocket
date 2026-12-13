const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load");
const P = load();
const D = P.dates;

test("weeks start on Monday", () => {
  assert.equal(D.weekday("2027-01-11"), "mon");
  assert.equal(D.weekday("2027-01-17"), "sun");
  assert.equal(D.weekStart("2027-01-17"), "2027-01-11");
  assert.equal(D.weekStart("2027-01-11"), "2027-01-11");
  assert.deepEqual(D.weekDays("2027-01-13"), ["2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-16", "2027-01-17"]);
});

test("adding days crosses months, years and daylight saving", () => {
  assert.equal(D.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(D.addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(D.addDays("2027-03-13", 1), "2027-03-14");   // DST starts Mar 14, 2027 in North America
  assert.equal(D.addDays("2027-03-14", 1), "2027-03-15");
  assert.equal(D.diffDays("2027-03-02", "2027-03-12"), 10);
});

test("only real dates count as YYYY-MM-DD", () => {
  assert.ok(D.isYmd("2027-02-28"));
  assert.ok(!D.isYmd("2027-02-30"));
  assert.ok(!D.isYmd("2027-2-3"));
  assert.ok(D.inRange("2027-07-20", "2027-07-11", ""));
  assert.ok(!D.inRange("2027-07-10", "2027-07-11", ""));
});
