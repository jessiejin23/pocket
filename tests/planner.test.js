// Tests for the planner: sessions you plan by hand, filled with items.
// The sample data here is made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load");
const P = load();
const D = P.dates;
const PL = P.planner;

const MON = "2030-03-04";           // a Monday
const day = (n) => D.addDays(MON, n);

function sample() {
  return {
    schemaVersion: 2,
    meta: { createdAt: "2030-01-01" },
    settings: { freestyleTimerSec: 180 },
    exercises: [{ id: "e1", name: "Squat" }, { id: "e2", name: "Plank" }, { id: "e3", name: "Jog" }],
    routines: [
      { id: "r1", name: "Legs", minutes: 40, sections: [
        { id: "warm", name: "Warm-up", oneTick: true, items: [{ id: "w1", exerciseId: "e3", dose: "5 min" }] },
        { id: "main", name: "Main", rounds: 3, items: [{ id: "r1-a", exerciseId: "e1", dose: "3 × 8" }, { id: "r1-b", exerciseId: "e2", dose: "30s" }] }
      ] },
      { id: "r2", name: "Core", minutes: 20, sections: [{ id: "c", name: "Core", items: [{ id: "r2-a", exerciseId: "e2", dose: "45s" }] }] }
    ],
    curricula: [
      { id: "c1", name: "Basics", items: [
        { id: "b1", name: "Bounce", state: "learning" }, { id: "b2", name: "Rock", state: "new" },
        { id: "b3", name: "Step", state: "solid" }, { id: "b4", name: "Slide", state: "new" }, { id: "b5", name: "Kick", state: "new" }
      ] },
      { id: "c2", name: "Turns", items: [{ id: "t1", name: "Pivot", state: "new" }] }
    ],
    freestyle: [
      { id: "f1", title: "Slow", how: "Very slowly." }, { id: "f2", title: "Levels", how: "Change level." },
      { id: "f3", title: "Old", archived: true }
    ],
    choreos: [
      { id: "k2", list: "drilling", order: 2, choreographer: "B", song: "Two", notes: ["Fix the end"] },
      { id: "k1", list: "drilling", order: 1, choreographer: "A", song: "One", notes: ["Clean the arms", "Hit the pause"] },
      { id: "k3", list: "want", order: 1, choreographer: "C", song: "Three", notes: [] }
    ],
    focuses: [
      { id: "fa", title: "First", why: "", archived: false },
      { id: "fx", title: "Gone", why: "", archived: true },
      { id: "fb", title: "Second", why: "", archived: false }
    ],
    days: {}
  };
}

const plan = (data, date) => PL.planDay(data, date);
const only = (data, date) => plan(data, date).blocks[0];

test("six built-in session types; Rest isn't a training session", () => {
  assert.deepEqual(PL.TYPES.map((t) => t.name), ["Conditioning", "Foundations", "Choreo drill", "Freestyle", "Class", "Rest"]);
  assert.equal(PL.typeOf("rest").session, false);
  assert.equal(PL.typeOf("energy"), null);
});

test("a day shows exactly the sessions you planned, in order; nothing planned is empty", () => {
  const d = sample();
  assert.deepEqual(plan(d, MON).blocks, []);
  PL.addSession(d, MON, "class");
  PL.addSession(d, MON, "rest");
  assert.deepEqual(plan(d, MON).blocks.map((b) => b.name), ["Class", "Rest"]);
  assert.equal(PL.addSession(d, MON, "nonsense"), null);
});

test("Conditioning starts on your first routine and can switch to another", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "conditioning");
  assert.equal(s.routineId, "r1");
  let b = only(d, MON);
  assert.equal(b.detail, "Legs");
  assert.equal(b.minutes, 45);                                     // its 40 minutes, to the nearest 15
  assert.deepEqual(b.items.map((i) => i.name), ["Warm-up", "Squat", "Plank"]);
  PL.setSession(d, MON, s.id, { routineId: "r2" });
  b = only(d, MON);
  assert.equal(b.detail, "Core");
  assert.deepEqual(b.items.map((i) => i.name), ["Plank"]);
  // A deleted routine falls back to the first one.
  d.routines = d.routines.filter((r) => r.id !== "r2");
  assert.equal(only(d, MON).detail, "Legs");
});

test("Foundations suggests 3 items that aren't solid, and rotates to the next curriculum", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "foundations");
  let b = only(d, MON);
  assert.equal(b.detail, "Basics");
  assert.deepEqual(b.items.map((i) => i.name), ["Bounce", "Rock", "Slide"]);
  PL.toggleItem(d, MON, b, "b1");
  PL.addSession(d, day(2), "foundations");
  assert.equal(only(d, day(2)).detail, "Turns");
  // Choose a style by hand; swap an item out.
  PL.setPick(d, MON, s.id, { curriculumId: "c1" });
  PL.swapItem(d, MON, s.id, "b2");
  b = only(d, MON);
  assert.deepEqual(b.items.map((i) => i.name), ["Bounce", "Slide", "Kick"]);
});

test("Choreo drill uses the top of Drilling, or the one you pick", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "choreo");
  let b = only(d, MON);
  assert.equal(b.detail, "A: One");
  assert.deepEqual(b.items.map((i) => i.name), ["Clean the arms", "Hit the pause"]);
  assert.deepEqual(b.choices.map((c) => c.id), ["k1", "k2"]);
  PL.setPick(d, MON, s.id, { choreoId: "k2" });
  assert.equal(only(d, MON).detail, "B: Two");
  d.choreos = [];
  assert.match(only(d, MON).empty, /Nothing drilling/);
});

test("Freestyle draws a card for the day (the same card all day) and draws again on request", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "freestyle");
  const first = only(d, MON).items[0].key;
  assert.equal(only(d, MON).items[0].key, first);
  assert.notEqual(first, "f3");                       // archived cards stay out
  assert.equal(only(d, MON).timerSec, 180);
  PL.drawAgain(d, MON, s.id);
  assert.notEqual(only(d, MON).items[0].key, first);
});

test("a session is done when its checkbox is ticked; ticking its last item ticks it too", () => {
  const d = sample();
  PL.addSession(d, MON, "rest");
  let b = only(d, MON);
  assert.equal(b.total, 3);
  b.items.slice(0, 2).forEach((it) => PL.toggleItem(d, MON, only(d, MON), it.key));
  assert.equal(only(d, MON).done, false);                         // two of three ticked: not done
  PL.toggleItem(d, MON, only(d, MON), b.items[2].key);
  assert.equal(only(d, MON).done, true);
  PL.toggleItem(d, MON, only(d, MON), b.items[0].key);            // unticking an item later leaves it done
  assert.equal(only(d, MON).done, true);
  PL.setBlockDone(d, MON, only(d, MON), false);                   // the checkbox is what decides
  assert.equal(only(d, MON).done, false);
  PL.addSession(d, day(1), "class");
  PL.setBlockDone(d, day(1), only(d, day(1)), true);
  assert.equal(only(d, day(1)).done, true);
});

test("marking a session done logs its minutes to its bucket; unmarking takes them off", () => {
  const d = sample();
  const cls = PL.addSession(d, MON, "class");
  const con = PL.addSession(d, MON, "conditioning");              // follows its routine: 40 minutes → 45
  const fs = PL.addSession(d, MON, "freestyle");
  PL.addSession(d, MON, "rest");
  const blocks = () => PL.planDay(d, MON).blocks;
  blocks().forEach((b) => PL.setBlockDone(d, MON, b, true));
  const log = () => d.timeLog.map((e) => [e.date, e.bucket, e.minutes, e.sessionId]);
  assert.deepEqual(log(), [[MON, "dance", 90, cls.id], [MON, "conditioning", 45, con.id], [MON, "dance", 15, fs.id]]);  // Rest: nothing
  PL.setBlockDone(d, MON, blocks()[0], false);
  assert.deepEqual(log().map((e) => e[3]), [con.id, fs.id]);
  PL.setBlockDone(d, MON, blocks()[0], true);
  PL.setBlockDone(d, MON, blocks()[0], true);                     // twice is still one entry
  assert.equal(d.timeLog.filter((e) => e.sessionId === cls.id).length, 1);
  PL.setSession(d, MON, cls.id, { minutes: 60 });                 // a new length follows into the log
  assert.equal(d.timeLog.filter((e) => e.sessionId === cls.id)[0].minutes, 60);
  PL.setSession(d, MON, fs.id, { minutes: 0 });                   // no minutes, nothing logged
  assert.equal(d.timeLog.some((e) => e.sessionId === fs.id), false);
  PL.removeSession(d, MON, con.id);                               // removing it takes its time too
  assert.equal(d.timeLog.some((e) => e.sessionId === con.id), false);
  PL.moveSession(d, MON, cls.id, day(1));                         // moved: it arrives not done
  assert.deepEqual(d.timeLog, []);
});

test("removing an item hides it for that day only, and it can come back", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "rest");
  PL.removeItem(d, MON, s.id, "rest-2");
  assert.equal(only(d, MON).total, 2);
  assert.equal(only(d, MON).hiddenItems, 1);
  PL.restoreItems(d, MON, s.id);
  assert.equal(only(d, MON).total, 3);
});

test("removing a session takes what was ticked in it too", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "rest");
  PL.toggleItem(d, MON, only(d, MON), "rest-1");
  PL.removeSession(d, MON, s.id);
  assert.deepEqual(plan(d, MON).blocks, []);
  assert.equal(d.days[MON], undefined);
});

test("moving a session takes it to the other day, fresh", () => {
  const d = sample();
  const s = PL.addSession(d, MON, "conditioning", { routineId: "r2" });
  PL.toggleItem(d, MON, only(d, MON), "r2-a");
  const moved = PL.moveSession(d, MON, s.id, day(3));
  assert.notEqual(moved.id, s.id);
  assert.deepEqual(plan(d, MON).blocks, []);
  const b = only(d, day(3));
  assert.equal(b.detail, "Core");
  assert.equal(b.doneCount, 0);
  assert.equal(PL.moveSession(d, day(3), moved.id, day(3)), null);
});

test("Copy last week repeats the week before, on the same weekdays, from a given day on", () => {
  const d = sample();
  PL.addSession(d, day(-7), "conditioning", { routineId: "r2" });   // last Monday
  PL.addSession(d, day(-5), "choreo");                               // last Wednesday
  PL.addSession(d, day(-1), "rest");                                 // last Sunday
  assert.equal(PL.copyLastWeek(d, day(2), day(2)), 2);               // from Wednesday on
  assert.deepEqual(plan(d, MON).blocks, []);
  assert.deepEqual(plan(d, day(2)).blocks.map((b) => b.name), ["Choreo drill"]);
  assert.deepEqual(plan(d, day(6)).blocks.map((b) => b.name), ["Rest"]);
  assert.notEqual(d.days[day(2)].sessions[0].id, d.days[day(-5)].sessions[0].id);
  assert.equal(PL.copyLastWeek(d, day(9)), 2);                        // next week: all seven days
  assert.deepEqual(plan(d, day(9)).blocks.map((b) => b.name), ["Choreo drill"]);
  assert.equal(PL.copyLastWeek(d, MON), 3);                           // this week again, every day
  assert.equal(only(d, MON).detail, "Core");
});

test("a class can have a name and a length; it's an hour and a half unless you say otherwise", () => {
  const d = sample();
  PL.addSession(d, MON, "class");
  assert.equal(only(d, MON).detail, "");
  assert.equal(only(d, MON).minutes, 90);
  const s = PL.addSession(d, day(1), "class", { title: "  Jazz funk  ", minutes: 60 });
  assert.equal(s.title, "Jazz funk");
  let b = only(d, day(1));
  assert.equal(b.name, "Class");
  assert.equal(b.detail, "Jazz funk");
  assert.equal(b.minutes, 60);
  PL.setSession(d, day(1), s.id, { title: "", minutes: 0 });      // no name, no set time
  b = only(d, day(1));
  assert.equal(b.detail, "");
  assert.equal(b.minutes, null);
  assert.equal("title" in s, false);
  PL.setSession(d, day(1), s.id, { minutes: undefined });         // back to the usual 1.5 hours
  assert.equal(only(d, day(1)).minutes, 90);
  assert.equal(PL.defaultMinutes(d, "class"), 90);
});

test("any session can be set to a length; Conditioning follows its routine until you do", () => {
  const d = sample();
  const c = PL.addSession(d, MON, "conditioning");
  assert.equal(PL.defaultMinutes(d, "conditioning", c.routineId), 45);   // 40, to the nearest 15
  PL.setSession(d, MON, c.id, { routineId: "r2" });
  assert.equal(only(d, MON).minutes, 15);                         // follows the routine: 20 → 15
  PL.setSession(d, MON, c.id, { minutes: "35" });
  assert.equal(only(d, MON).minutes, 35);
  PL.setSession(d, MON, c.id, { routineId: "r1" });
  assert.equal(only(d, MON).minutes, 35);                         // yours stays
  PL.addSession(d, day(1), "choreo", { minutes: 45 });
  assert.equal(only(d, day(1)).minutes, 45);
  PL.addSession(d, day(2), "freestyle", { minutes: 25 });
  assert.equal(only(d, day(2)).minutes, 25);
  assert.equal(PL.defaultMinutes(d, "freestyle"), 15);
  d.routines[0].minutes = null;                                   // a routine that doesn't say: 45 minutes
  assert.equal(PL.defaultMinutes(d, "conditioning", "r1"), 45);
  PL.addSession(d, day(3), "foundations", { minutes: 9999 });
  assert.equal(only(d, day(3)).minutes, 600);                     // kept sensible
  PL.addSession(d, day(4), "rest", { minutes: 30 });
  assert.equal(only(d, day(4)).minutes, null);                    // Rest has no length
  assert.equal(PL.defaultMinutes(d, "rest"), null);
});

test("every session but Rest can have a name, shown in place of what fills it", () => {
  const d = sample();
  PL.addSession(d, MON, "conditioning", { title: "Leg day" });
  PL.addSession(d, MON, "foundations", { title: "Grooves" });
  PL.addSession(d, MON, "choreo", { title: "Friday piece" });
  PL.addSession(d, MON, "freestyle", { title: "Warm-up jam" });
  const r = PL.addSession(d, MON, "rest", { title: "Lazy day" });
  const blocks = plan(d, MON).blocks;
  assert.deepEqual(blocks.map((b) => b.detail), ["Leg day", "Grooves", "Friday piece", "Warm-up jam", ""]);
  assert.deepEqual(blocks.map((b) => b.title), ["Leg day", "Grooves", "Friday piece", "Warm-up jam", ""]);
  assert.equal("title" in r, false);                              // Rest takes no name
  assert.deepEqual(blocks[0].items.map((i) => i.name), ["Warm-up", "Squat", "Plank"]);   // still filled as before
  const c = d.days[MON].sessions[0];
  PL.setSession(d, MON, c.id, { title: "" });
  assert.equal(only(d, MON).detail, "Legs");                      // back to the routine's name
  PL.setSession(d, MON, r.id, { title: "Still lazy" });
  assert.equal("title" in r, false);
});

test("a session's name and length go with it when moved or copied", () => {
  const d = sample();
  const s = PL.addSession(d, day(-7), "class", { title: "House", minutes: 75 });
  PL.copyLastWeek(d, MON);
  assert.equal(only(d, MON).detail, "House");
  assert.equal(only(d, MON).minutes, 75);
  PL.moveSession(d, day(-7), s.id, day(-6));
  assert.equal(only(d, day(-6)).detail, "House");
  assert.equal(only(d, day(-6)).minutes, 75);
});

test("the week line counts training sessions, not Rest", () => {
  const d = sample();
  PL.addSession(d, MON, "class");
  PL.addSession(d, day(1), "rest");
  PL.addSession(d, day(6), "freestyle");
  PL.setBlockDone(d, MON, only(d, MON), true);
  assert.deepEqual(PL.weekSummary(d, day(3)), { planned: 2, done: 1 });
  assert.deepEqual(PL.weekSummary(d, day(7)), { planned: 0, done: 0 });
});

test("focuses come in priority order, without archived ones", () => {
  assert.deepEqual(PL.focusList(sample()).map((f) => f.title), ["First", "Second"]);
});

test("weight notes show up as last time's value on a later day", () => {
  const d = sample();
  PL.addSession(d, MON, "conditioning");
  PL.setLog(d, MON, "r1-a", "40 kg");
  PL.addSession(d, day(2), "conditioning");
  const squat = only(d, day(2)).items.find((i) => i.key === "r1-a");
  assert.deepEqual(squat.last, { date: MON, value: "40 kg" });
});

test("usual lengths are 15-minute steps: Foundations 15, a routine's time to the nearest 15", () => {
  const d = sample();
  assert.equal(PL.defaultMinutes(d, "foundations"), 15);
  [[50, 45], [20, 15], [53, 60], [5, 15], [90, 90]].forEach(([mins, usual]) => {
    d.routines[0].minutes = mins;
    assert.equal(PL.defaultMinutes(d, "conditioning", "r1"), usual, mins + " minutes");
  });
});
