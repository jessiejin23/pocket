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

  function F() { return Pocket.screens.focus; }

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

  // decisions: {
  //   states:    one per suggestion: "accepted", "skipped", or null (not decided: skipped at the end)
  //   edited:    one per suggestion: { title, why } once you've edited it, else null
  //   keep:      { focusId: true | false }   Keep / Archive for your current focuses
  //   order:     the list as you arranged it: "s:<index>" for a suggestion, "f:<id>" for a current focus
  //   strengths: one per parsed.strengths: true, false or null
  //   resolved:  one per parsed.resolved: true, false or null
  // }
  // A current focus with the same title as a suggestion you haven't skipped
  // isn't shown: the suggestion updates it.

  function current(data) { return Pocket.planner.focusList(data); }

  function freshDecisions(parsed, data) {
    var cur = current(data), used = {}, order = [];
    parsed.focuses.forEach(function (p, i) {
      order.push("s:" + i);
      // Your focus with the same title waits under it, for if you skip the suggestion.
      var m = matchOf(cur, p.title, used);
      if (m) { used[m.id] = true; order.push("f:" + m.id); }
    });
    cur.forEach(function (f) { if (!used[f.id]) order.push("f:" + f.id); });
    return {
      states: parsed.focuses.map(function () { return null; }),
      edited: parsed.focuses.map(function () { return null; }),
      keep: {},
      order: order,
      strengths: parsed.strengths.map(function () { return null; }),
      resolved: parsed.resolved.map(function () { return null; })
    };
  }

  // Decisions from an older draft (or none yet) start afresh.
  function usable(dec, parsed) {
    return !!dec && Array.isArray(dec.order) && Array.isArray(dec.states) && dec.states.length === parsed.focuses.length &&
      Array.isArray(dec.edited) && !!dec.keep && Array.isArray(dec.strengths) && Array.isArray(dec.resolved);
  }

  function setDecision(fn) {
    S.change(function (data) {
      var x = data.reviewDraft;
      if (x && x.decisions) fn(x.decisions, data, x.parsed);
    });
  }

  function suggestionFor(parsed, dec, i) { return dec.edited[i] || parsed.focuses[i]; }

  function matchOf(list, title, taken) {
    return list.filter(function (f) { return !taken[f.id] && R.sameTitle(f.title, title); })[0] || null;
  }

  // The order as you arranged it, without focuses that have gone, plus any added since.
  function orderOf(data, parsed, dec) {
    var ids = {}, seen = {};
    current(data).forEach(function (f) { ids[f.id] = true; });
    var out = dec.order.filter(function (k) {
      if (seen[k]) return false;
      seen[k] = true;
      return k.indexOf("f:") === 0 ? !!ids[k.slice(2)] : +k.slice(2) < parsed.focuses.length;
    });
    parsed.focuses.forEach(function (p, i) { if (!seen["s:" + i]) out.push("s:" + i); });
    current(data).forEach(function (f) { if (!seen["f:" + f.id]) out.push("f:" + f.id); });
    return out;
  }

  // Current focuses a suggestion updates: { id: true }. Only accepted
  // suggestions count when acceptedOnly; otherwise all but skipped ones.
  function updatedIds(data, parsed, dec, order, acceptedOnly) {
    var cur = current(data), ids = {};
    order.forEach(function (k) {
      if (k.indexOf("s:") !== 0) return;
      var i = +k.slice(2), st = dec.states[i];
      if (st === "skipped" || (acceptedOnly && st !== "accepted")) return;
      var m = matchOf(cur, suggestionFor(parsed, dec, i).title, ids) || matchOf(cur, parsed.focuses[i].title, ids);
      if (m) ids[m.id] = true;
    });
    return ids;
  }

  // Did Claude list this focus as resolved? With `dec`: only if you accepted that.
  function listedResolved(parsed, f, dec) {
    return parsed.resolved.some(function (r, i) { return (!dec || dec.resolved[i]) && R.sameTitle(r.title, f.title); });
  }

  // Kept unless you archive it, or it's one you accepted as resolved.
  function keeps(parsed, dec, f) {
    if (Object.prototype.hasOwnProperty.call(dec.keep, f.id)) return dec.keep[f.id];
    return !listedResolved(parsed, f, dec);
  }

  function finish() {
    var d = draft();
    var data = S.get();
    var parsed = d.parsed, dec = d.decisions;
    var order = orderOf(data, parsed, dec);
    var updated = updatedIds(data, parsed, dec, order, true);
    var byId = {};
    current(data).forEach(function (f) { byId[f.id] = f; });
    var list = [];
    order.forEach(function (k) {
      if (k.indexOf("s:") === 0) {
        var i = +k.slice(2);
        if (dec.states[i] !== "accepted") return;
        var s = suggestionFor(parsed, dec, i);
        list.push({ suggestion: i, title: s.title, why: s.why });
        return;
      }
      var f = byId[k.slice(2)];
      if (f && !updated[f.id] && keeps(parsed, dec, f)) list.push({ id: f.id });
    });
    var result;
    S.quiet(function (data) {
      result = R.applyReview(data, {
        date: D.today(), notes: d.notes, extra: d.extra, prompt: d.prompt, response: d.response, parsed: parsed,
        decisions: { focuses: list, strengths: dec.strengths.map(Boolean), resolved: dec.resolved.map(Boolean) }
      });
    });
    location.hash = "#focus/review/" + encodeURIComponent(result.review.id);
    ui.toast("Review saved.");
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
        if (!same || !usable(x.decisions, res.value)) x.decisions = freshDecisions(res.value, data);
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

  function choice(label, on, onclick) {
    return h("button", { type: "button", class: "btn small" + (on ? " primary" : ""), "aria-pressed": on ? "true" : "false", onclick: onclick }, label);
  }

  function suggestionCard(parsed, dec, i, tools) {
    var s = suggestionFor(parsed, dec, i);
    var st = dec.states[i];
    function toggle(to) { return function () { setDecision(function (d) { d.states[i] = d.states[i] === to ? null : to; }); }; }
    return F().card(s.title, s.why, {
      cls: st === "accepted" ? "hi" : (st === "skipped" ? "rv-out" : ""),
      tools: tools,
      after: h("div", { class: "rv-choice" },
        choice("Accept", st === "accepted", toggle("accepted")),
        h("button", {
          type: "button", class: "btn small", onclick: function () {
            F().focusDialog({ title: s.title, why: s.why }, function (f) {
              setDecision(function (d) {
                d.edited[i] = { title: f.title, why: f.why };
                d.states[i] = "accepted";
              });
            }, { title: "Edit this suggestion", saveLabel: "Accept" });
          }
        }, "Edit"),
        choice("Skip", st === "skipped", toggle("skipped")))
    });
  }

  function currentCard(parsed, dec, f, tools) {
    var keep = keeps(parsed, dec, f);
    function set(v) { return function () { setDecision(function (d) { d.keep[f.id] = v; }); }; }
    return F().card(f.title, f.why, {
      cls: keep ? "hi" : "rv-out",
      tools: tools,
      before: h("p", { class: "rv-label" }, listedResolved(parsed, f) ? "Your current focus. Claude says it's resolved." : "Your current focus."),
      after: h("div", { class: "rv-choice" }, choice("Keep", keep, set(true)), choice("Archive", !keep, set(false)))
    });
  }

  // Claude's suggestions in ranked order, then your current focuses it didn't
  // suggest, all in one list you can reorder.
  function decideList(data, parsed, dec) {
    var order = orderOf(data, parsed, dec);
    var hidden = updatedIds(data, parsed, dec, order, false);
    var byId = {};
    current(data).forEach(function (f) { byId[f.id] = f; });
    var keys = order.filter(function (k) { return k.indexOf("s:") === 0 || !hidden[k.slice(2)]; });
    if (!keys.length) return h("p", { class: "muted small" }, "Claude didn't suggest any focuses, and you have none right now.");

    function drop(from, to, after) {
      setDecision(function (d, data, parsed) { d.order = F().moveKey(orderOf(data, parsed, d), from, to, after); });
    }
    function shift(k, delta) {
      var other = keys[keys.indexOf(k) + delta];
      if (!other) return;
      setDecision(function (d, data, parsed) {
        var o = orderOf(data, parsed, d), a = o.indexOf(k), b = o.indexOf(other);
        o[a] = other; o[b] = k;
        d.order = o;
      });
    }

    return h("div", { class: "fc-list rv-list" }, keys.map(function (k, j) {
      var isSugg = k.indexOf("s:") === 0;
      var title = isSugg ? suggestionFor(parsed, dec, +k.slice(2)).title : byId[k.slice(2)].title;
      var tools = ui.orderButtons(j, keys.length, function (delta) { shift(k, delta); }, title);
      var el = isSugg ? suggestionCard(parsed, dec, +k.slice(2), tools) : currentCard(parsed, dec, byId[k.slice(2)], tools);
      return F().sortable(el, k, "review", drop);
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
    var parsed = d.parsed, dec = d.decisions;
    if (!usable(dec, parsed)) {
      dec = freshDecisions(parsed, data);
      S.quiet(function (data) { if (data.reviewDraft) data.reviewDraft.decisions = dec; });
    }
    var undecided = dec.states.filter(function (x) { return !x; }).length;
    var accepted = dec.states.filter(function (x) { return x === "accepted"; }).length;
    return [
      h("h2", { class: "rv-h" }, "Decide what to keep"),
      parsed.summary ? h("div", { class: "card soft rv-summary" },
        h("p", null, parsed.summary),
        parsed.connections ? h("p", { class: "muted small rv-connections" }, parsed.connections) : null) : null,
      h("div", { class: "rv-part" },
        h("h3", { class: "rv-sub" }, "Your focuses"),
        h("p", { class: "muted small rv-lead" }, "Claude's suggestions come first, most important first: accept, edit or skip each one. Your current focuses it didn't suggest are below them: keep or archive them. Drag to put the list in the order you want."),
        decideList(data, parsed, dec)),
      h("div", { class: "rv-part" },
        h("h3", { class: "rv-sub" }, "Resolved"),
        pairRows(parsed.resolved, dec.resolved, "resolved", "Nothing marked resolved this time.")),
      h("div", { class: "rv-part" },
        h("h3", { class: "rv-sub" }, "New strengths"),
        pairRows(parsed.strengths, dec.strengths, "strengths", "No new strengths suggested.")),
      h("p", { class: "muted small rv-finish-note" },
        accepted + " of " + parsed.focuses.length + " suggestions accepted" +
        (undecided ? "; " + undecided + " not decided yet will be skipped" : "") +
        ". Focuses you archive go to Archived on the Focus tab."),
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
    var back = F().hashLink("#focus", "text-btn", "← Back to Focus");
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
    root.appendChild(h("div", { class: "rv" },
      h("p", { class: "rv-back" }, F().hashLink("#focus", "text-btn", "← Focus")),
      ui.screenHead("Review", "About 10 minutes. Your draft saves as you go."),
      stepper(step),
      h("div", { class: "rv-body" }, body)));
  }

  return { render: render };
})();
