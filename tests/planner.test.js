// Tests for the planner. They read what to expect from the starter content
// itself, so no personal content is written out here (the repository is public).
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, starter, NEEDS_STARTER } = require("./load");
const P = load();
const D = P.dates;
const skip = { skip: NEEDS_STARTER };

const plan = (data, date) => P.planner.planDay(data, date);
const names = (p) => p.blocks.map((b) => b.name);
const block = (p, name) => p.blocks.find((b) => b.name === name);

// The starter's seasons, in order: a winter break, the school quarter, the
// build-up, the season after (also the fallback), and two switched on by hand.
const base = NEEDS_STARTER ? null : starter(P);
const [BREAK, SCHOOL, BUILD, AFTER, BYHAND] = base ? base.seasons.map((s) => s.id) : [];
const season = (id) => base.seasons.find((s) => s.id === id);
const range = (id) => season(id).ranges[0];
// A given weekday in the first full week of a season.
function dayIn(id, wd, weeks = 1) {
  return D.addDays(D.addDays(D.weekStart(range(id).start), 7 * weeks), D.WEEKDAYS.indexOf(wd));
}
const curriculum = (id) => base.curricula.find((c) => c.id === id);

test("the season follows the date, with a fallback when no dates match", skip, () => {
  const data = starter(P);
  data.seasons.filter((s) => s.mode === "dated" && s.ranges[0].end).forEach((s) => {
    assert.equal(P.planner.seasonFor(data, s.ranges[0].start).season.id, s.id);
    assert.equal(P.planner.seasonFor(data, s.ranges[0].end).season.id, s.id);
  });
  assert.equal(P.planner.seasonFor(data, range(AFTER).start).season.id, AFTER);
  const before = P.planner.seasonFor(data, D.addDays(range(BREAK).start, -30));
  assert.equal(before.season.id, data.settings.fallbackSeasonId);
  assert.equal(before.fallback, true);
});

test("a manual season wins between its dates, then hands back", skip, () => {
  const data = starter(P);
  const from = dayIn(BUILD, "mon", 2), until = D.addDays(from, 13);
  data.overrides.push({ seasonId: BYHAND, from, until });
  assert.equal(P.planner.seasonFor(data, D.addDays(from, -1)).season.id, BUILD);
  assert.equal(P.planner.seasonFor(data, from).season.id, BYHAND);
  assert.equal(P.planner.seasonFor(data, until).season.id, BYHAND);
  assert.equal(P.planner.seasonFor(data, D.addDays(until, 1)).season.id, BUILD);
  const tue = D.addDays(from, 1);
  assert.deepEqual(plan(data, tue).blocks.map((b) => b.type), season(BYHAND).week.tue.map((s) => s.type));
});

test("the weekday's template becomes the checklist", skip, () => {
  const data = starter(P);
  assert.deepEqual(names(plan(data, dayIn(SCHOOL, "mon"))), ["Conditioning", "Foundations"]);
  assert.deepEqual(names(plan(data, dayIn(SCHOOL, "fri"))), ["Choreo drill", "Foundations: Isolations"]);
  assert.deepEqual(names(plan(data, dayIn(SCHOOL, "thu"))), ["Rest"]);
  assert.deepEqual(names(plan(data, dayIn(BREAK, "mon"))), ["Class", "Foundations"]);
  assert.deepEqual(names(plan(data, dayIn(AFTER, "mon"))), []);
  const cond = block(plan(data, dayIn(SCHOOL, "mon")), "Conditioning");
  const routine = data.routines.find((r) => r.id === season(SCHOOL).week.mon[0].routineId);
  assert.equal(cond.detail, routine.name);
  assert.equal(cond.minutes, routine.minutes);
  const [warm, main] = routine.sections;
  assert.equal(cond.items.length, 1 + main.items.length);          // the warm-up is one tick
  assert.equal(cond.items[0].name, warm.name);
  warm.items.forEach((it) => assert.ok(cond.items[0].note.includes(data.exercises.find((e) => e.id === it.exerciseId).name)));
  assert.equal(cond.items[1].group, main.name);
  assert.equal(block(plan(data, dayIn(BREAK, "mon")), "Foundations").minutes, 15);
});

test("daily basics show up unless switched off", skip, () => {
  const data = starter(P);
  const d = dayIn(AFTER, "mon");
  assert.deepEqual(plan(data, d).basics.items.map((i) => i.name), data.settings.dailyBasics.items.map((i) => i.name));
  data.settings.dailyBasics.on = false;
  assert.equal(plan(data, d).basics, null);
});

test("low energy follows the rules", skip, () => {
  const data = starter(P);
  const mon = dayIn(SCHOOL, "mon");
  P.planner.setEnergy(data, mon, "low");
  const p = plan(data, mon);
  assert.deepEqual(names(p), ["Mobility + stretch", "Foundations"]);
  assert.equal(p.blocks[0].minutes, 20);
  assert.equal(p.blocks[0].changedBy, "low");
  const f = block(p, "Foundations");
  assert.equal(f.minutes, 10);
  assert.equal(f.items.length, 2);

  const tueDate = dayIn(SCHOOL, "tue");                               // choreo + freestyle
  P.planner.setEnergy(data, tueDate, "low");
  const tue = plan(data, tueDate);
  const ch = tue.blocks[0];
  assert.equal(ch.name, "Watch + mark");
  assert.equal(ch.minutes, 20);
  assert.equal(ch.items.length, 1);
  assert.match(ch.note, /one fix note/);
  assert.equal(tue.blocks[1].items.length, 1);
  assert.equal(tue.blocks[1].note, "1 song only.");
});

test("high energy follows the rules", skip, () => {
  const data = starter(P);
  const mon = dayIn(SCHOOL, "mon");
  P.planner.setEnergy(data, mon, "high");
  const p = plan(data, mon);
  const cond = block(p, "Conditioning");
  const last = cond.items[cond.items.length - 1];
  assert.equal(last.name, "Finisher: 1 extra round");
  assert.equal(last.optional, true);
  const f = block(p, "Foundations");
  assert.equal(f.minutes, 30);
  assert.equal(f.items.length, 4);
  P.planner.setEnergy(data, dayIn(SCHOOL, "tue"), "high");
  assert.equal(plan(data, dayIn(SCHOOL, "tue")).blocks[1].items.length, 2);   // 2 freestyle cards
  const sun = dayIn(SCHOOL, "sun");
  assert.equal(block(plan(data, sun), "Foundations: long session").items.length, 5);
  P.planner.setEnergy(data, sun, "high");
  assert.equal(block(plan(data, sun), "Foundations: long session").items.length, 6);
});

test("ticks stay where the item still exists after an energy change", skip, () => {
  const data = starter(P);
  const d = dayIn(SCHOOL, "mon");
  const f = block(plan(data, d), "Foundations");
  P.planner.toggleItem(data, d, f, f.items[0].key);
  P.planner.setEnergy(data, d, "low");
  assert.equal(block(plan(data, d), "Foundations").items[0].done, true);
  P.planner.setEnergy(data, d, "normal");
  assert.equal(block(plan(data, d), "Foundations").items[0].done, true);
});

test("a block is finished when every required item is ticked, or marked done", skip, () => {
  const data = starter(P);
  const thu = dayIn(SCHOOL, "thu");                                     // a rest day
  const rest = plan(data, thu).blocks[0];
  assert.equal(rest.done, false);
  rest.items.forEach((it) => P.planner.toggleItem(data, thu, rest, it.key));
  assert.equal(plan(data, thu).blocks[0].done, true);

  const mon = dayIn(SCHOOL, "mon");
  P.planner.setEnergy(data, mon, "high");
  const cond = block(plan(data, mon), "Conditioning");
  cond.items.filter((i) => !i.optional).forEach((it) => P.planner.toggleItem(data, mon, cond, it.key));
  assert.equal(block(plan(data, mon), "Conditioning").done, true);      // the finisher is optional

  const f = block(plan(data, mon), "Foundations");
  P.planner.setBlockDone(data, mon, f, true);
  assert.equal(block(plan(data, mon), "Foundations").done, true);
});

test("foundations is one style per session and moves on after you practise", skip, () => {
  const data = starter(P);
  const rotation = season(SCHOOL).week.mon[1].curricula.map((id) => curriculum(id).name);
  const longRotation = season(SCHOOL).week.sun[0].curricula.map((id) => curriculum(id).name);
  const mon = dayIn(SCHOOL, "mon"), wed = dayIn(SCHOOL, "wed");
  const first = block(plan(data, mon), "Foundations");
  assert.equal(first.detail, rotation[0]);
  assert.deepEqual(first.rotation, rotation);
  assert.equal(block(plan(data, wed), "Foundations").detail, rotation[0]);   // not practised yet: no skip
  P.planner.toggleItem(data, mon, first, first.items[0].key);
  assert.equal(block(plan(data, mon), "Foundations").detail, rotation[0]);   // today stays put
  assert.equal(block(plan(data, wed), "Foundations").detail, rotation[1]);
  // The long session keeps its own rotation, and the fixed Isolations slot doesn't move anything.
  assert.equal(block(plan(data, dayIn(SCHOOL, "sun")), "Foundations: long session").detail, longRotation[0]);
  assert.equal(block(plan(data, dayIn(SCHOOL, "fri")), "Foundations: Isolations").detail, rotation[0]);
});

test("foundations skips solid items, rotates practised ones to the back, and swaps", skip, () => {
  const data = starter(P);
  const slot = season(SCHOOL).week.wed[1];
  const iso = data.curricula.find((c) => c.id === slot.curricula[0]);
  const n = (list) => list.map((i) => i.name);
  iso.items[1].state = "solid";
  const mon = dayIn(SCHOOL, "mon");
  let f = block(plan(data, mon), "Foundations");
  assert.deepEqual(n(f.items), n([iso.items[0], iso.items[2], iso.items[3]]));
  f.items.forEach((it) => P.planner.toggleItem(data, mon, f, it.key));
  // Next session with the same style (picked): practised items go to the back.
  const wed = dayIn(SCHOOL, "wed");
  P.planner.setPick(data, wed, slot.id, { curriculumId: iso.id });
  f = block(plan(data, wed), "Foundations");
  assert.deepEqual(n(f.items), n(iso.items.slice(4, 7)));
  P.planner.swapItem(data, wed, f.key, f.items[0].key);
  f = block(plan(data, wed), "Foundations");
  assert.deepEqual(n(f.items), n(iso.items.slice(5, 8)));
  assert.equal(f.items[1].cue, iso.items[6].cue);
  // A curriculum that starts with some items solid begins after them.
  const partly = data.curricula.find((c) => c.id !== iso.id && c.items.some((i) => i.state === "solid"));
  const nextWed = D.addDays(wed, 7);
  P.planner.setPick(data, nextWed, slot.id, { curriculumId: partly.id });
  assert.deepEqual(n(block(plan(data, nextWed), "Foundations").items), n(partly.items.filter((i) => i.state !== "solid").slice(0, 3)));
});

test("choreo drill suggests the top of Drilling with the #1 focus cue", skip, () => {
  const data = starter(P);
  const drilling = P.planner.drillingList(data);
  const tue = dayIn(SCHOOL, "tue");
  const ch = plan(data, tue).blocks[0];
  assert.equal(ch.detail, P.planner.choreoName(drilling[0]));
  assert.equal(ch.items.length, drilling[0].notes.length);
  assert.equal(ch.cue, P.planner.activeFocuses(data)[0].cue);
  P.planner.setPick(data, tue, ch.key, { choreoId: drilling[2].id });
  assert.equal(plan(data, tue).blocks[0].detail, P.planner.choreoName(drilling[2]));
  data.choreos.forEach((c) => (c.list = "polished"));
  assert.match(plan(data, D.addDays(tue, 7)).blocks[0].empty, /Nothing drilling yet/);
});

test("freestyle draws are stable for the day and change on draw again", skip, () => {
  const data = starter(P);
  const tue = dayIn(SCHOOL, "tue");
  const a = plan(data, tue).blocks[1];
  assert.equal(plan(data, tue).blocks[1].items[0].key, a.items[0].key);
  P.planner.drawAgain(data, tue, a.key);
  assert.notEqual(plan(data, tue).blocks[1].items[0].key, a.items[0].key);
  P.planner.setPick(data, tue, a.key, { focusOnly: true });
  const tags = new Set(P.planner.activeFocuses(data).flatMap((f) => f.tags));
  for (let i = 0; i < 10; i++) {
    const card = data.freestyle.find((c) => c.id === plan(data, tue).blocks[1].items[0].key);
    assert.ok(card.tags.some((t) => tags.has(t)), card.title);
    P.planner.drawAgain(data, tue, a.key);
  }
});

test("weight notes show up as 'last time' on a later day", skip, () => {
  const data = starter(P);
  const mon = dayIn(SCHOOL, "mon"), next = D.addDays(mon, 7);
  const key = block(plan(data, mon), "Conditioning").items[1].key;
  P.planner.setLog(data, mon, key, "32 kg");
  assert.deepEqual(block(plan(data, next), "Conditioning").items[1].last, { date: mon, value: "32 kg" });
  assert.equal(block(plan(data, mon), "Conditioning").items[1].log, "32 kg");
});

test("day changes never touch the template", skip, () => {
  const data = starter(P);
  const before = JSON.stringify(data.seasons);
  const d = dayIn(SCHOOL, "mon");
  const [condKey, foundKey] = plan(data, d).blocks.map((b) => b.key);
  P.planner.removeBlock(data, d, foundKey);
  assert.deepEqual(names(plan(data, d)), ["Conditioning"]);
  assert.deepEqual(plan(data, d).hidden.map((h) => h.name), ["Foundations"]);
  P.planner.restoreBlock(data, d, foundKey);
  assert.deepEqual(names(plan(data, d)), ["Conditioning", "Foundations"]);

  const cond = block(plan(data, d), "Conditioning");
  P.planner.removeItem(data, d, condKey, cond.items[3].key);
  assert.equal(block(plan(data, d), "Conditioning").items.length, cond.items.length - 1);
  assert.equal(block(plan(data, d), "Conditioning").hiddenItems, 1);
  P.planner.restoreItems(data, d, condKey);
  assert.equal(block(plan(data, d), "Conditioning").items.length, cond.items.length);

  const extra = data.routines[data.routines.length - 1];
  P.planner.addBlock(data, d, { type: "conditioning", routineId: extra.id });
  const p = plan(data, d);
  assert.deepEqual(names(p), ["Conditioning", "Foundations", "Conditioning"]);
  assert.equal(p.blocks[2].detail, extra.name);
  assert.equal(p.blocks[2].origin, "added");
  assert.equal(JSON.stringify(data.seasons), before);
  assert.deepEqual(names(plan(data, D.addDays(d, 7))), ["Conditioning", "Foundations"]);   // next week untouched
});

test("moving a block takes it off one day and puts it on another", skip, () => {
  const data = starter(P);
  const mon = dayIn(SCHOOL, "mon"), tue = D.addDays(mon, 1), thu = D.addDays(mon, 3), sat = D.addDays(mon, 5);
  const [condKey, foundKey] = plan(data, mon).blocks.map((b) => b.key);
  const routineName = plan(data, mon).blocks[0].detail;
  P.planner.moveBlock(data, mon, condKey, thu);
  assert.deepEqual(names(plan(data, mon)), ["Foundations"]);
  assert.equal(plan(data, mon).hidden[0].movedTo, thu);
  const thuPlan = plan(data, thu);
  assert.deepEqual(names(thuPlan), ["Rest", "Conditioning"]);
  assert.equal(thuPlan.blocks[1].detail, routineName);
  assert.equal(thuPlan.blocks[1].movedFrom, mon);
  // Move it on again, then back home.
  P.planner.moveBlock(data, thu, thuPlan.blocks[1].key, sat);
  assert.deepEqual(names(plan(data, thu)), ["Rest"]);
  assert.equal(plan(data, mon).hidden[0].movedTo, sat);
  const satPlan = plan(data, sat);
  const satBefore = names(plan(starter(P), sat));
  P.planner.moveBlock(data, sat, satPlan.blocks[satPlan.blocks.length - 1].key, mon);
  assert.deepEqual(names(plan(data, mon)), ["Conditioning", "Foundations"]);
  assert.deepEqual(names(plan(data, sat)), satBefore);
  // Bringing a moved block back from its original day removes the copy.
  const tueBefore = names(plan(data, tue));
  P.planner.moveBlock(data, mon, foundKey, tue);
  P.planner.restoreBlock(data, mon, foundKey);
  assert.deepEqual(names(plan(data, tue)), tueBefore);
});

test("'Class or Choreo drill' switches with one tap", skip, () => {
  const data = starter(P);
  const d = dayIn(BUILD, "tue");
  let b = plan(data, d).blocks[0];
  assert.equal(b.name, "Class");
  assert.equal(b.altName, "Choreo drill");
  P.planner.switchAlt(data, d, b.key);
  b = plan(data, d).blocks[0];
  assert.equal(b.name, "Choreo drill");
  assert.equal(b.minutes, 60);
  assert.equal(b.altName, "Class");
  assert.equal(b.usingAlt, true);
});

test("the week line counts training days, not rest days", skip, () => {
  const data = starter(P);
  const mon = dayIn(SCHOOL, "mon"), wed = D.addDays(mon, 2), thu = D.addDays(mon, 3);
  data.meta.createdAt = range(BREAK).start;
  assert.deepEqual(P.planner.weekSummary(data, wed), { planned: 6, done: 0 });
  const rest = plan(data, thu).blocks[0];
  rest.items.forEach((it) => P.planner.toggleItem(data, thu, rest, it.key));
  assert.equal(P.planner.weekSummary(data, wed).done, 0);                         // rest doesn't count
  P.planner.setBlockDone(data, mon, block(plan(data, mon), "Foundations"), true);
  assert.deepEqual(P.planner.weekSummary(data, wed), { planned: 6, done: 1 });
  // Days before you started don't count.
  assert.deepEqual(P.planner.weekSummary(data, D.addDays(range(BREAK).start, -7)), { planned: 0, done: 0 });
  data.meta.createdAt = wed;
  assert.deepEqual(P.planner.weekSummary(data, wed), { planned: 4, done: 0 });
  data.meta.createdAt = range(BREAK).start;
  // Optional blocks don't count unless done.
  const aMon = dayIn(AFTER, "mon"), aTue = D.addDays(aMon, 1), aWed = D.addDays(aMon, 2);
  assert.deepEqual(P.planner.weekSummary(data, aWed), { planned: 1, done: 0 });
  P.planner.setBlockDone(data, aTue, plan(data, aTue).blocks[0], true);
  assert.deepEqual(P.planner.weekSummary(data, aWed), { planned: 2, done: 1 });
});

test("a season switched on by hand can be ended early, cut short or removed", skip, () => {
  const data = starter(P);
  const from = dayIn(SCHOOL, "mon", 2), until = D.addDays(from, 13);
  const ov = P.planner.startOverride(data, BYHAND, from, until);
  assert.equal(P.planner.seasonFor(data, D.addDays(from, 3)).season.id, BYHAND);
  assert.deepEqual(P.planner.overridesFrom(data, from).map((o) => o.id), [ov.id]);
  assert.equal(P.planner.nextSeasonChange(data, D.addDays(from, -1)).date, from);
  assert.equal(P.planner.nextSeasonChange(data, from).date, D.addDays(until, 1));
  // Ending it from a date: the day before is its last day.
  P.planner.endOverride(data, ov.id, D.addDays(from, 5));
  assert.equal(P.planner.seasonFor(data, D.addDays(from, 4)).season.id, BYHAND);
  assert.equal(P.planner.seasonFor(data, D.addDays(from, 5)).season.id, SCHOOL);
  // A second one starting inside the first cuts the first short.
  const other = base.seasons.find((s) => s.mode === "manual" && s.id !== BYHAND).id;
  P.planner.startOverride(data, other, D.addDays(from, 2), "");
  assert.equal(data.overrides.length, 2);
  assert.equal(data.overrides[0].until, D.addDays(from, 1));
  assert.equal(P.planner.seasonFor(data, D.addDays(from, 60)).season.id, other);     // open-ended
  // Ending one that hasn't started yet removes it.
  const later = P.planner.startOverride(data, BYHAND, D.addDays(from, 100), D.addDays(from, 110));
  P.planner.endOverride(data, later.id, from);
  assert.ok(!data.overrides.some((o) => o.id === later.id));
  P.planner.removeOverride(data, data.overrides[0].id);
  assert.equal(data.overrides.length, 1);
});
