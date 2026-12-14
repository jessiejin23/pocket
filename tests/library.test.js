// Tests for the Library's bookkeeping: choreo ordering, exercise tags, and
// which routines use an exercise. Sample data here is made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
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

test("exercise tags: the standard ones first, then any others in use, sorted", () => {
  const data = { exercises: [{ id: "e1", tags: ["core", "zebra"] }, { id: "e2", tags: ["apple", "zebra"] }, { id: "e3" }] };
  assert.deepEqual(L._allTags(data), ["strength", "plyo/power", "stamina", "core", "mobility", "warm-up", "apple", "zebra"]);
});

test("an exercise knows which routines it's in", () => {
  const data = {
    routines: [
      { id: "r1", sections: [{ items: [{ exerciseId: "e1" }] }, { items: [{ exerciseId: "e2" }] }] },
      { id: "r2", sections: [{ items: [{ exerciseId: "e2" }] }] },
      { id: "r3" }
    ]
  };
  assert.deepEqual(L._routinesWith(data, "e1").map((r) => r.id), ["r1"]);
  assert.deepEqual(L._routinesWith(data, "e2").map((r) => r.id), ["r1", "r2"]);
  assert.deepEqual(L._routinesWith(data, "e9"), []);
});

test("the Library doesn't read data that version 2 removed", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "js", "library.js"), "utf8");
  assert.doesNotMatch(src, /conditioningBlock|\.inbox\b|\.seasons\b|blockTypes|\.overrides\b/);
  assert.doesNotMatch(src, /focuses/);   // focus tags are gone, so nothing here needs focuses
});

test("the starter content's exercises, tags and choreo lists line up", { skip: NEEDS_STARTER }, () => {
  const data = starter(P);
  const tags = L._allTags(data);
  assert.deepEqual(tags.slice(0, 6), ["strength", "plyo/power", "stamina", "core", "mobility", "warm-up"]);
  data.exercises.forEach((e) => (e.tags || []).forEach((t) => assert.ok(tags.includes(t))));
  data.exercises.forEach((e) => {
    const n = data.routines.filter((r) => r.sections.some((s) => s.items.some((it) => it.exerciseId === e.id))).length;
    assert.equal(L._routinesWith(data, e.id).length, n);
  });
  // Each list renumbers to 1..n without losing a choreo.
  const before = data.choreos.length;
  L._renumber(data);
  assert.equal(data.choreos.length, before);
  ["want", "drilling", "polished"].forEach((list) => {
    assert.deepEqual(L._listOf(data, list).map((c) => c.order), L._listOf(data, list).map((c, i) => i + 1));
  });
});
