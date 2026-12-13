// Tests for the Library's bookkeeping: choreo ordering, the training block's
// dates, and "where is this used" lines. Sample data here is made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, starter, NEEDS_STARTER } = require("./load");
const P = load(["js/dates.js", "js/seed.js", "js/store.js", "js/planner.js", "js/library.js"]);
const L = P.screens.library;

function board() {
  return {
    choreos: [
      { id: "a", list: "drilling", order: 1 },
      { id: "b", list: "drilling", order: 2 },
      { id: "c", list: "drilling", order: 3 },
      { id: "w", list: "want", order: 5 },
      { id: "p", list: "polished", order: 9 }
    ]
  };
}
const ids = (data, list) => L._listOf(data, list).map((c) => c.id);

test("moving a choreo to another list puts it at the bottom and renumbers both lists", () => {
  const d = board();
  L._moveChoreo(d, "a", "polished", null);
  assert.deepEqual(ids(d, "drilling"), ["b", "c"]);
  assert.deepEqual(ids(d, "polished"), ["p", "a"]);
  assert.deepEqual(d.choreos.filter((c) => c.list === "drilling").map((c) => c.order).sort(), [1, 2]);
  assert.equal(d.choreos.find((c) => c.id === "w").order, 1);
});

test("dropping a choreo before another one puts it in that spot", () => {
  const d = board();
  L._moveChoreo(d, "w", "drilling", "b");
  assert.deepEqual(ids(d, "drilling"), ["a", "w", "b", "c"]);
  L._moveChoreo(d, "c", "drilling", "a");          // within the same list
  assert.deepEqual(ids(d, "drilling"), ["c", "a", "w", "b"]);
  assert.deepEqual(ids(d, "want"), []);
});

test("move up and down stop at the ends", () => {
  const d = board();
  L._shiftChoreo(d, "a", -1);
  assert.deepEqual(ids(d, "drilling"), ["a", "b", "c"]);
  L._shiftChoreo(d, "a", 1);
  assert.deepEqual(ids(d, "drilling"), ["b", "a", "c"]);
  L._shiftChoreo(d, "c", 1);
  assert.deepEqual(ids(d, "drilling"), ["b", "a", "c"]);
});

test("the training block knows its week and when it's done", () => {
  const cb = { start: "2027-03-01", weeks: 6 };
  assert.equal(L._blockInfo(cb, "2027-03-01").week, 1);
  assert.equal(L._blockInfo(cb, "2027-03-08").week, 2);
  assert.equal(L._blockInfo(cb, "2027-04-11").end, "2027-04-11");
  assert.equal(L._blockInfo(cb, "2027-04-11").ended, false);
  assert.equal(L._blockInfo(cb, "2027-04-12").ended, true);
  assert.equal(L._blockInfo(cb, "2027-02-27").before, true);
  assert.equal(L._nextName("Block 1"), "Block 2");
  assert.equal(L._nextName("Spring block 9"), "Spring block 10");
  assert.equal(L._nextName("Summer"), "Next block");
});

test("usage lines name the days and seasons, alternatives included", () => {
  const data = {
    seasons: [
      { name: "Term", week: { mon: [{ type: "x", routineId: "r1" }], tue: [], wed: [{ type: "y", alt: { type: "x", routineId: "r1" } }] } },
      { name: "Away", week: { mon: [{ routineId: "r1" }], tue: [{ routineId: "r1" }], wed: [{ routineId: "r1" }], thu: [{ routineId: "r1" }], fri: [{ routineId: "r1" }], sat: [{ routineId: "r1" }], sun: [{ routineId: "r1" }] } },
      { name: "Off", week: {} }
    ]
  };
  assert.deepEqual(L._usage(data, (s) => s.routineId === "r1"), ["on Mon, Wed in Term", "every day in Away"]);
  assert.deepEqual(L._usage(data, (s) => s.routineId === "nope"), []);
});

test("every routine and curriculum in the starter content is found in a template", { skip: NEEDS_STARTER }, () => {
  const data = starter(P);
  const inTemplates = new Set();
  data.seasons.forEach((s) => Object.values(s.week || {}).forEach((slots) => slots.forEach((slot) => {
    [slot, slot.alt].filter(Boolean).forEach((x) => { if (x.routineId) inTemplates.add(x.routineId); (x.curricula || []).forEach((c) => inTemplates.add(c)); });
  })));
  data.routines.forEach((r) => assert.equal(L._usage(data, (s) => s.routineId === r.id).length > 0, inTemplates.has(r.id), r.id));
  data.curricula.forEach((c) => assert.equal(L._usage(data, (s) => (s.curricula || []).includes(c.id)).length > 0, inTemplates.has(c.id), c.id));
  // Standard tags come first, then any others in use.
  const tags = L._allTags(data);
  assert.deepEqual(tags.slice(0, 6), ["strength", "plyo/power", "stamina", "core", "mobility", "warm-up"]);
  data.exercises.forEach((e) => (e.tags || []).forEach((t) => assert.ok(tags.includes(t))));
  data.exercises.forEach((e) => {
    const n = data.routines.filter((r) => r.sections.some((s) => s.items.some((it) => it.exerciseId === e.id))).length;
    assert.equal(L._routinesWith(data, e.id).length, n);
  });
});
