/* The review's thinking parts, with no screen code, so they can be tested:
 * building the prompt, summarising training since the last review, reading
 * the AI's reply tolerantly, and applying what you decided.
 *
 * The prompt template lives in data.settings.reviewPrompt (editable in
 * Settings). Text like {aboutMe} is filled in; any other braces (the JSON
 * schema at the end of the template) are left exactly as written.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.reviewLogic = (function () {
  var D = Pocket.dates;

  var DEFAULT_PROMPT = [
    "You are helping a dancer review her recent class and practice notes to decide what to train next. Be honest and specific, the way a great dance coach would be.",
    "",
    "ABOUT ME:",
    "{aboutMe}",
    "",
    "MY CURRENT FOCUSES (most important first):",
    "{focuses}",
    "",
    "MY STRENGTHS:",
    "{strengths}",
    "",
    "LAST REVIEW ({lastReviewDate}):",
    "{lastReviewSummary}",
    "",
    "TRAINING VOLUME SINCE LAST REVIEW (from my checklist app):",
    "{volumeSummary}",
    "",
    "OTHER CONTEXT:",
    "{extraContext}",
    "",
    "MY NOTES SINCE THE LAST REVIEW:",
    "{pastedNotes}",
    "",
    "YOUR TASK:",
    "1. Find the recurring themes in my notes. Weigh each one by:",
    "   - frequency: how many separate notes mention it",
    "   - severity: my own language; \"biggest problem\", \"old problem\", \"help\", all caps, or swearing = high; \"small thing\" = low",
    "   - recency: newer notes count more",
    "   - impact on my overall dance quality",
    "2. Look for root causes and connections between themes. Point out when fixing one area seems to have created a new problem.",
    "3. Compare against my current focuses: which still matter, which have improved, and which are resolved.",
    "4. Name any new strengths that show up.",
    "5. Return all focus areas that matter, ranked by priority (1 = most important). Fewer is better; only change my focuses when the evidence supports it.",
    "6. Write each why in at most 4 short lines, based on what I describe in my notes: what the problem is, what it looks like, and what's causing it. Do not mention class names, teacher names, dates, or how many notes mention it.",
    "7. If my training volume was low, say so plainly and lean toward keeping my current focuses, since there wasn't enough training to judge.",
    "",
    "Reply with ONLY a JSON object, no other text and no code fences, matching exactly this schema:",
    "{",
    "  \"summary\": \"2-4 plain sentences on what changed and what matters most now\",",
    "  \"focuses\": [",
    "    {",
    "      \"priority\": 1,",
    "      \"title\": \"short name\",",
    "      \"why\": \"at most 4 short lines: what the problem is, what it looks like, and what's causing it\"",
    "    }",
    "  ],",
    "  \"resolved\": [ { \"title\": \"...\", \"evidence\": \"...\" } ],",
    "  \"strengths\": [ { \"title\": \"...\", \"evidence\": \"...\" } ],",
    "  \"connections\": \"one short paragraph on how the themes relate\"",
    "}"
  ].join("\n");

  var FIX_IT_MESSAGE = "Your reply wasn't valid JSON. Please resend only the JSON object, matching the schema exactly.";

  // The placeholders the app fills in, and what each becomes (Settings can show this list).
  // Older templates may still use {activeFocuses} and {onDeckFocuses}: they're filled
  // with your top 3 and the rest, but no longer listed here.
  var PLACEHOLDERS = [
    { key: "aboutMe", label: "your About me text" },
    { key: "focuses", label: "your focuses, most important first" },
    { key: "strengths", label: "your strengths" },
    { key: "lastReviewDate", label: "the date of your last review" },
    { key: "lastReviewSummary", label: "your last review's summary" },
    { key: "volumeSummary", label: "how much you trained since then, counted from your ticks" },
    { key: "extraContext", label: "the \"Anything else?\" box" },
    { key: "pastedNotes", label: "the notes you pasted" }
  ];

  function str(x) { return x == null ? "" : String(x).trim(); }
  function key(title) { return str(title).toLowerCase().replace(/\s+/g, " "); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }

  // ---------- the prompt ----------

  function fillTemplate(tpl, values) {
    return String(tpl || "").replace(/\{(\w+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : all;
    });
  }

  function latestReview(data) {
    var list = (data.reviews || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return list[list.length - 1] || null;
  }

  // "1. Title" with the Why indented under it.
  function focusText(list) {
    if (!list.length) return "None.";
    return list.map(function (f, i) {
      return [(i + 1) + ". " + str(f.title)].concat(str(f.why).split("\n").map(str).filter(Boolean).map(function (line) {
        return "   " + line;
      })).join("\n");
    }).join("\n");
  }

  function strengthText(list) {
    if (!list.length) return "None yet.";
    return list.map(function (s) { return "- " + s.title + (s.evidence ? ": " + s.evidence : ""); }).join("\n");
  }

  // Finished training sessions from `since` (inclusive) to `until` (exclusive),
  // counted by name (Rest doesn't count), plus full Monday–Sunday weeks with none.
  function volumeSummary(data, since, until) {
    var P = Pocket.planner;
    var counts = {}, total = 0, doneDates = {};
    Object.keys(data.days || {}).filter(function (d) { return d >= since && d < until; }).sort().forEach(function (date) {
      P.planDay(data, date).blocks.forEach(function (b) {
        if (b.session === false || !b.done) return;
        var name = str(b.name || "session").toLowerCase();
        counts[name] = (counts[name] || 0) + 1;
        total++;
        doneDates[date] = true;
      });
    });

    var emptyWeeks = 0, weeks = 0;
    var mon = D.weekStart(since);
    if (mon < since) mon = D.addDays(mon, 7);
    for (; D.addDays(mon, 6) < until; mon = D.addDays(mon, 7)) {
      weeks++;
      if (!D.weekDays(mon).some(function (d) { return doneDates[d]; })) emptyWeeks++;
    }

    if (!total) return "No sessions logged in the app since the last review.";
    var parts = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] || (a < b ? -1 : 1); })
      .map(function (name) { return counts[name] + " " + name; });
    var span = Math.max(1, Math.round(D.diffDays(since, until) / 7));
    var text = plural(total, "session") + " completed over about " + plural(span, "week") + ": " + parts.join(", ");
    if (weeks) text += "; " + (emptyWeeks ? plural(emptyWeeks, "week") + " with no sessions" : "no full week without a session");
    return text + ".";
  }

  function promptValues(data, input, today) {
    input = input || {};
    today = today || D.today();
    var last = latestReview(data);
    var since = last ? last.date : ((data.meta && data.meta.createdAt) || today);
    var focuses = Pocket.planner.focusList(data);
    return {
      aboutMe: str(data.settings && data.settings.aboutMe) || "(Not filled in yet.)",
      focuses: focusText(focuses),
      activeFocuses: focusText(focuses.slice(0, 3)),
      onDeckFocuses: focusText(focuses.slice(3)),
      strengths: strengthText(data.strengths || []),
      lastReviewDate: last ? D.short(last.date) : "none yet",
      lastReviewSummary: last ? (str(last.summary) || "No summary was saved.") : "This is the first review.",
      volumeSummary: volumeSummary(data, since, D.addDays(today, 1)),
      extraContext: str(input.extra) || "None.",
      pastedNotes: str(input.notes) || "(No notes pasted.)"
    };
  }

  function buildPrompt(data, input, today) {
    var tpl = str(data.settings && data.settings.reviewPrompt) ? data.settings.reviewPrompt : DEFAULT_PROMPT;
    return fillTemplate(tpl, promptValues(data, input, today));
  }

  // ---------- reading the reply ----------

  function fail(error) { return { ok: false, error: error }; }

  function pairList(list) {
    if (!Array.isArray(list)) list = list ? [list] : [];
    return list.map(function (x) {
      if (typeof x === "string") return { title: str(x), evidence: "" };
      if (!x || typeof x !== "object") return null;
      return { title: str(x.title || x.name), evidence: str(x.evidence || x.why || x.note) };
    }).filter(function (x) { return x && x.title; });
  }

  function priorityOf(p) {
    if (typeof p === "string" && p.trim()) p = Number(p);
    return typeof p === "number" && isFinite(p) ? p : null;
  }

  // Focuses come back as [{ priority, title, why }], most important first and
  // numbered 1, 2, 3… Ones without a usable priority go after, in the order given.
  function focusList(list) {
    return (Array.isArray(list) ? list : []).map(function (f, i) {
      if (typeof f === "string") f = { title: f };
      if (!f || typeof f !== "object" || !str(f.title || f.name)) return null;
      return { i: i, p: priorityOf(f.priority), title: str(f.title || f.name), why: str(f.why) };
    }).filter(Boolean).sort(function (a, b) {
      var pa = a.p == null ? Infinity : a.p, pb = b.p == null ? Infinity : b.p;
      return (pa - pb) || (a.i - b.i);
    }).map(function (f, i) {
      return { priority: i + 1, title: f.title, why: f.why };
    });
  }

  function normalize(obj) {
    return {
      summary: str(obj.summary),
      focuses: focusList(obj.focuses),
      resolved: pairList(obj.resolved),
      strengths: pairList(obj.strengths),
      connections: str(obj.connections)
    };
  }

  // Tolerant: code fences and any words around the JSON are ignored.
  function parseResponse(text) {
    var t = String(text == null ? "" : text).trim();
    if (!t) return fail("The reply box is empty. Paste Claude's whole reply.");
    t = t.replace(/```[A-Za-z]*/g, "");
    var a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return fail("There's no JSON in that reply: Pocket couldn't find anything between { and }.");
    var body = t.slice(a, b + 1), obj;
    try {
      obj = JSON.parse(body);
    } catch (e) {
      // One forgiving retry: drop trailing commas before } or ].
      try { obj = JSON.parse(body.replace(/,\s*([}\]])/g, "$1")); } catch (e2) {
        return fail("The reply isn't valid JSON, so Pocket can't read it (" + e.message + ").");
      }
    }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return fail("The reply isn't a JSON object, so Pocket can't read it.");
    var value = normalize(obj);
    if (!value.summary && !value.focuses.length) {
      return fail("That reply has no summary and no focuses, so it doesn't look like a review.");
    }
    return { ok: true, value: value };
  }

  // ---------- applying your decisions ----------

  // input: { date, notes, extra, prompt, response, parsed, decisions }
  // decisions: {
  //   focuses:   your focus list after the review, most important first. Each entry is
  //              { suggestion: i, title, why }  suggestion i of parsed.focuses, accepted (maybe edited), or
  //              { id }                          a current focus you kept as it is.
  //              A suggestion updates your current focus with the same title, or becomes a
  //              new one. Current focuses that end up in neither are archived.
  //              Leave it out to keep your focuses as they are.
  //   strengths: one boolean per parsed.strengths
  //   resolved:  one boolean per parsed.resolved
  // }
  // Returns { review }.
  function applyReview(data, input) {
    var date = input.date || D.today();
    var parsed = input.parsed || { summary: "", focuses: [], resolved: [], strengths: [], connections: "" };
    var dec = input.decisions || {};
    var uid = Pocket.store.uid;
    if (!data.focuses) data.focuses = [];
    if (!data.strengths) data.strengths = [];
    if (!data.reviews) data.reviews = [];

    var current = data.focuses.filter(function (f) { return !f.archived; });
    var past = data.focuses.filter(function (f) { return f.archived; });
    var touched = {}, list = [], acceptedTitles = [];
    function match(title) {
      return current.filter(function (f) { return !touched[f.id] && key(f.title) === key(title); })[0] || null;
    }

    var wanted = Array.isArray(dec.focuses) ? dec.focuses : current.map(function (f) { return { id: f.id }; });
    wanted.forEach(function (w) {
      if (!w) return;
      var f;
      if (w.id != null) {
        f = current.filter(function (x) { return x.id === w.id; })[0];
        if (f && !touched[f.id]) { touched[f.id] = true; list.push(f); }
        return;
      }
      var title = str(w.title);
      if (!title) return;
      var p = (parsed.focuses || [])[w.suggestion];
      f = match(title) || (p ? match(p.title) : null);
      if (!f) f = { id: uid("fc"), title: title, why: "", archived: false };
      // Same name in different capitals or spacing: keep your own wording.
      if (key(f.title) !== key(title)) f.title = title;
      f.why = str(w.why);
      touched[f.id] = true;
      list.push(f);
      acceptedTitles.push(f.title);
    });

    // Your list, in the order you arranged it; then everything archived.
    var letGo = current.filter(function (f) { return !touched[f.id]; });
    letGo.forEach(function (f) { f.archived = true; });
    data.focuses = list.concat(past, letGo);

    var resolvedAccepted = (parsed.resolved || []).filter(function (r, i) { return (dec.resolved || [])[i]; });

    // Strengths you accepted, skipping ones you already have.
    var acceptedStrengths = [];
    (parsed.strengths || []).forEach(function (s, i) {
      if (!(dec.strengths || [])[i]) return;
      acceptedStrengths.push(s.title);
      if (data.strengths.some(function (x) { return key(x.title) === key(s.title); })) return;
      data.strengths.push({ id: uid("st"), title: s.title, evidence: s.evidence || "" });
    });

    var review = {
      id: uid("rv"), date: date,
      summary: parsed.summary || "",
      notes: input.notes || "", extra: input.extra || "",
      prompt: input.prompt || "", response: input.response || "",
      parsed: parsed,
      accepted: {
        focuses: acceptedTitles,
        strengths: acceptedStrengths,
        resolved: resolvedAccepted.map(function (r) { return r.title; })
      },
      messages: []
    };
    data.reviews.push(review);
    delete data.reviewDraft;
    return { review: review };
  }

  // Time for a review? Counted from the last review (or from your first day).
  function dueForReview(data, today) {
    today = today || D.today();
    var last = latestReview(data);
    var from = last ? last.date : ((data.meta && data.meta.createdAt) || today);
    var days = D.diffDays(from, today);
    var interval = +((data.settings && data.settings.reviewIntervalWeeks) || 10);
    return { due: days >= interval * 7, weeks: Math.floor(days / 7), last: last };
  }

  return {
    DEFAULT_PROMPT: DEFAULT_PROMPT, FIX_IT_MESSAGE: FIX_IT_MESSAGE, PLACEHOLDERS: PLACEHOLDERS,
    fillTemplate: fillTemplate, volumeSummary: volumeSummary, promptValues: promptValues, buildPrompt: buildPrompt,
    parseResponse: parseResponse, applyReview: applyReview, dueForReview: dueForReview,
    latestReview: latestReview, sameTitle: function (a, b) { return key(a) === key(b); }
  };
})();
