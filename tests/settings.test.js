// Tests for the Settings screen's plain helpers: how slots and energy rules
// read in words, which fields a slot keeps, overlapping dates, keeping ids.
// The sample data here is made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, starter, NEEDS_STARTER } = require("./load");
const P = load(["js/dates.js", "js/seed.js", "js/store.js", "js/planner.js", "js/settings.js"]);
const T = P.screens.settings._pure;

function sample() {
  return {
    blockTypes: [
      { id: "lift", name: "Lifting", fill: "routine", minutes: null, low: { becomes: "walk", minutes: 20 }, high: { extras: ["One more set"] } },
      { id: "drills", name: "Drills", fill: "curriculum", minutes: 20, count: null, low: { minutes: 10, count: 2 }, high: { addMinutes: 10, addCount: 1 } },
      { id: "walk", name: "Walk", fill: "items", minutes: 30, items: [{ id: "w1", name: "Walk" }], low: {}, high: {} },
      { id: "cards", name: "Cards", fill: "freestyle", low: { label: "Quick round", count: 1, note: "Short." }, high: { addCount: -1 } }
    ],
    routines: [{ id: "r1", name: "Upper body", minutes: 45 }],
    curricula: [{ id: "c1", name: "Basics" }, { id: "c2", name: "Turns" }],
    seasons: [
      { id: "a", name: "Spring", mode: "dated", ranges: [{ start: "2030-03-01", end: "2030-05-31" }], week: { mon: [{ id: "s1", type: "lift", routineId: "r1" }] } },
      { id: "b", name: "Trip", mode: "manual", ranges: [], week: { mon: [{ id: "s2", type: "walk", alt: { type: "lift", routineId: "r1" } }] } },
      { id: "c", name: "Summer", mode: "dated", ranges: [{ start: "2030-05-15", end: "" }], week: {} },
      { id: "d", name: "Winter", mode: "dated", ranges: [{ start: "2030-12-01", end: "2031-01-10" }], week: {} }
    ]
  };
}

test("a slot reads in words, with minutes in the planner's order", () => {
  const d = sample();
  assert.deepEqual(T.slotText(d, { type: "lift", routineId: "r1" }), { name: "Lifting", detail: "Upper body · 45 min" });
  assert.deepEqual(T.slotText(d, { type: "lift", routineId: "r1", minutes: 30 }), { name: "Lifting", detail: "Upper body · 30 min" });
  assert.deepEqual(T.slotText(d, { type: "drills", curricula: ["c2", "c1"], count: 2, label: "Long drills" }),
    { name: "Long drills", detail: "Turns → Basics · 20 min · 2 items" });
  assert.deepEqual(T.slotText(d, { type: "drills", curricula: [] }), { name: "Drills", detail: "no curriculum picked · 20 min" });
  assert.equal(T.slotText(d, { type: "gone" }).name, "Deleted block type");
});

test("a slot keeps only the fields that matter for its block type", () => {
  const d = sample();
  assert.deepEqual(T.cleanSpec(d, { type: "walk", label: "  ", minutes: "", count: "3", routineId: "r1", curricula: ["c1"] }), { type: "walk" });
  assert.deepEqual(T.cleanSpec(d, { type: "drills", label: " Sunday drills ", minutes: "45", count: "4", curricula: ["c1"] }),
    { type: "drills", label: "Sunday drills", minutes: 45, count: 4, curricula: ["c1"] });
  assert.deepEqual(T.cleanSpec(d, { type: "lift", routineId: "r1", minutes: "0" }), { type: "lift", routineId: "r1" });
});

test("energy rules read in plain words", () => {
  const d = sample();
  const [lift, drills, walk, cards] = d.blockTypes;
  assert.equal(T.ruleText(d, lift, lift.low), "becomes Walk, 20 min");
  assert.equal(T.ruleText(d, lift, lift.high), "adds One more set (optional)");
  assert.equal(T.ruleText(d, drills, drills.low), "10 min, 2 items");
  assert.equal(T.ruleText(d, drills, drills.high), "+10 min, 1 more item");
  assert.equal(T.ruleText(d, walk, walk.low), "no change");
  assert.equal(T.ruleText(d, walk, undefined), "no change");
  assert.equal(T.ruleText(d, cards, cards.low), "called Quick round, 1 card, its own note");
  assert.equal(T.ruleText(d, cards, cards.high), "1 fewer card");
});

test("overlapping dates are flagged on the season lower in the list", () => {
  const d = sample();
  assert.deepEqual(T.findOverlaps(d), { c: "Spring", d: "Summer" });   // Summer is open-ended
  d.seasons[2].ranges[0].start = "2030-06-01";
  assert.deepEqual(T.findOverlaps(d), { d: "Summer" });   // open-ended runs into winter
  d.seasons[2].ranges[0].end = "2030-08-31";
  assert.deepEqual(T.findOverlaps(d), {});
});

test("editing a list of lines keeps the ids of lines that stayed", () => {
  const old = [{ id: "x1", name: "Stretch" }, { id: "x2", name: "Sleep" }];
  const out = T.keepIds(old, ["Sleep", "Water", "Stretch"], "it");
  assert.equal(out[0].id, "x2");
  assert.equal(out[2].id, "x1");
  assert.match(out[1].id, /^it-/);
  assert.equal(out[1].name, "Water");
});

test("template slots using a block type are counted, alternatives included", () => {
  const d = sample();
  assert.equal(T.slotsUsing(d, (s) => s.type === "lift"), 2);
  assert.equal(T.slotsUsing(d, (s) => s.type === "walk"), 1);
  assert.equal(T.slotsUsing(d, (s) => s.type === "cards"), 0);
});

test("the starter content reads without gaps", { skip: NEEDS_STARTER }, () => {
  const d = starter(P);
  d.blockTypes.forEach((bt) => {
    assert.equal(typeof T.ruleText(d, bt, bt.low), "string");
    assert.equal(typeof T.ruleText(d, bt, bt.high), "string");
  });
  d.seasons.forEach((s) => Object.values(s.week).forEach((slots) => slots.forEach((slot) => {
    const t = T.slotText(d, slot);
    assert.ok(t.name && t.name !== "Deleted block type", slot.id);
    assert.ok(!/no (routine|curriculum) picked/.test(t.detail), slot.id);
  })));
});
