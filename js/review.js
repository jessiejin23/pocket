/* The review flow, about 10 minutes every 2–3 months, and saved reviews.
 *   #focus/review        the four steps: paste notes → copy prompt → paste reply → decide
 *   #focus/review/<id>   one saved review
 * The draft lives in data.reviewDraft, so a reload or a closed tab loses
 * nothing; it's deleted when you finish or discard the review. The thinking
 * (prompt, parsing, applying) is in review-logic.js.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.review = (function () {
  var ui = Pocket.ui, h = ui.h, S = Pocket.store, D = Pocket.dates;
  var R = Pocket.reviewLogic;

  var STEPS = ["Paste notes", "Copy prompt", "Paste reply", "Decide"];

  // Screen-only state: the last parse error, shown on step 3.
  var state = { error: null };

  // ---------- the draft ----------

  function draft() { return S.get().reviewDraft || null; }

  function startDraft() {
    S.quiet(function (data) {
      data.reviewDraft = { step: 1, startedAt: D.today(), notes: "", extra: "", prompt: "", response: "", parsed: null, decisions: null };
    });
    return draft();
  }

  function saveDraft(fields) {
    S.quiet(function (data) { if (data.reviewDraft) Object.assign(data.reviewDraft, fields); });
  }

  function goStep(n) {
    state.error = null;
    S.change(function (data) { if (data.reviewDraft) data.reviewDraft.step = n; });
    window.scrollTo(0, 0);
  }

  function discard() {
    ui.confirm("Discard this review?", "Your pasted notes and the reply will be thrown away. Your focuses stay as they are.", "Discard", function () {
      S.quiet(function (data) { delete data.reviewDraft; });
      location.hash = "#focus";
    });
  }

  // A text box that saves to the draft as you type (without redrawing).
  function draftText(tag, field, attrs) {
    var el = h(tag, attrs || {});
    el.value = draft()[field] || "";
    var timer = null;
    el.addEventListener("input", function () {
      clearTimeout(timer);
      var v = el.value;
      timer = setTimeout(function () { var x = {}; x[field] = v; saveDraft(x); }, 250);
    });
    el.addEventListener("change", function () { clearTimeout(timer); var x = {}; x[field] = el.value; saveDraft(x); });
    return el;
  }

  // ---------- decisions (step 4) ----------

  function current(data) {
    return (data.focuses || []).filter(function (f) { return f.status === "active" || f.status === "onDeck"; })
      .sort(function (a, b) { return (a.status === b.status ? 0 : a.status === "active" ? -1 : 1) || (a.order || 0) - (b.order || 0); });
  }

  // decisions: { states: ["accepted"|"skipped"|null], edited: [focus|null], keep: { id: bool }, strengths: [bool|null], resolved: [bool|null] }
  function freshDecisions(parsed) {
    return {
      states: parsed.focuses.map(function () { return null; }),
      edited: parsed.focuses.map(function () { return null; }),
      keep: {},
      strengths: parsed.strengths.map(function () { return null; }),
      resolved: parsed.resolved.map(function () { return null; })
    };
  }

  function setDecision(fn) {
    S.change(function (data) { if (data.reviewDraft && data.reviewDraft.decisions) fn(data.reviewDraft.decisions); });
  }

  function suggestionFor(parsed, dec, i) { return dec.edited[i] || parsed.focuses[i]; }

  // The current focus a suggestion updates (same title), if any.
  function matchOf(list, title) {
    return list.filter(function (f) { return R.sameTitle(f.title, title); })[0] || null;
  }

  function acceptedMatchIds(data, parsed, dec) {
    var ids = {}, cur = current(data);
    parsed.focuses.forEach(function (p, i) {
      if (dec.states[i] !== "accepted") return;
      var s = suggestionFor(parsed, dec, i);
      var m = matchOf(cur, s.title) || matchOf(cur, p.title);
      if (m) ids[m.id] = true;
    });
    return ids;
  }

  function resolvedMatch(parsed, dec, f) {
    return parsed.resolved.some(function (r, i) { return dec.resolved[i] && R.sameTitle(r.title, f.title); });
  }

  function keeps(data, parsed, dec, f) {
    if (Object.prototype.hasOwnProperty.call(dec.keep, f.id)) return dec.keep[f.id];
    return !resolvedMatch(parsed, dec, f);
  }

  function finish() {
    var d = draft();
    var data = S.get();
    var parsed = d.parsed, dec = d.decisions;
    var keep = {};
    current(data).forEach(function (f) { keep[f.id] = keeps(data, parsed, dec, f); });
    var result;
    S.quiet(function (data) {
      result = R.applyReview(data, {
        date: D.today(), notes: d.notes, extra: d.extra, prompt: d.prompt, response: d.response, parsed: parsed,
        decisions: {
          focuses: parsed.focuses.map(function (p, i) { return dec.states[i] === "accepted" ? suggestionFor(parsed, dec, i) : null; }),
          keep: keep,
          strengths: dec.strengths.map(Boolean),
          resolved: dec.resolved.map(Boolean)
        }
      });
    });
    location.hash = "#focus/review/" + encodeURIComponent(result.review.id);
    ui.toast(result.messages.length ? "Review saved. A few focuses moved to fit." : "Review saved.");
  }

  // ---------- pieces ----------

  function stepper(step) {
    return h("ol", { class: "rv-steps", "aria-label": "Review steps" }, STEPS.map(function (label, i) {
      var n = i + 1;
      return h("li", { class: n === step ? "on" : (n < step ? "done" : ""), "aria-current": n === step ? "step" : null },
        h("span", { class: "rv-step-n" }, n < step ? "✓" : String(n)), h("span", null, label));
    }));
  }

  function nav(back, next) {
    return h("div", { class: "rv-nav" },
      back ? h("button", { type: "button", class: "btn", onclick: back.onclick }, back.label || "Back") : h("span"),
      h("button", { type: "button", class: "text-btn rv-discard", onclick: discard }, "Discard this review"),
      next || h("span"));
  }

  function stepNotes(d) {
    var notes = draftText("textarea", "notes", { class: "rv-big", rows: "14", "aria-label": "Your notes", placeholder: "Paste your captions or notes since the last review. Messy is fine, and dates are optional." });
    var extra = draftText("textarea", "extra", { rows: "2", placeholder: "e.g. I was injured for 3 weeks, or mostly did team rehearsals" });
    return [
      h("h2", { class: "rv-h" }, "Paste your notes"),
      h("p", { class: "muted rv-lead" }, "Captions, notes from class, anything you wrote since your last review."),
      notes,
      ui.field("Anything else? (optional)", extra),
      nav(null, h("button", {
        type: "button", class: "btn primary", onclick: function () {
          saveDraft({ notes: notes.value, extra: extra.value });
          goStep(2);
        }
      }, "Next: build the prompt"))
    ];
  }

  function stepPrompt(d) {
    var prompt = R.buildPrompt(S.get(), { notes: d.notes, extra: d.extra }, D.today());
    if (prompt !== d.prompt) saveDraft({ prompt: prompt });
    var box = h("textarea", { class: "rv-big rv-prompt", rows: "16", readonly: true, "aria-label": "The prompt" });
    box.value = prompt;
    var copied = h("span", { class: "muted small", role: "status" });
    return [
      h("h2", { class: "rv-h" }, "Copy the prompt"),
      h("p", { class: "muted rv-lead" }, "It has your notes, your focuses and strengths, your last review, and how much you trained. Paste it into a new Claude chat."),
      h("div", { class: "rv-copy" },
        h("button", {
          type: "button", class: "btn primary rv-copy-btn", onclick: function () {
            ui.copyText(prompt).then(function (ok) {
              if (ok) { ui.toast("Copied. Paste it into Claude."); copied.textContent = "Copied."; }
              else { box.focus(); box.select(); copied.textContent = "Couldn't copy automatically. It's selected: press Ctrl+C (or ⌘C)."; }
            });
          }
        }, "Copy prompt"), copied),
      box,
      d.notes && d.notes.trim() ? null : h("p", { class: "muted small" }, "You didn't paste any notes, so the prompt says so. Go back if you meant to."),
      nav({ onclick: function () { goStep(1); } },
        h("button", { type: "button", class: "btn primary", onclick: function () { goStep(3); } }, "I've sent it. Next"))
    ];
  }

  function stepReply(d) {
    var reply = draftText("textarea", "response", { class: "rv-big", rows: "14", "aria-label": "Claude's reply", placeholder: "Paste Claude's whole reply here." });
    function read() {
      var text = reply.value;
      saveDraft({ response: text });
      var res = R.parseResponse(text);
      if (!res.ok) { state.error = res.error; Pocket.app.render(); return; }
      state.error = null;
      S.change(function (data) {
        var x = data.reviewDraft;
        var same = x.parsed && JSON.stringify(x.parsed) === JSON.stringify(res.value);
        x.parsed = res.value;
        if (!same || !x.decisions) x.decisions = freshDecisions(res.value);
        x.step = 4;
      });
      window.scrollTo(0, 0);
    }
    return [
      h("h2", { class: "rv-h" }, "Paste Claude's reply"),
      h("p", { class: "muted rv-lead" }, "Paste everything it sent. Extra words or code fences around the reply are fine."),
      reply,
      state.error ? h("div", { class: "rv-error", role: "alert" },
        h("p", null, h("b", null, "Pocket couldn't read that reply. "), state.error),
        h("p", { class: "small" }, "Send Claude this message, then paste its new reply here."),
        h("button", {
          type: "button", class: "btn small", onclick: function () {
            ui.copyText(R.FIX_IT_MESSAGE).then(function (ok) { ui.toast(ok ? "Copied. Send it to Claude." : "Couldn't copy. The message is: " + R.FIX_IT_MESSAGE); });
          }
        }, "Copy fix-it message")) : null,
      nav({ onclick: function () { goStep(2); } }, h("button", { type: "button", class: "btn primary", onclick: read }, "Read the reply"))
    ];
  }

  function choice(label, on, onclick, primary) {
    return h("button", { type: "button", class: "btn small" + (on ? " primary" : ""), "aria-pressed": on ? "true" : "false", onclick: onclick }, label);
  }

  function suggestionCard(data, parsed, dec, i) {
    var s = suggestionFor(parsed, dec, i);
    var st = dec.states[i];
    var match = matchOf(current(data), s.title) || matchOf(current(data), parsed.focuses[i].title);
    return h("article", { class: "card rv-sugg" + (st === "accepted" ? " hi" : "") + (st === "skipped" ? " rv-skipped" : "") },
      h("div", { class: "rv-sugg-head" },
        h("h3", null, s.title),
        h("div", { class: "fc-tags" },
          h("span", { class: "tag" }, s.status === "active" ? "active" : "on deck"),
          h("span", { class: "tag fc-sev-" + s.severity }, s.severity),
          h("span", { class: "tag" }, s.trend),
          dec.edited[i] ? h("span", { class: "tag" }, "edited") : null)),
      match ? h("p", { class: "small rv-match" }, "Updates your current focus “" + match.title + "”.") : null,
      s.inClassCue ? h("p", { class: "fc-cue" }, h("b", null, "In class: "), s.inClassCue) : null,
      s.why ? h("p", { class: "fc-why" }, s.why) : null,
      s.rootCause ? h("p", { class: "fc-root" }, h("b", null, "Root cause: "), s.rootCause) : null,
      s.drills.length ? h("ul", { class: "rv-drills" }, s.drills.map(function (x) { return h("li", null, x); })) : null,
      h("div", { class: "rv-choice" },
        choice("Accept", st === "accepted", function () { setDecision(function (d) { d.states[i] = d.states[i] === "accepted" ? null : "accepted"; }); }),
        h("button", {
          type: "button", class: "btn small", onclick: function () {
            Pocket.screens.focus.focusDialog({
              title: s.title, cue: s.inClassCue, why: s.why, rootCause: s.rootCause, drills: s.drills,
              severity: s.severity, trend: s.trend, status: s.status, tags: match ? match.tags : []
            }, function (f) {
              setDecision(function (d) {
                d.edited[i] = { title: f.title, status: f.status, trend: f.trend === "resolved" ? "ongoing" : f.trend, severity: f.severity, why: f.why, rootCause: f.rootCause, inClassCue: f.cue, drills: f.drills };
                d.states[i] = "accepted";
              });
            }, { title: "Edit this suggestion", saveLabel: "Accept", askStatus: true });
          }
        }, "Edit"),
        choice("Skip", st === "skipped", function () { setDecision(function (d) { d.states[i] = d.states[i] === "skipped" ? null : "skipped"; }); })));
  }

  function currentList(data, parsed, dec) {
    var list = current(data);
    var updated = acceptedMatchIds(data, parsed, dec);
    if (!list.length) return h("p", { class: "muted small" }, "You have no active or on-deck focuses right now.");
    return h("div", { class: "rows" }, list.map(function (f) {
      var keep = keeps(data, parsed, dec, f);
      var right = updated[f.id]
        ? h("span", { class: "small rv-updated" }, "updated by a suggestion")
        : h("div", { class: "rv-choice" },
          choice("Keep", keep, function () { setDecision(function (d) { d.keep[f.id] = true; }); }),
          choice("Let go", !keep, function () { setDecision(function (d) { d.keep[f.id] = false; }); }));
      return h("div", { class: "row" + (!keep && !updated[f.id] ? " rv-letgo" : "") },
        h("div", { class: "row-main" },
          h("div", { class: "row-title" }, f.title),
          h("div", { class: "row-sub" }, (f.status === "active" ? "active" : "on deck") + " · " + (f.trend || "new") +
            (resolvedMatch(parsed, dec, f) ? " · marked resolved" : ""))),
        right);
    }));
  }

  function pairRows(list, decided, field, emptyText) {
    if (!list.length) return h("p", { class: "muted small" }, emptyText);
    return h("div", { class: "rows" }, list.map(function (x, i) {
      var v = decided[i];
      return h("div", { class: "row" },
        h("div", { class: "row-main" }, h("div", { class: "row-title" }, x.title), x.evidence ? h("div", { class: "row-sub" }, x.evidence) : null),
        h("div", { class: "rv-choice" },
          choice("Accept", v === true, function () { setDecision(function (d) { d[field][i] = d[field][i] === true ? null : true; }); }),
          choice("Skip", v === false, function () { setDecision(function (d) { d[field][i] = d[field][i] === false ? null : false; }); })));
    }));
  }

  function stepDecide(d) {
    var data = S.get();
    var parsed = d.parsed, dec = d.decisions || freshDecisions(parsed);
    var undecided = dec.states.filter(function (x) { return !x; }).length;
    var accepted = dec.states.filter(function (x) { return x === "accepted"; }).length;
    return [
      h("h2", { class: "rv-h" }, "Decide what to keep"),
      parsed.summary ? h("div", { class: "card soft rv-summary" },
        h("p", null, parsed.summary),
        parsed.connections ? h("p", { class: "muted small rv-connections" }, parsed.connections) : null) : null,
      h("div", { class: "rv-decide" },
        h("div", null,
          h("h3", { class: "rv-sub" }, "Suggested focuses"),
          parsed.focuses.length
            ? parsed.focuses.map(function (p, i) { return suggestionCard(data, parsed, dec, i); })
            : h("p", { class: "muted small" }, "No focuses suggested. Your current ones stay unless you let them go.")),
        h("div", null,
          h("h3", { class: "rv-sub" }, "Your current focuses"),
          currentList(data, parsed, dec),
          h("h3", { class: "rv-sub" }, "Resolved"),
          pairRows(parsed.resolved, dec.resolved, "resolved", "Nothing marked resolved this time."),
          h("h3", { class: "rv-sub" }, "New strengths"),
          pairRows(parsed.strengths, dec.strengths, "strengths", "No new strengths suggested."))),
      h("p", { class: "muted small rv-finish-note" },
        accepted + " of " + parsed.focuses.length + " suggestions accepted" +
        (undecided ? "; " + undecided + " not decided yet will be skipped" : "") +
        ". Focuses you let go move to past focuses. Active and on deck hold 3 each."),
      nav({ onclick: function () { goStep(3); } }, h("button", { type: "button", class: "btn primary", onclick: finish }, "Finish review"))
    ];
  }

  // ---------- a saved review ----------

  function namesBlock(label, list) {
    if (!list || !list.length) return null;
    return h("div", { class: "rv-accepted" }, h("p", { class: "fc-label" }, label), h("ul", null, list.map(function (t) { return h("li", null, t); })));
  }

  function textDetails(label, text, emptyText) {
    return h("details", { class: "rv-details" },
      h("summary", null, label),
      text && String(text).trim() ? h("pre", { class: "rv-pre" }, text) : h("p", { class: "muted small" }, emptyText));
  }

  function renderSaved(root, id) {
    var data = S.get();
    var r = (data.reviews || []).filter(function (x) { return x.id === id; })[0];
    var back = Pocket.screens.focus.hashLink("#focus", "text-btn", "← Back to Focus");
    if (!r) {
      root.appendChild(h("div", { class: "rv" }, ui.screenHead("Review"), ui.empty("That review isn't here any more.", back)));
      return;
    }
    var acc = r.accepted || {};
    var empty = !r.prompt && !r.response;
    root.appendChild(h("div", { class: "rv rv-saved" },
      h("p", { class: "rv-back" }, back),
      ui.screenHead("Review", D.pretty(r.date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })),
      h("div", { class: "card soft rv-summary" },
        h("p", null, r.summary || "No summary was saved."),
        r.parsed && r.parsed.connections ? h("p", { class: "muted small rv-connections" }, r.parsed.connections) : null),
      (r.messages || []).length ? h("div", { class: "note-box" }, r.messages.map(function (m) { return h("p", null, m); })) : null,
      acc.focuses || acc.strengths || acc.resolved
        ? h("div", { class: "rv-accepted-grid" },
          namesBlock("Focuses you accepted", acc.focuses),
          namesBlock("Marked resolved", acc.resolved),
          namesBlock("Strengths added", acc.strengths),
          !(acc.focuses || []).length && !(acc.resolved || []).length && !(acc.strengths || []).length
            ? h("p", { class: "muted small" }, "You didn't accept any suggestions in this review.") : null)
        : null,
      empty ? h("p", { class: "muted small" }, "This review came with your starter content, so there's no prompt or reply saved with it.") : null,
      empty ? null : h("div", { class: "rv-detail-list" },
        textDetails("Your notes", r.notes, "No notes were pasted."),
        r.extra ? textDetails("Anything else", r.extra, "") : null,
        textDetails("The prompt", r.prompt, "No prompt saved."),
        textDetails("Claude's reply", r.response, "No reply saved.")),
      h("p", { class: "rv-delete" },
        h("button", {
          type: "button", class: "text-btn small", onclick: function () {
            ui.confirm("Delete this review?", "It will be removed from your review history. Your focuses and strengths stay as they are.", "Delete", function () {
              S.quiet(function (data) { data.reviews = data.reviews.filter(function (x) { return x.id !== r.id; }); });
              location.hash = "#focus";
            });
          }
        }, "Delete this review"))));
  }

  // ---------- the screen ----------

  function render(root, rest) {
    if (rest) { renderSaved(root, decodeURIComponent(rest)); return; }
    var d = draft() || startDraft();
    var step = d.step || 1;
    if (step >= 4 && !d.parsed) step = 3;
    var body = step === 1 ? stepNotes(d) : step === 2 ? stepPrompt(d) : step === 3 ? stepReply(d) : stepDecide(d);
    root.appendChild(h("div", { class: "rv" + (step === 4 ? " rv-wide" : "") },
      h("p", { class: "rv-back" }, Pocket.screens.focus.hashLink("#focus", "text-btn", "← Focus")),
      ui.screenHead("Review", "About 10 minutes. Your draft saves as you go."),
      stepper(step),
      h("div", { class: "rv-body" }, body)));
  }

  return { render: render };
})();
