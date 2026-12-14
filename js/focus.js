/* Focus: what you're working on and why. One ranked list of focuses (each
 * just a title and a why; the top 3 are highlighted), your strengths, the Big
 * Picture goal chart, and your reviews. The review flow itself is in
 * review.js; #focus/review and #focus/review/<id> are handed to it.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.focus = (function () {
  var ui = Pocket.ui, h = ui.h, S = Pocket.store, D = Pocket.dates, P = Pocket.planner;

  var TOP = 3;          // how many are highlighted
  var MAX_LINES = 4;    // a why is at most this many lines
  var WHY_HINT = "Up to 4 lines: what the problem is, what it looks like, and what's causing it.";
  // Grid positions 0–8 of a 3×3, skipping the centre (4), map to list indexes 0–7.
  var AROUND = [0, 1, 2, 3, null, 4, 5, 6, 7];

  // Screen-only state.
  var state = { bigOpen: null, archivedOpen: false };

  // ---------- reading ----------

  function find(data, id) { return (data.focuses || []).filter(function (f) { return f.id === id; })[0] || null; }
  function archived(data) { return (data.focuses || []).filter(function (f) { return f.archived; }); }

  // A link within Pocket (#focus/review…). Set directly, so it doesn't depend
  // on h()'s check for outside links.
  function hashLink(hash, cls) {
    var a = h("a", { class: cls }, Array.prototype.slice.call(arguments, 2));
    a.setAttribute("href", hash);
    return a;
  }

  // ---------- reordering by dragging (also used by the review flow) ----------

  // keys with `from` moved just before (or after) `to`. Returns a new list.
  function moveKey(keys, from, to, after) {
    if (from === to || keys.indexOf(from) < 0 || keys.indexOf(to) < 0) return keys.slice();
    var out = keys.filter(function (k) { return k !== from; });
    out.splice(out.indexOf(to) + (after ? 1 : 0), 0, from);
    return out;
  }

  var dragging = null;   // { key, group } while a card is being dragged

  // Make a card draggable within its group. Dropping another card on it calls
  // onDrop(fromKey, thisKey, after): after is true on the card's lower half.
  function sortable(el, key, group, onDrop) {
    el.setAttribute("draggable", "true");
    function after(e) { var r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; }
    function unmark() { el.classList.remove("fc-drop-before"); el.classList.remove("fc-drop-after"); }
    function mine() { return dragging && dragging.group === group && dragging.key !== key; }
    el.addEventListener("dragstart", function (e) {
      dragging = { key: key, group: group };
      el.classList.add("dragging");
      try { e.dataTransfer.setData("text/plain", key); e.dataTransfer.effectAllowed = "move"; } catch (err) { /* older browsers */ }
    });
    el.addEventListener("dragend", function () { dragging = null; el.classList.remove("dragging"); });
    el.addEventListener("dragover", function (e) {
      if (!mine()) return;
      e.preventDefault();
      var a = after(e);
      el.classList.toggle("fc-drop-after", a);
      el.classList.toggle("fc-drop-before", !a);
    });
    el.addEventListener("dragleave", function (e) { if (!el.contains(e.relatedTarget)) unmark(); });
    el.addEventListener("drop", function (e) {
      unmark();
      if (!mine()) return;
      e.preventDefault();
      var from = dragging.key;
      dragging = null;
      onDrop(from, key, after(e));
    });
    return el;
  }

  // ---------- a focus card (also used by the review flow) ----------

  // The title and the why. opts: { cls, tools (right of the title), before, after }
  function card(title, why, opts) {
    opts = opts || {};
    return h("article", { class: "card fc-card" + (opts.cls ? " " + opts.cls : "") },
      opts.before || null,
      h("div", { class: "fc-card-head" }, h("h3", null, title), opts.tools ? h("div", { class: "fc-tools" }, opts.tools) : null),
      why ? h("p", { class: "fc-text" }, why) : null,
      opts.after || null);
  }

  // ---------- the focus editor (also used by the review flow) ----------

  // initial: { title, why }. opts: { title, saveLabel }.
  // onSave({ title, why }) returns false to keep the dialog open.
  function focusDialog(initial, onSave, opts) {
    opts = opts || {};
    initial = initial || {};
    var title = h("input", { type: "text", value: initial.title || "", placeholder: "Short name" });
    var why = h("textarea", { rows: "5" });
    why.value = initial.why || "";
    var msg = h("p", { class: "fc-msg", role: "alert", hidden: true });
    function say(text, el) { msg.textContent = text; msg.hidden = false; el.focus(); return false; }
    ui.dialog(opts.title || "Edit focus", h("div", null,
      ui.field("Title", title),
      ui.field("Why", why, WHY_HINT),
      msg
    ), [
      { label: "Cancel" },
      {
        label: opts.saveLabel || "Save", primary: true, onclick: function () {
          var t = title.value.trim();
          if (!t) return say("Give it a title.", title);
          var lines = ui.toLines(why.value);
          if (lines.length > MAX_LINES) return say("That's " + lines.length + " lines. Keep the why to " + MAX_LINES + " lines or fewer.", why);
          return onSave({ title: t, why: lines.join("\n") });
        }
      }
    ], { wide: true });
  }

  // ---------- changing the list ----------

  // fn(list) rearranges your (not archived) focuses in place; archived ones stay after them.
  function rearrange(fn) {
    S.change(function (data) {
      var list = P.focusList(data);
      fn(list);
      data.focuses = list.concat(archived(data));
    });
  }

  function moveFocus(fromId, toId, after) {
    rearrange(function (list) {
      var byId = {};
      list.forEach(function (f) { byId[f.id] = f; });
      moveKey(list.map(function (f) { return f.id; }), fromId, toId, after).forEach(function (id, i) { list[i] = byId[id]; });
    });
  }

  function addFocus() {
    focusDialog({}, function (fields) {
      rearrange(function (list) { list.push({ id: S.uid("fc"), title: fields.title, why: fields.why, archived: false }); });
    }, { title: "Add a focus", saveLabel: "Add" });
  }

  function editFocus(focus) {
    focusDialog(focus, function (fields) {
      S.change(function (data) {
        var f = find(data, focus.id);
        if (f) { f.title = fields.title; f.why = fields.why; }
      });
    });
  }

  // Archived ones go last, so the newest archived is at the very end.
  function archive(focus) {
    S.change(function (data) {
      var f = find(data, focus.id);
      if (!f) return;
      f.archived = true;
      data.focuses = data.focuses.filter(function (x) { return x !== f; }).concat([f]);
    });
    ui.toast("Archived. It's under Archived, below your list.");
  }

  function bringBack(focus) {
    S.change(function (data) {
      var f = find(data, focus.id);
      if (!f) return;
      f.archived = false;
      data.focuses = P.focusList(data).filter(function (x) { return x !== f; }).concat([f], archived(data));
    });
    ui.toast("Back on your list, at the bottom.");
  }

  // ---------- the list ----------

  function focusCard(f, i, count) {
    return sortable(card(f.title, f.why, {
      cls: i < TOP ? "hi" : "fc-quiet",
      tools: [
        ui.orderButtons(i, count, function (d) { rearrange(function (list) { ui.move(list, i, d); }); }, f.title),
        ui.menuButton([
          { label: "Edit", onclick: function () { editFocus(f); } },
          { label: "Archive", onclick: function () { archive(f); } }
        ], "Options for " + f.title)
      ]
    }), f.id, "focus", moveFocus);
  }

  function archivedList(data) {
    var list = archived(data).reverse();   // newest archived first
    if (!list.length) return null;
    var details = h("details", { class: "fc-past fc-archived", open: state.archivedOpen },
      h("summary", null, "Archived (" + list.length + ")"),
      h("div", { class: "rows" }, list.map(function (f) {
        return h("div", { class: "row" },
          h("div", { class: "row-main" }, h("div", { class: "row-title" }, f.title)),
          h("div", { class: "row-actions" },
            h("button", { type: "button", class: "text-btn small", onclick: function () { bringBack(f); } }, "bring back"),
            h("button", {
              type: "button", class: "x-btn", title: "Delete for good", "aria-label": "Delete " + f.title + " for good",
              onclick: function () {
                ui.confirm("Delete this focus for good?", "\"" + f.title + "\" will be gone from your archived focuses. Saved reviews keep their own copy.", "Delete", function () {
                  S.change(function (data) { data.focuses = data.focuses.filter(function (x) { return x.id !== f.id; }); });
                });
              }
            }, "×")));
      })));
    details.addEventListener("toggle", function () { state.archivedOpen = details.open; });
    return details;
  }

  function focusSection(data) {
    var list = P.focusList(data);
    function addBtn() { return h("button", { type: "button", class: "btn small", onclick: addFocus }, "Add a focus"); }
    return ui.section("Focuses", {
      class: "fc-section",
      hint: "Most important first; the top 3 are highlighted. Drag a card to reorder.",
      right: list.length ? addBtn() : null
    },
      list.length
        ? h("div", { class: "fc-list" }, list.map(function (f, i) { return focusCard(f, i, list.length); }))
        : ui.empty("No focuses yet. Add one, or start a review to choose them.", addBtn()),
      archivedList(data));
  }

  // ---------- strengths ----------

  function strengthDialog(st) {
    var title = h("input", { type: "text", value: st ? st.title : "", placeholder: "What you're good at" });
    var evidence = h("input", { type: "text", value: st ? st.evidence : "", placeholder: "optional: who said it, or when you noticed" });
    ui.dialog(st ? "Edit strength" : "Add a strength", h("div", null, ui.field("Strength", title), ui.field("Evidence", evidence)), [
      { label: "Cancel" },
      {
        label: st ? "Save" : "Add", primary: true, onclick: function () {
          var t = title.value.trim();
          if (!t) { title.focus(); return false; }
          S.change(function (data) {
            if (!data.strengths) data.strengths = [];
            var x = st && data.strengths.filter(function (s) { return s.id === st.id; })[0];
            if (x) { x.title = t; x.evidence = evidence.value.trim(); } else data.strengths.push({ id: S.uid("st"), title: t, evidence: evidence.value.trim() });
          });
        }
      }
    ]);
  }

  function strengthsSection(data) {
    var list = data.strengths || [];
    return ui.section("Strengths", {
      hint: "Seeing progress matters.",
      right: h("button", { type: "button", class: "btn small ghost", onclick: function () { strengthDialog(null); } }, "Add")
    }, list.length
      ? h("div", { class: "rows" }, list.map(function (st, i) {
        return h("div", { class: "row" },
          h("div", { class: "row-main" }, h("div", { class: "row-title" }, st.title), st.evidence ? h("div", { class: "row-sub" }, st.evidence) : null),
          h("div", { class: "row-actions" },
            ui.orderButtons(i, list.length, function (d) { S.change(function (data) { ui.move(data.strengths, i, d); }); }, st.title),
            h("button", { type: "button", class: "text-btn small", onclick: function () { strengthDialog(st); } }, "edit"),
            h("button", {
              type: "button", class: "x-btn", title: "Delete", "aria-label": "Delete " + st.title,
              onclick: function () {
                ui.confirm("Delete this strength?", "\"" + st.title + "\" will be removed.", "Delete", function () {
                  S.change(function (data) { data.strengths = data.strengths.filter(function (s) { return s.id !== st.id; }); });
                });
              }
            }, "×")));
      }))
      : h("p", { class: "muted small" }, "No strengths listed yet. Add one you've noticed."));
  }

  // ---------- the Big Picture ----------

  function editCell(label, value, save) {
    var inp = h("textarea", { rows: "2" });
    inp.value = value || "";
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); box.querySelector(".btn.primary").click(); } });
    var box = ui.dialog(label, h("div", null, inp), [
      { label: "Cancel" },
      { label: "Save", primary: true, onclick: function () { var v = inp.value.replace(/\s+/g, " ").trim(); S.change(function (data) { save(data.bigPicture, v); }); } }
    ]);
  }

  function cell(text, cls, label, save) {
    return h("button", {
      type: "button", class: "bp-cell" + (cls ? " " + cls : "") + (text ? "" : " bp-blank"),
      title: "Edit", "aria-label": label + (text ? ": " + text : " (empty)"),
      onclick: function () { editCell(label, text, save); }
    }, text || "+");
  }

  function ensureBig(data) {
    var bp = data.bigPicture || { center: "", themes: [] };
    for (var i = 0; i < 8; i++) {
      if (!bp.themes[i]) bp.themes[i] = { title: "", cells: [] };
      for (var j = 0; j < 8; j++) if (bp.themes[i].cells[j] == null) bp.themes[i].cells[j] = "";
    }
    return bp;
  }

  function bigPicture(data) {
    if (!data.bigPicture) data.bigPicture = { center: "", themes: [] };
    var bp = ensureBig(data);
    function setTheme(t) { return function (b, v) { ensureBigOn(b); b.themes[t].title = v; }; }
    function ensureBigOn(b) { for (var i = 0; i < 8; i++) { if (!b.themes[i]) b.themes[i] = { title: "", cells: [] }; } }
    var blocks = [];
    for (var b = 0; b < 9; b++) {
      var cells = [];
      for (var c = 0; c < 9; c++) {
        if (b === 4) {
          if (c === 4) cells.push(cell(bp.center, "bp-goal", "Main goal", function (x, v) { x.center = v; }));
          else cells.push(cell(bp.themes[AROUND[c]].title, "bp-theme", "Theme " + (AROUND[c] + 1), setTheme(AROUND[c])));
        } else {
          var t = AROUND[b];
          if (c === 4) cells.push(cell(bp.themes[t].title, "bp-theme bp-hub", "Theme " + (t + 1), setTheme(t)));
          else {
            cells.push(cell(bp.themes[t].cells[AROUND[c]], "", (bp.themes[t].title || "Theme " + (t + 1)) + ", cell " + (AROUND[c] + 1),
              (function (t2, c2) { return function (x, v) { ensureBigOn(x); x.themes[t2].cells[c2] = v; }; })(t, AROUND[c])));
          }
        }
      }
      blocks.push(h("div", { class: "bp-block" + (b === 4 ? " bp-centre" : "") }, cells));
    }
    if (state.bigOpen == null) state.bigOpen = !(window.matchMedia && window.matchMedia("(max-width: 760px)").matches);
    var details = h("details", { class: "bp", open: state.bigOpen },
      h("summary", null, h("span", { class: "bp-summary-title" }, "Big Picture"), h("span", { class: "muted small" }, " · your goal chart. Click any square to edit it.")),
      h("div", { class: "bp-wrap" }, h("div", { class: "bp-grid" }, blocks)));
    details.addEventListener("toggle", function () { state.bigOpen = details.open; });
    return h("section", { class: "section" }, details);
  }

  // ---------- reviews ----------

  function firstSentence(text) {
    var t = String(text || "").trim();
    var m = t.match(/^.*?[.!?](\s|$)/);
    return m ? m[0].trim() : t;
  }

  function reviewSection(data) {
    var list = (data.reviews || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    var draft = data.reviewDraft;
    return ui.section("Reviews", { hint: "Every 2–3 months: paste your notes, ask Claude, decide what to keep." },
      h("div", { class: "fc-review-start" },
        hashLink("#focus/review", "btn primary", draft ? "Continue your review" : "Start a review"),
        h("span", { class: "muted small" }, "About 10 minutes.")),
      list.length
        ? h("div", { class: "rows fc-history" }, list.map(function (r) {
          return hashLink("#focus/review/" + encodeURIComponent(r.id), "row fc-history-row",
            h("span", { class: "fc-history-date" }, D.short(r.date)),
            h("span", { class: "row-main row-sub" }, firstSentence(r.summary) || "No summary saved."),
            h("span", { class: "fc-go", "aria-hidden": "true" }, "→"));
        }))
        : h("p", { class: "muted small" }, "No reviews yet. Your first one will show up here."));
  }

  function dueNote(data) {
    var due = Pocket.reviewLogic.dueForReview(data);
    if (!due.due || data.reviewDraft) return null;
    return h("div", { class: "banner fc-due" },
      h("span", null, "Time for a review. ", h("span", { class: "muted" }, due.last ? "It's been " + due.weeks + " weeks." : "You haven't done one yet.")),
      hashLink("#focus/review", "btn small", "Start a review"));
  }

  // ---------- the screen ----------

  function render(root, arg) {
    arg = arg || "";
    if (arg === "review" || arg.indexOf("review/") === 0) {
      Pocket.review.render(root, arg.slice("review".length).replace(/^\//, ""));
      return;
    }
    var data = S.get();
    if (!data.focuses) data.focuses = [];
    root.appendChild(h("div", { class: "focus" },
      ui.screenHead("Focus", "What you're working on, and why."),
      dueNote(data),
      focusSection(data),
      strengthsSection(data),
      bigPicture(data),
      reviewSection(data)));
  }

  return { render: render, focusDialog: focusDialog, card: card, sortable: sortable, moveKey: moveKey, hashLink: hashLink };
})();
