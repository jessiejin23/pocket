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
    { title: "Sample focus", status: "active", trend: "ongoing", severity: "high", why: "Mentioned often.", rootCause: "", inClassCue: "Breathe.", drills: ["Drill one", "Drill two"] }
  ],
  resolved: [{ title: "Old thing", evidence: "Gone." }],
  strengths: [{ title: "Sample strength", evidence: "Seen twice." }],
  connections: "They relate."
};

test("filling the template leaves the JSON schema's braces alone", () => {
  const values = {};
  R.PLACEHOLDERS.forEach((p) => (values[p.key] = "<" + p.key + ">"));
  const out = R.fillTemplate(R.DEFAULT_PROMPT, values);
  R.PLACEHOLDERS.forEach((p) => assert.ok(!out.includes("{" + p.key + "}"), p.key));
  assert.ok(out.includes("<aboutMe>"));
  assert.ok(out.includes("LAST REVIEW (<lastReviewDate>):"));
  assert.ok(out.includes('{\n  "summary": "2-4 plain sentences'));
  assert.ok(out.includes('"resolved": [ { "title": "...", "evidence": "..." } ],'));
  assert.equal(R.fillTemplate("a {unknown} b {x}", { x: "1" }), "a {unknown} b 1");
  assert.equal(R.fillTemplate("{x}{x}", { x: "$&" }), "$&$&");
});

test("the prompt is built from your own content", skip, () => {
  const data = starter(P);
  const today = D.addDays(data.reviews[0].date, 30);
  const prompt = R.buildPrompt(data, { notes: "Sample note one.\nSample note two.", extra: "" }, today);
  assert.ok(prompt.includes(data.settings.aboutMe));
  data.focuses.filter((f) => f.status !== "archived").forEach((f) => assert.ok(prompt.includes(f.title), "focus"));
  data.strengths.forEach((s) => assert.ok(prompt.includes(s.title), "strength"));
  assert.ok(prompt.includes(data.reviews[0].summary));
  assert.ok(prompt.includes("Sample note two."));
  assert.ok(prompt.includes("OTHER CONTEXT:\nNone."));
  assert.ok(prompt.includes("No sessions logged in the app since the last review."));
  assert.ok(!/\{(aboutMe|activeFocuses|pastedNotes|volumeSummary)\}/.test(prompt));
  // An emptied template falls back to the original one.
  data.settings.reviewPrompt = "  ";
  assert.ok(R.buildPrompt(data, {}, today).startsWith(R.DEFAULT_PROMPT.slice(0, 40)));
});

test("the training summary counts finished blocks and empty weeks", skip, () => {
  const data = starter(P);
  // A week whose Monday has at least two training blocks.
  let mon = D.weekStart(D.addDays(data.reviews[0].date, 28));
  while (P.planner.planDay(data, mon).blocks.filter((b) => b.session).length < 2) mon = D.addDays(mon, 7);
  const since = D.addDays(mon, -14), until = D.addDays(mon, 7);
  assert.equal(R.volumeSummary(data, since, until), "No sessions logged in the app since the last review.");

  const blocks = P.planner.planDay(data, mon).blocks.filter((b) => b.session).slice(0, 2);
  blocks.forEach((b) => P.planner.setBlockDone(data, mon, b, true));
  // A finished rest-type block (session: false) never counts.
  const restType = data.blockTypes.find((t) => t.session === false);
  P.planner.addBlock(data, D.addDays(mon, 1), { type: restType.id });
  const rest = P.planner.planDay(data, D.addDays(mon, 1)).blocks.find((b) => b.type === restType.id);
  P.planner.setBlockDone(data, D.addDays(mon, 1), rest, true);
  P.planner.setEnergy(data, D.addDays(mon, 2), "low");

  const text = R.volumeSummary(data, since, until);
  assert.match(text, /^2 sessions completed over about 3 weeks: /);
  const name = (b) => data.blockTypes.find((t) => t.id === b.type).name.toLowerCase();
  blocks.forEach((b) => assert.ok(text.includes(name(b)), name(b)));
  assert.ok(!text.includes(restType.name.toLowerCase()));
  assert.ok(text.includes("2 weeks with no sessions"));
  assert.ok(text.includes("1 low-energy day"));
  // The week in progress isn't a full week, so it can't be "empty".
  assert.ok(!R.volumeSummary(data, mon, D.addDays(mon, 3)).includes("with no sessions"));
});

test("reading a reply copes with fences, chatter and trailing junk", () => {
  const plain = R.parseResponse(reply(SAMPLE));
  assert.equal(plain.ok, true);
  assert.deepEqual(plain.value.focuses[0].drills, ["Drill one", "Drill two"]);
  const fenced = R.parseResponse("```json\n" + reply(SAMPLE) + "\n```");
  assert.deepEqual(fenced.value, plain.value);
  const chatty = R.parseResponse("Here you go!\n\n" + reply(SAMPLE) + "\n\nHope that helps.");
  assert.deepEqual(chatty.value, plain.value);
  const commas = R.parseResponse('{"summary": "S", "focuses": [{"title": "T",},],}');
  assert.equal(commas.ok, true);
  assert.equal(commas.value.focuses[0].title, "T");
});

test("reading a reply fills in what's missing and rejects what isn't a review", () => {
  const r = R.parseResponse(reply({
    focuses: ["One", { title: "Two", trend: "Improving", severity: "HIGH", drills: "Only drill", cue: "A cue" }, { title: "Three", status: "on deck" }, { title: "Four" }, { name: "" }],
    strengths: ["Plain strength"], resolved: "Plain resolved"
  }));
  assert.equal(r.ok, true);
  const f = r.value.focuses;
  assert.deepEqual(f.map((x) => x.title), ["One", "Two", "Three", "Four"]);
  assert.deepEqual(f.map((x) => x.status), ["active", "active", "onDeck", "onDeck"]);
  assert.equal(f[0].trend, "new");
  assert.equal(f[0].severity, "medium");
  assert.equal(f[1].trend, "improving");
  assert.equal(f[1].severity, "high");
  assert.deepEqual(f[1].drills, ["Only drill"]);
  assert.equal(f[1].inClassCue, "A cue");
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

function sampleData() {
  const data = NEEDS_STARTER ? { settings: {}, days: {}, blockTypes: [], seasons: [] } : starter(P);
  const f = (id, status, order, title, trend) => ({ id, status, order, title, severity: "medium", trend, why: "", rootCause: "", cue: "", drills: [], tags: ["t-" + id], since: "2027-01-01", archivedAt: null });
  data.focuses = [
    f("a1", "active", 1, "Alpha", "ongoing"), f("a2", "active", 2, "Beta", "ongoing"), f("a3", "active", 3, "Gamma", "new"),
    f("d1", "onDeck", 1, "Delta", "ongoing"), f("d2", "onDeck", 2, "Epsilon", "new"),
    f("x1", "archived", 1, "Old", "improving")
  ];
  data.strengths = [{ id: "s1", title: "Kept strength", evidence: "" }];
  data.reviews = [];
  data.reviewDraft = { step: 4 };
  return data;
}

test("applying a review updates, adds, archives and respects the caps", () => {
  const data = sampleData();
  const parsed = R.parseResponse(reply({
    summary: "Sample summary.",
    focuses: [
      { title: "alpha ", status: "active", trend: "improving", severity: "low", inClassCue: "New cue", drills: ["D"] },
      { title: "Beta", status: "active", trend: "improving" },
      { title: "New one", status: "active", trend: "new" },
      { title: "Fresh two", status: "active" },
      { title: "Fresh three", status: "active" }
    ],
    resolved: [{ title: "delta", evidence: "Fixed." }],
    strengths: [{ title: "New strength", evidence: "E" }, { title: "kept strength", evidence: "" }]
  })).value;
  const decisions = {
    focuses: [parsed.focuses[0], null, parsed.focuses[2], Object.assign({}, parsed.focuses[3], { title: "Fresh two, edited" }), parsed.focuses[4]],
    keep: { a2: false },
    strengths: [true, true],
    resolved: [true]
  };
  const { review, messages } = R.applyReview(data, { date: "2027-03-01", notes: "N", extra: "E", prompt: "P", response: "R", parsed, decisions });
  const by = (t) => data.focuses.find((x) => x.title === t);
  const titles = (status) => data.focuses.filter((x) => x.status === status).sort((a, b) => a.order - b.order).map((x) => x.title);

  // The matching focus was updated in place, keeping its id, tags and your wording.
  assert.equal(by("Alpha").id, "a1");
  assert.deepEqual(by("Alpha").tags, ["t-a1"]);
  assert.equal(by("Alpha").cue, "New cue");
  assert.equal(by("Alpha").trend, "improving");
  // Let go: archived with the suggestion's trend. Resolved: archived as resolved.
  assert.equal(by("Beta").status, "archived");
  assert.equal(by("Beta").trend, "improving");
  assert.equal(by("Beta").archivedAt, "2027-03-01");
  assert.equal(by("Delta").status, "archived");
  assert.equal(by("Delta").trend, "resolved");
  // Caps: 3 active; the overflow goes on deck, and is named.
  assert.deepEqual(titles("active"), ["Alpha", "New one", "Fresh two, edited"]);
  assert.deepEqual(titles("onDeck"), ["Fresh three", "Gamma", "Epsilon"]);
  assert.equal(messages.length, 2);
  assert.equal(by("Old").status, "archived");
  // Strengths: new ones added once.
  assert.deepEqual(data.strengths.map((s) => s.title), ["Kept strength", "New strength"]);
  // The review is saved with what you accepted, and the draft is gone.
  assert.equal(data.reviews.length, 1);
  assert.equal(review.summary, "Sample summary.");
  assert.deepEqual(review.accepted, { focuses: ["Alpha", "New one", "Fresh two, edited", "Fresh three"], strengths: ["New strength", "kept strength"], resolved: ["delta"] });
  assert.equal(review.response, "R");
  assert.ok(!("reviewDraft" in data));
});

test("on deck overflow is archived and said so", () => {
  const data = sampleData();
  const parsed = R.parseResponse(reply({ summary: "S", focuses: [1, 2, 3].map((n) => ({ title: "Deck " + n, status: "onDeck" })) })).value;
  const { messages } = R.applyReview(data, { parsed, decisions: { focuses: parsed.focuses, keep: {} } });
  const deck = data.focuses.filter((x) => x.status === "onDeck").map((x) => x.title);
  assert.deepEqual(deck, ["Deck 1", "Deck 2", "Deck 3"]);
  assert.equal(data.focuses.find((x) => x.title === "Delta").status, "archived");
  assert.equal(data.focuses.find((x) => x.title === "Epsilon").status, "archived");
  assert.equal(data.focuses.filter((x) => x.status === "active").length, 3);
  assert.equal(messages.length, 2);
});

test("a review is due after the interval", skip, () => {
  const data = starter(P);
  const last = data.reviews[0].date;
  const weeks = data.settings.reviewIntervalWeeks;
  assert.equal(R.dueForReview(data, D.addDays(last, weeks * 7 - 1)).due, false);
  const due = R.dueForReview(data, D.addDays(last, weeks * 7));
  assert.equal(due.due, true);
  assert.equal(due.weeks, weeks);
  assert.equal(due.last.date, last);
});
