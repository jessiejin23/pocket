// Tests for the review logic: the prompt, the training summary, reading the
// AI's reply, and applying decisions. Sample text is made up; anything from the
// starter content is read from it, never written out here (the repository is public).
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, starter, NEEDS_STARTER } = require("./load");
const P = load(["js/dates.js", "js/seed.js", "js/store.js", "js/planner.js", "js/review-logic.js"]);
const D = P.dates;
const R = P.reviewLogic;
const skip = { skip: NEEDS_STARTER };

const reply = (obj) => JSON.stringify(obj);
const SAMPLE = {
  summary: "Steady progress. Keep the main focus.",
  focuses: [
    { priority: 2, title: "Second thing", why: "Line one.\nLine two." },
    { priority: 1, title: "First thing", why: "It happens a lot." }
  ],
  resolved: [{ title: "Old thing", evidence: "Gone." }],
  strengths: [{ title: "Sample strength", evidence: "Seen twice." }],
  connections: "They relate."
};

// Neutral sample data: no starter content needed.
function sampleData() {
  const f = (id, title, archived) => ({ id, title, why: "Why of " + title + ".", archived: !!archived });
  return {
    schemaVersion: P.seed.SCHEMA_VERSION,
    meta: { createdAt: "2027-01-04" },
    settings: { aboutMe: "Sample about me.", reviewIntervalWeeks: 10 },
    routines: [], curricula: [], choreos: [], freestyle: [],
    focuses: [f("a1", "Alpha"), f("a2", "Beta"), f("a3", "Gamma"), f("d1", "Delta"), f("x1", "Old", true), f("d2", "Epsilon")],
    strengths: [{ id: "s1", title: "Kept strength", evidence: "" }],
    reviews: [],
    reviewDraft: { step: 4 },
    days: {}
  };
}

test("the default prompt asks for focuses as priority, title and why only", () => {
  assert.deepEqual(R.PLACEHOLDERS.map((p) => p.key),
    ["aboutMe", "focuses", "strengths", "lastReviewDate", "lastReviewSummary", "volumeSummary", "extraContext", "pastedNotes"]);
  R.PLACEHOLDERS.forEach((p) => assert.ok(R.DEFAULT_PROMPT.includes("{" + p.key + "}"), p.key));
  assert.ok(R.DEFAULT_PROMPT.includes('      "priority": 1,\n      "title": "short name",\n      "why": "at most 4 short lines'));
  for (const gone of ["drills", "rootCause", "severity", "trend", "inClassCue", "status"]) {
    assert.ok(!R.DEFAULT_PROMPT.includes('"' + gone + '"'), gone);
  }
  assert.ok(!/activeFocuses|onDeckFocuses|on deck|AT MOST 3/i.test(R.DEFAULT_PROMPT));
});

test("filling the template leaves the JSON schema's braces alone", () => {
  const values = {};
  R.PLACEHOLDERS.forEach((p) => (values[p.key] = "<" + p.key + ">"));
  const out = R.fillTemplate(R.DEFAULT_PROMPT, values);
  R.PLACEHOLDERS.forEach((p) => assert.ok(!out.includes("{" + p.key + "}"), p.key));
  assert.ok(out.includes("MY CURRENT FOCUSES (most important first):\n<focuses>\n"));
  assert.ok(out.includes("LAST REVIEW (<lastReviewDate>):"));
  assert.ok(out.includes('{\n  "summary": "2-4 plain sentences'));
  assert.ok(out.includes('"resolved": [ { "title": "...", "evidence": "..." } ],'));
  assert.equal(R.fillTemplate("a {unknown} b {x}", { x: "1" }), "a {unknown} b 1");
  assert.equal(R.fillTemplate("{x}{x}", { x: "$&" }), "$&$&");
});

test("the prompt lists your focuses in priority order, with their why", () => {
  const data = sampleData();
  data.focuses[0].why = "First line.\nSecond line.";
  const prompt = R.buildPrompt(data, { notes: "Sample note one.\nSample note two.", extra: "" }, "2027-02-01");
  assert.ok(prompt.includes("MY CURRENT FOCUSES (most important first):\n1. Alpha\n   First line.\n   Second line.\n2. Beta\n   Why of Beta.\n"));
  assert.ok(prompt.includes("5. Epsilon\n   Why of Epsilon.\n\nMY STRENGTHS:\n- Kept strength\n"));
  assert.ok(!prompt.includes("Old"), "archived focuses are left out");
  assert.ok(prompt.includes("ABOUT ME:\nSample about me."));
  assert.ok(prompt.includes("Sample note two."));
  assert.ok(prompt.includes("OTHER CONTEXT:\nNone."));
  assert.ok(prompt.includes("LAST REVIEW (none yet):\nThis is the first review."));
  assert.ok(prompt.includes("No sessions logged in the app since the last review."));
  // An emptied template falls back to the default one.
  data.settings.reviewPrompt = "  ";
  assert.ok(R.buildPrompt(data, {}, "2027-02-01").startsWith(R.DEFAULT_PROMPT.slice(0, 40)));
  // An older, customised template still gets its top 3 and the rest.
  data.settings.reviewPrompt = "TOP:\n{activeFocuses}\nNEXT:\n{onDeckFocuses}\nALL:\n{focuses}";
  const old = R.buildPrompt(data, {}, "2027-02-01");
  assert.match(old, /^TOP:\n1\. Alpha\n[\s\S]*3\. Gamma\n   Why of Gamma\.\nNEXT:\n1\. Delta\n   Why of Delta\.\n2\. Epsilon\n/);
  data.focuses.forEach((f) => (f.archived = true));
  assert.ok(R.buildPrompt(data, {}, "2027-02-01").includes("NEXT:\nNone.\nALL:\nNone."));
});

test("the prompt is built from your own content", skip, () => {
  const data = starter(P);
  const today = D.addDays(data.reviews[0].date, 30);
  const prompt = R.buildPrompt(data, { notes: "Sample note.", extra: "" }, today);
  assert.ok(prompt.includes(data.settings.aboutMe));
  const at = P.planner.focusList(data).map((f) => prompt.indexOf(f.title));
  at.forEach((i) => assert.ok(i > 0, "focus"));
  assert.deepEqual(at.slice().sort((a, b) => a - b), at, "most important first");
  data.strengths.forEach((s) => assert.ok(prompt.includes(s.title), "strength"));
  assert.ok(prompt.includes(data.reviews[0].summary));
  assert.ok(!/\{(aboutMe|focuses|activeFocuses|onDeckFocuses|pastedNotes|volumeSummary)\}/.test(prompt));
});

test("the training summary counts finished sessions by name, and empty weeks", () => {
  const data = sampleData();
  const name = (type) => P.planner.typeOf(type).name.toLowerCase();
  const mon = "2027-03-15";   // a Monday, the third week from `since`
  const since = "2027-03-01", until = "2027-03-22";
  assert.equal(R.volumeSummary(data, since, until), "No sessions logged in the app since the last review.");

  const plan = (date, type) => {
    const s = P.planner.addSession(data, date, type);
    return P.planner.planDay(data, date).blocks.find((b) => b.key === s.id);
  };
  P.planner.setBlockDone(data, mon, plan(mon, "class"), true);
  P.planner.setBlockDone(data, mon, plan(mon, "choreo"), true);
  P.planner.setBlockDone(data, D.addDays(mon, 1), plan(D.addDays(mon, 1), "class"), true);
  plan(D.addDays(mon, 2), "class");   // planned but not done: doesn't count
  // A finished Rest (session: false) never counts.
  assert.equal(P.planner.typeOf("rest").session, false);
  P.planner.setBlockDone(data, D.addDays(mon, 3), plan(D.addDays(mon, 3), "rest"), true);
  // Outside the range: doesn't count.
  P.planner.setBlockDone(data, until, plan(until, "class"), true);

  assert.equal(R.volumeSummary(data, since, until),
    "3 sessions completed over about 3 weeks: 2 " + name("class") + ", 1 " + name("choreo") + "; 2 weeks with no sessions.");
  // The week in progress isn't a full week, so it can't be "empty".
  assert.ok(!R.volumeSummary(data, mon, D.addDays(mon, 3)).includes("with no sessions"));
  assert.ok(R.volumeSummary(data, mon, D.addDays(mon, 7)).endsWith("; no full week without a session."));
});

test("reading a reply: focuses come back as priority, title and why, most important first", () => {
  const plain = R.parseResponse(reply(SAMPLE));
  assert.equal(plain.ok, true);
  assert.deepEqual(plain.value.focuses, [
    { priority: 1, title: "First thing", why: "It happens a lot." },
    { priority: 2, title: "Second thing", why: "Line one.\nLine two." }
  ]);
  assert.equal(plain.value.summary, SAMPLE.summary);
  assert.deepEqual(plain.value.resolved, SAMPLE.resolved);
  assert.deepEqual(plain.value.strengths, SAMPLE.strengths);
  assert.equal(plain.value.connections, "They relate.");

  // Other fields are ignored; a long why is kept as it is.
  const long = "1\n2\n3\n4\n5\n6";
  const extra = R.parseResponse(reply({ summary: "S", focuses: [{ priority: 1, title: "T", why: long, drills: ["D"], severity: "high", status: "active", rootCause: "R" }] }));
  assert.deepEqual(extra.value.focuses, [{ priority: 1, title: "T", why: long }]);

  // Missing or unusable priorities go after the numbered ones, in the order given.
  const mixed = R.parseResponse(reply({
    focuses: [{ title: "No number" }, { priority: "3", title: "Three" }, "Plain string", { priority: "soon", title: "Bad number" }, { priority: 1, title: "One" }, { name: "" }]
  }));
  assert.equal(mixed.ok, true);
  assert.deepEqual(mixed.value.focuses.map((f) => f.title), ["One", "Three", "No number", "Plain string", "Bad number"]);
  assert.deepEqual(mixed.value.focuses.map((f) => f.priority), [1, 2, 3, 4, 5]);
  assert.equal(mixed.value.focuses[2].why, "");
  const none = R.parseResponse(reply({ focuses: [{ title: "C" }, { title: "A" }, { title: "B" }] }));
  assert.deepEqual(none.value.focuses.map((f) => f.title), ["C", "A", "B"]);
});

test("reading a reply copes with fences, chatter and trailing junk", () => {
  const plain = R.parseResponse(reply(SAMPLE));
  const fenced = R.parseResponse("```json\n" + reply(SAMPLE) + "\n```");
  assert.deepEqual(fenced.value, plain.value);
  const chatty = R.parseResponse("Here you go!\n\n" + reply(SAMPLE) + "\n\nHope that helps.");
  assert.deepEqual(chatty.value, plain.value);
  const commas = R.parseResponse('{"summary": "S", "focuses": [{"title": "T",},],}');
  assert.equal(commas.ok, true);
  assert.equal(commas.value.focuses[0].title, "T");
});

test("reading a reply fills in what's missing and rejects what isn't a review", () => {
  const r = R.parseResponse(reply({ focuses: ["One"], strengths: ["Plain strength"], resolved: "Plain resolved" }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.value.strengths, [{ title: "Plain strength", evidence: "" }]);
  assert.deepEqual(r.value.resolved, [{ title: "Plain resolved", evidence: "" }]);
  assert.equal(r.value.summary, "");

  for (const bad of ["", "   ", "no json here", '{"summary": "unterminated', "[1, 2]", "{}", '{"connections": "only this"}']) {
    const res = R.parseResponse(bad);
    assert.equal(res.ok, false, bad);
    assert.equal(typeof res.error, "string");
  }
  assert.equal(R.FIX_IT_MESSAGE, "Your reply wasn't valid JSON. Please resend only the JSON object, matching the schema exactly.");
});

test("applying a review: your arranged order, updates, new focuses and archiving", () => {
  const data = sampleData();
  const parsed = R.parseResponse(reply({
    summary: "Sample summary.",
    focuses: [
      { priority: 1, title: "alpha ", why: "New why for alpha." },
      { priority: 2, title: "Beta", why: "Skipped anyway." },
      { priority: 3, title: "New one", why: "Brand new." },
      { priority: 4, title: "Fresh two", why: "Will be edited." }
    ],
    resolved: [{ title: "delta", evidence: "Fixed." }],
    strengths: [{ title: "New strength", evidence: "E" }, { title: "kept strength", evidence: "" }]
  })).value;
  const decisions = {
    focuses: [
      { suggestion: 2, title: "New one", why: "Brand new." },
      { suggestion: 0, title: "alpha ", why: "New why for alpha." },
      { id: "d2" },
      { suggestion: 3, title: "Fresh two, edited", why: "Edited why." }
    ],
    strengths: [true, true],
    resolved: [true]
  };
  const { review } = R.applyReview(data, { date: "2027-03-01", notes: "N", extra: "E", prompt: "P", response: "R", parsed, decisions });
  const by = (t) => data.focuses.find((x) => x.title === t);

  // The list is exactly the order you arranged; everything archived comes after.
  assert.deepEqual(P.planner.focusList(data).map((f) => f.title), ["New one", "Alpha", "Epsilon", "Fresh two, edited"]);
  assert.deepEqual(data.focuses.map((f) => f.title), ["New one", "Alpha", "Epsilon", "Fresh two, edited", "Old", "Beta", "Gamma", "Delta"]);
  // A matching focus is updated in place, keeping its id and your wording of the title.
  assert.equal(by("Alpha").id, "a1");
  assert.equal(by("Alpha").why, "New why for alpha.");
  assert.equal(by("Epsilon").why, "Why of Epsilon.");
  assert.equal(by("Fresh two, edited").why, "Edited why.");
  // Current focuses you didn't keep are archived; past ones stay archived.
  ["Beta", "Gamma", "Delta", "Old"].forEach((t) => assert.equal(by(t).archived, true, t));
  // A focus is only ever an id, a title, a why and whether it's archived.
  data.focuses.forEach((f) => assert.deepEqual(Object.keys(f).sort(), ["archived", "id", "title", "why"]));
  // Strengths: new ones added once.
  assert.deepEqual(data.strengths.map((s) => s.title), ["Kept strength", "New strength"]);
  // The review is saved with what you accepted, and the draft is gone.
  assert.equal(data.reviews.length, 1);
  assert.deepEqual(Object.keys(review).sort(), ["accepted", "date", "extra", "id", "messages", "notes", "parsed", "prompt", "response", "summary"]);
  assert.equal(review.summary, "Sample summary.");
  assert.equal(review.date, "2027-03-01");
  assert.deepEqual(review.accepted, { focuses: ["New one", "Alpha", "Fresh two, edited"], strengths: ["New strength", "kept strength"], resolved: ["delta"] });
  assert.deepEqual(review.messages, []);
  assert.equal(review.response, "R");
  assert.ok(!("reviewDraft" in data));
});

test("applying a review: an edited title still updates the focus it came from", () => {
  const data = sampleData();
  const parsed = R.parseResponse(reply({ summary: "S", focuses: [{ priority: 1, title: "Beta", why: "W" }] })).value;
  R.applyReview(data, { parsed, decisions: { focuses: [{ id: "a1" }, { suggestion: 0, title: "Beta, refined", why: "Mine." }] } });
  assert.deepEqual(P.planner.focusList(data).map((f) => [f.id, f.title, f.why]), [["a1", "Alpha", "Why of Alpha."], ["a2", "Beta, refined", "Mine."]]);
});

test("applying a review: no list keeps your focuses; unknown, archived or repeated entries are ignored", () => {
  const data = sampleData();
  const before = P.planner.focusList(data).map((f) => f.id);
  const parsed = R.parseResponse(reply({ summary: "S" })).value;
  R.applyReview(data, { parsed, decisions: {} });
  assert.deepEqual(P.planner.focusList(data).map((f) => f.id), before);

  const again = sampleData();
  R.applyReview(again, { parsed, decisions: { focuses: [{ id: "x1" }, { id: "nope" }, { id: "a2" }, { id: "a2" }, null, { title: "  " }] } });
  assert.deepEqual(P.planner.focusList(again).map((f) => f.id), ["a2"]);
  assert.equal(again.focuses.find((f) => f.id === "x1").archived, true);
});

test("applying a review: two suggestions with one title make a second focus", () => {
  const data = sampleData();
  const parsed = R.parseResponse(reply({ summary: "S", focuses: [{ title: "Gamma", why: "1" }, { title: "Gamma", why: "2" }] })).value;
  R.applyReview(data, { parsed, decisions: { focuses: [{ suggestion: 0, title: "Gamma", why: "1" }, { suggestion: 1, title: "Gamma", why: "2" }] } });
  const list = P.planner.focusList(data);
  assert.equal(list.length, 2);
  assert.equal(list[0].id, "a3");
  assert.notEqual(list[1].id, "a3");
  assert.deepEqual(list.map((f) => f.why), ["1", "2"]);
});

test("a review is due after the interval", () => {
  const data = sampleData();
  assert.equal(R.dueForReview(data, "2027-03-14").due, false);
  assert.equal(R.dueForReview(data, "2027-03-15").due, true);   // 10 weeks after first use
  data.reviews = [{ id: "r1", date: "2027-02-01", summary: "" }];
  const weeks = data.settings.reviewIntervalWeeks;
  assert.equal(R.dueForReview(data, D.addDays("2027-02-01", weeks * 7 - 1)).due, false);
  const due = R.dueForReview(data, D.addDays("2027-02-01", weeks * 7));
  assert.equal(due.due, true);
  assert.equal(due.weeks, weeks);
  assert.equal(due.last.id, "r1");
});
