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
    "MY CURRENT ACTIVE FOCUSES:",
    "{activeFocuses}",
    "",
    "ON DECK:",
    "{onDeckFocuses}",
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
    "3. Compare against my current focuses. Mark each as ongoing, improving, or resolved, citing evidence from my notes.",
    "4. Name any new strengths that show up.",
    "5. Recommend AT MOST 3 active focuses and up to 3 on deck. Fewer is better. Only change focuses when the evidence supports it.",
    "6. If my training volume was low, say so plainly and lean toward keeping my current focuses, since there wasn't enough training to judge.",
    "",
    "Reply with ONLY a JSON object, no other text and no code fences, matching exactly this schema:",
    "{",
    "  \"summary\": \"2-4 plain sentences on what changed and what matters most now\",",
    "  \"focuses\": [",
    "    {",
    "      \"title\": \"short name\",",
    "      \"status\": \"active\" or \"onDeck\",",
    "      \"trend\": \"new\" or \"ongoing\" or \"improving\",",
    "      \"severity\": \"high\" or \"medium\" or \"low\",",
    "      \"why\": \"evidence from my notes, including roughly how many notes mention it\",",
    "      \"rootCause\": \"likely underlying cause, or empty string\",",
    "      \"inClassCue\": \"one short line I can think about during class\",",
    "      \"drills\": [\"2-4 concrete drills\"]",
    "    }",
    "  ],",
    "  \"resolved\": [ { \"title\": \"...\", \"evidence\": \"...\" } ],",
    "  \"strengths\": [ { \"title\": \"...\", \"evidence\": \"...\" } ],",
    "  \"connections\": \"one short paragraph on how the themes relate\"",
    "}"
  ].join("\n");

  var FIX_IT_MESSAGE = "Your reply wasn't valid JSON. Please resend only the JSON object, matching the schema exactly.";

  // The placeholders the app fills in, and what each becomes (Settings can show this list).
  var PLACEHOLDERS = [
    { key: "aboutMe", label: "your About me text" },
    { key: "activeFocuses", label: "your active focuses" },
    { key: "onDeckFocuses", label: "your on-deck focuses" },
    { key: "strengths", label: "your strengths" },
    { key: "lastReviewDate", label: "the date of your last review" },
    { key: "lastReviewSummary", label: "your last review's summary" },
    { key: "volumeSummary", label: "how much you trained since then, counted from your ticks" },
    { key: "extraContext", label: "the \"Anything else?\" box" },
    { key: "pastedNotes", label: "the notes you pasted" }
  ];

  var TRENDS = ["new", "ongoing", "improving"];
  var SEVERITIES = ["high", "medium", "low"];

  function str(x) { return x == null ? "" : String(x).trim(); }
  function key(title) { return str(title).toLowerCase().replace(/\s+/g, " "); }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function byOrder(a, b) { return (a.order || 0) - (b.order || 0); }

  // ---------- the prompt ----------

  function fillTemplate(tpl, values) {
    return String(tpl || "").replace(/\{(\w+)\}/g, function (all, name) {
      return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : all;
    });
  }

  function focusesWith(data, status) {
    return (data.focuses || []).filter(function (f) { return f.status === status; }).sort(byOrder);
  }

  function latestReview(data) {
    var list = (data.reviews || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    return list[list.length - 1] || null;
  }

  function focusText(list) {
    if (!list.length) return "None.";
    return list.map(function (f, i) {
      var lines = [(i + 1) + ". " + f.title + " (severity: " + (f.severity || "medium") + ", trend: " + (f.trend || "new") + ")"];
      if (f.cue) lines.push("   Cue: " + f.cue);
      if (f.why) lines.push("   Why: " + f.why);
      if (f.rootCause) lines.push("   Root cause: " + f.rootCause);
      return lines.join("\n");
    }).join("\n");
  }

  function strengthText(list) {
    if (!list.length) return "None yet.";
    return list.map(function (s) { return "- " + s.title + (s.evidence ? ": " + s.evidence : ""); }).join("\n");
  }

  // Finished training blocks from `since` (inclusive) to `until` (exclusive),
  // counted by block type, plus full Monday–Sunday weeks with none. Only days
  // with a record are planned: a day with no record has nothing ticked.
  function volumeSummary(data, since, until) {
    var P = Pocket.planner;
    var counts = {}, total = 0, lowDays = 0, doneDates = {};
    Object.keys(data.days || {}).filter(function (d) { return d >= since && d < until; }).sort().forEach(function (date) {
      var plan = P.planDay(data, date);
      if (plan.energy === "low") lowDays++;
      plan.blocks.forEach(function (b) {
        if (!b.session || !b.done) return;
        var bt = (data.blockTypes || []).filter(function (t) { return t.id === b.type; })[0];
        var name = (bt ? bt.name : b.name).toLowerCase();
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
    if (lowDays) text += "; " + plural(lowDays, "low-energy day");
    return text + ".";
  }

  function promptValues(data, input, today) {
    input = input || {};
    today = today || D.today();
    var last = latestReview(data);
    var since = last ? last.date : ((data.meta && data.meta.createdAt) || today);
    return {
      aboutMe: str(data.settings && data.settings.aboutMe) || "(Not filled in yet.)",
      activeFocuses: focusText(focusesWith(data, "active")),
      onDeckFocuses: focusText(focusesWith(data, "onDeck")),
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

  function statusOf(s, i) {
    var v = str(s).toLowerCase().replace(/[\s_-]/g, "");
    if (v === "active") return "active";
    if (v === "ondeck") return "onDeck";
    return i < 3 ? "active" : "onDeck";
  }

  function oneOf(v, list, fallback) {
    v = str(v).toLowerCase();
    return list.indexOf(v) >= 0 ? v : fallback;
  }

  function normalize(obj) {
    var focuses = (Array.isArray(obj.focuses) ? obj.focuses : []).map(function (f) {
      if (typeof f === "string") f = { title: f };
      return f && typeof f === "object" && str(f.title || f.name) ? f : null;
    }).filter(Boolean).map(function (f, i) {
      var drills = f.drills;
      if (typeof drills === "string") drills = drills.split("\n");
      if (!Array.isArray(drills)) drills = [];
      return {
        title: str(f.title || f.name),
        status: statusOf(f.status, i),
        trend: oneOf(f.trend, TRENDS, "new"),
        severity: oneOf(f.severity, SEVERITIES, "medium"),
        why: str(f.why),
        rootCause: str(f.rootCause),
        inClassCue: str(f.inClassCue || f.cue),
        drills: drills.map(str).filter(Boolean)
      };
    });
    return {
      summary: str(obj.summary),
      focuses: focuses,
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
  //   focuses:   one entry per parsed.focuses: null (skipped) or the focus to accept,
  //              { title, status, trend, severity, why, rootCause, inClassCue, drills }, maybe edited
  //   keep:      { currentFocusId: true | false }   current active and on-deck focuses
  //   strengths: one boolean per parsed.strengths
  //   resolved:  one boolean per parsed.resolved
  // }
  // Returns { review, messages }; messages say what moved because of the caps.
  function applyReview(data, input) {
    var date = input.date || D.today();
    var parsed = input.parsed || { summary: "", focuses: [], resolved: [], strengths: [], connections: "" };
    var dec = input.decisions || {};
    var uid = Pocket.store.uid;
    var messages = [];
    if (!data.focuses) data.focuses = [];
    if (!data.strengths) data.strengths = [];
    if (!data.reviews) data.reviews = [];

    var current = data.focuses.filter(function (f) { return f.status === "active" || f.status === "onDeck"; }).sort(byOrder);
    function match(title) { return current.filter(function (f) { return key(f.title) === key(title); })[0] || null; }

    var resolvedAccepted = (parsed.resolved || []).filter(function (r, i) { return (dec.resolved || [])[i]; });
    var resolvedKeys = resolvedAccepted.map(function (r) { return key(r.title); });

    // Accepted suggestions update a matching current focus, or become new ones.
    var acceptedTitles = [], touched = {}, wantActive = [], wantDeck = [];
    (parsed.focuses || []).forEach(function (p, i) {
      var s = (dec.focuses || [])[i];
      if (!s || !str(s.title)) return;
      var f = match(s.title) || match(p.title);
      if (f && touched[f.id]) f = null;
      if (!f) {
        f = { id: uid("fc"), status: "onDeck", order: 0, title: "", severity: "medium", trend: "new", why: "", rootCause: "", cue: "", drills: [], tags: [], since: date, archivedAt: null };
        data.focuses.push(f);
      }
      // Same name in different capitals or spacing: keep your own wording.
      if (key(f.title) !== key(s.title)) f.title = str(s.title);
      f.severity = oneOf(s.severity, SEVERITIES, f.severity || "medium");
      f.trend = oneOf(s.trend, TRENDS, f.trend || "new");
      f.why = str(s.why);
      f.rootCause = str(s.rootCause);
      f.cue = str(s.inClassCue != null ? s.inClassCue : s.cue);
      f.drills = (s.drills || []).map(str).filter(Boolean);
      if (!f.tags) f.tags = [];
      f.archivedAt = null;
      touched[f.id] = true;
      acceptedTitles.push(f.title);
      (s.status === "active" ? wantActive : wantDeck).push(f);
    });

    // Current focuses you let go are archived with their final trend.
    current.forEach(function (f) {
      if (touched[f.id]) return;
      var resolved = resolvedKeys.indexOf(key(f.title)) >= 0;
      var keep = dec.keep && Object.prototype.hasOwnProperty.call(dec.keep, f.id) ? !!dec.keep[f.id] : !resolved;
      if (keep) {
        (f.status === "active" ? wantActive : wantDeck).push(f);
        return;
      }
      var suggestion = (parsed.focuses || []).filter(function (p) { return key(p.title) === key(f.title); })[0];
      if (resolved) f.trend = "resolved";
      else if (suggestion) f.trend = suggestion.trend;
      f.status = "archived";
      f.archivedAt = date;
    });

    // Caps: 3 active and 3 on deck. Anything over moves down a level, and is named.
    var active = wantActive.slice(0, 3);
    var deck = wantActive.slice(3).concat(wantDeck);
    wantActive.slice(3).forEach(function (f) { messages.push(f.title + " went on deck, since 3 focuses were already active."); });
    deck.slice(3).forEach(function (f) {
      f.status = "archived";
      f.archivedAt = date;
      messages.push(f.title + " was archived, since on deck already held 3.");
    });
    deck = deck.slice(0, 3);
    active.forEach(function (f, i) { f.status = "active"; f.order = i + 1; });
    deck.forEach(function (f, i) { f.status = "onDeck"; f.order = i + 1; });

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
      messages: messages
    };
    data.reviews.push(review);
    delete data.reviewDraft;
    return { review: review, messages: messages };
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
    TRENDS: TRENDS, SEVERITIES: SEVERITIES,
    fillTemplate: fillTemplate, volumeSummary: volumeSummary, promptValues: promptValues, buildPrompt: buildPrompt,
    parseResponse: parseResponse, applyReview: applyReview, dueForReview: dueForReview,
    latestReview: latestReview, sameTitle: function (a, b) { return key(a) === key(b); }
  };
})();
