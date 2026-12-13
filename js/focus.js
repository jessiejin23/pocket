/* Focus: what you're working on and why. Active focuses (at most 3), the
 * next ones on deck (at most 3), your strengths, the Big Picture goal chart,
 * past focuses, and your reviews. The review flow itself is in review.js;
 * #focus/review and #focus/review/<id> are handed to it.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.focus = (function () {
  var ui = Pocket.ui, h = ui.h, S = Pocket.store, D = Pocket.dates;

  var MAX = 3;   // active and on deck each hold this many
  var SEVERITIES = [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }];
  var TRENDS = [{ value: "new", label: "New" }, { value: "ongoing", label: "Ongoing" }, { value: "improving", label: "Improving" }];
  var STATUS_NAME = { active: "active", onDeck: "on deck", archived: "past" };
  // Grid positions 0–8 of a 3×3, skipping the centre (4), map to list indexes 0–7.
  var AROUND = [0, 1, 2, 3, null, 4, 5, 6, 7];

  // Screen-only state.
  var state = { bigOpen: null };

  // ---------- reading ----------

  function byOrder(a, b) { return (a.order || 0) - (b.order || 0); }
  function withStatus(data, status) {
    return (data.focuses || []).filter(function (f) { return f.status === status; }).sort(byOrder);
  }
  function find(data, id) { return (data.focuses || []).filter(function (f) { return f.id === id; })[0] || null; }

  // A link within Pocket (#focus/review…). Set directly, so it doesn't depend
  // on h()'s check for outside links.
  function hashLink(hash, cls) {
    var a = h("a", { class: cls }, Array.prototype.slice.call(arguments, 2));
    a.setAttribute("href", hash);
    return a;
  }

  // ---------- the focus editor (also used by the review flow) ----------

  // initial: { title, why, rootCause, cue, drills, severity, trend, tags, status }
  // opts: { title, saveLabel, askStatus } — onSave(fields) returns false to keep the dialog open.
  function focusDialog(initial, onSave, opts) {
    opts = opts || {};
    initial = initial || {};
    var f = {
      title: h("input", { type: "text", value: initial.title || "", placeholder: "Short name" }),
      cue: h("input", { type: "text", value: initial.cue || "", placeholder: "One short line to think about in class" }),
      why: h("textarea", { rows: "3", placeholder: "What you noticed, and where" }),
      rootCause: h("input", { type: "text", value: initial.rootCause || "", placeholder: "optional" }),
      drills: h("textarea", { rows: "4", placeholder: "One drill per line" }),
      severity: ui.select(SEVERITIES, initial.severity || "medium"),
      trend: ui.select(TRENDS.concat(initial.trend === "resolved" ? [{ value: "resolved", label: "Resolved" }] : []), initial.trend || "new"),
      tags: h("input", { type: "text", value: (initial.tags || []).join(", "), placeholder: "e.g. arms, texture" }),
      status: ui.select([{ value: "active", label: "Active" }, { value: "onDeck", label: "On deck" }], initial.status === "onDeck" ? "onDeck" : "active")
    };
    f.why.value = initial.why || "";
    f.drills.value = ui.fromLines(initial.drills);
    ui.dialog(opts.title || "Edit focus", h("div", null,
      ui.field("Title", f.title),
      ui.field("In-class cue", f.cue),
      ui.field("Why", f.why),
      ui.field("Root cause", f.rootCause),
      ui.field("Drills", f.drills),
      h("div", { class: "form-grid" },
        ui.field("Severity", f.severity),
        ui.field("Trend", f.trend),
        opts.askStatus ? ui.field("Put it", f.status) : null),
      ui.field("Tags", f.tags, "Separate with commas. Freestyle cards with a matching tag count as cards for this focus.")
    ), [
      { label: "Cancel" },
      {
        label: opts.saveLabel || "Save", primary: true, onclick: function () {
          var title = f.title.value.trim();
          if (!title) { f.title.focus(); return false; }
          return onSave({
            title: title, cue: f.cue.value.trim(), why: f.why.value.trim(), rootCause: f.rootCause.value.trim(),
            drills: ui.toLines(f.drills.value), severity: f.severity.value, trend: f.trend.value,
            tags: f.tags.value.split(",").map(function (t) { return t.trim(); }).filter(Boolean),
            status: f.status.value
          });
        }
      }
    ], { wide: true });
  }

  // ---------- moving focuses between active, on deck and past ----------

  // Pick one from a list: onPick(focus). Cancel does nothing.
  function chooseDialog(title, message, list, onPick) {
    ui.dialog(title, h("div", null,
      h("p", { class: "muted" }, message),
      h("div", { class: "fc-choose" }, list.map(function (x) {
        return h("button", { type: "button", class: "btn", onclick: function () { ui.closeDialog(); onPick(x); } }, x.title);
      }))
    ), [{ label: "Cancel" }]);
  }

  // moves: [[focus, status, order?]]. A focus not yet in the data is added.
  // order 0 puts it first; no order puts it last. Lists are renumbered after.
  function commit(moves, message) {
    S.change(function (data) {
      moves.forEach(function (m) {
        var f = find(data, m[0].id);
        if (!f) { f = m[0]; data.focuses.push(f); }
        var status = m[1];
        if (f.status !== status) {
          f.status = status;
          f.archivedAt = status === "archived" ? D.today() : null;
          f.order = m[2] != null ? m[2] - 0.5 : 1000;
        } else if (m[2] != null) f.order = m[2] - 0.5;
      });
      ["active", "onDeck", "archived"].forEach(function (st) {
        withStatus(data, st).forEach(function (f, i) { f.order = i + 1; });
      });
    });
    if (message) ui.toast(message);
  }

  // Put a focus into a list, asking about the caps when a list is full.
  function place(focus, status) {
    var data = S.get();
    function others(st) { return withStatus(data, st).filter(function (x) { return x.id !== focus.id; }); }
    if (status === "archived") return commit([[focus, "archived"]], "Moved to past focuses.");
    if (status === "onDeck") {
      var deck = others("onDeck");
      if (deck.length < MAX) return commit([[focus, "onDeck"]]);
      return chooseDialog("On deck is full", "On deck holds 3. Which one should be archived to make room?", deck, function (out) {
        commit([[focus, "onDeck", out.order], [out, "archived"]], out.title + " moved to past focuses.");
      });
    }
    var active = others("active");
    if (active.length < MAX) return commit([[focus, "active"]]);
    chooseDialog("Already 3 active", "You already have 3 active focuses. Which one moves to on deck?", active, function (out) {
      var deck = others("onDeck");
      if (deck.length < MAX) return commit([[focus, "active", out.order], [out, "onDeck", 0]], out.title + " is on deck now.");
      chooseDialog("On deck is full", "On deck holds 3 too. Which one should be archived?", deck, function (arch) {
        commit([[focus, "active", out.order], [out, "onDeck", 0], [arch, "archived"]], out.title + " is on deck; " + arch.title + " is in past focuses.");
      });
    });
  }

  function reorder(focus, delta) {
    S.change(function (data) {
      var list = withStatus(data, focus.status);
      var i = list.map(function (x) { return x.id; }).indexOf(focus.id);
      if (ui.move(list, i, delta)) list.forEach(function (x, j) { x.order = j + 1; });
    });
  }

  function editFocus(focus) {
    focusDialog(focus, function (fields) {
      S.change(function (data) {
        var f = find(data, focus.id);
        if (!f) return;
        ["title", "cue", "why", "rootCause", "drills", "severity", "trend", "tags"].forEach(function (k) { f[k] = fields[k]; });
      });
    });
  }

  function addFocus(status) {
    focusDialog({ status: status || "active", trend: "new", severity: "medium" }, function (fields) {
      var f = {
        id: S.uid("fc"), status: "new", order: 1000, title: fields.title, severity: fields.severity, trend: fields.trend,
        why: fields.why, rootCause: fields.rootCause, cue: fields.cue, drills: fields.drills, tags: fields.tags,
        since: D.today(), archivedAt: null
      };
      setTimeout(function () { place(f, fields.status); }, 0);
    }, { title: "Add a focus", saveLabel: "Add", askStatus: true });
  }

  // ---------- pieces ----------

  function tags(f) {
    return [
      f.severity ? h("span", { class: "tag fc-sev-" + f.severity }, f.severity) : null,
      f.trend ? h("span", { class: "tag" }, f.trend) : null
    ];
  }

  function focusMenu(f, count, i) {
    return ui.menuButton([
      { label: "Edit", onclick: function () { editFocus(f); } },
      f.status === "active" ? { label: "Move to on deck", onclick: function () { place(f, "onDeck"); } } : null,
      f.status === "onDeck" ? { label: "Make active", onclick: function () { place(f, "active"); } } : null,
      i > 0 ? { label: "Move up", onclick: function () { reorder(f, -1); } } : null,
      i < count - 1 ? { label: "Move down", onclick: function () { reorder(f, 1); } } : null,
      { label: "Archive", onclick: function () { place(f, "archived"); } }
    ], "Options for " + f.title);
  }

  function activeCard(f, i, count) {
    return h("article", { class: "card hi fc-card" },
      h("div", { class: "fc-card-head" },
        h("div", { class: "fc-card-title" }, h("span", { class: "fc-num" }, String(i + 1)), h("h3", null, f.title)),
        focusMenu(f, count, i)),
      h("div", { class: "fc-tags" }, tags(f)),
      f.cue ? h("p", { class: "fc-cue" }, h("b", null, "In class: "), f.cue) : null,
      f.why ? h("p", { class: "fc-why" }, f.why) : null,
      f.rootCause ? h("p", { class: "fc-root" }, h("b", null, "Root cause: "), f.rootCause) : null,
      f.drills && f.drills.length ? h("div", { class: "fc-drills" },
        h("p", { class: "fc-label" }, "Drills"),
        h("ul", null, f.drills.map(function (d) { return h("li", null, d); }))) : null,
      f.tags && f.tags.length ? h("div", { class: "chips fc-chips", title: "Freestyle cards with these tags count as cards for this focus" },
        f.tags.map(function (t) { return h("span", { class: "chip" }, t); })) : null);
  }

  function deckCard(f, i, count) {
    return h("article", { class: "card soft fc-deck" },
      h("div", { class: "fc-card-head" }, h("h3", null, f.title), focusMenu(f, count, i)),
      h("div", { class: "fc-tags" }, tags(f)),
      f.cue ? h("p", { class: "fc-deck-cue" }, f.cue) : null,
      h("div", { class: "fc-deck-actions" },
        h("button", { type: "button", class: "btn small", onclick: function () { place(f, "active"); } }, "Make active")));
  }

  function activeSection(data) {
    var list = withStatus(data, "active");
    return ui.section("Active focuses", {
      hint: "Up to 3. Their cues show on Today.",
      right: h("button", { type: "button", class: "btn small", onclick: function () { addFocus("active"); } }, "Add a focus")
    }, list.length
      ? h("div", { class: "fc-active" }, list.map(function (f, i) { return activeCard(f, i, list.length); }))
      : ui.empty("No active focuses. Add one, or start a review to choose them.",
        h("button", { type: "button", class: "btn small", onclick: function () { addFocus("active"); } }, "Add a focus")));
  }

  function deckSection(data) {
    var list = withStatus(data, "onDeck");
    return ui.section("On deck", {
      hint: "The next ones up, up to 3.",
      right: h("button", { type: "button", class: "btn small ghost", onclick: function () { addFocus("onDeck"); } }, "Add")
    }, list.length
      ? h("div", { class: "fc-decklist" }, list.map(function (f, i) { return deckCard(f, i, list.length); }))
      : h("p", { class: "muted small" }, "Nothing on deck. Add the next thing you'd like to work on."));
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

  // ---------- past focuses and reviews ----------

  function pastSection(data) {
    var list = withStatus(data, "archived").sort(function (a, b) { return (b.archivedAt || "") < (a.archivedAt || "") ? -1 : 1; });
    if (!list.length) return null;
    return h("section", { class: "section" },
      h("details", { class: "fc-past" },
        h("summary", null, "Past focuses (" + list.length + ")"),
        h("div", { class: "rows" }, list.map(function (f) {
          return h("div", { class: "row" },
            h("div", { class: "row-main" },
              h("div", { class: "row-title" }, f.title),
              h("div", { class: "row-sub" }, [f.trend ? "final trend: " + f.trend : null, f.archivedAt ? "archived " + D.short(f.archivedAt) : null].filter(Boolean).join(" · "))),
            h("div", { class: "row-actions" },
              h("button", { type: "button", class: "text-btn small", onclick: function () { place(f, "onDeck"); } }, "bring back to on deck"),
              h("button", {
                type: "button", class: "x-btn", title: "Delete for good", "aria-label": "Delete " + f.title + " for good",
                onclick: function () {
                  ui.confirm("Delete this focus for good?", "\"" + f.title + "\" will be gone from past focuses. Saved reviews keep their own copy.", "Delete", function () {
                    S.change(function (data) { data.focuses = data.focuses.filter(function (x) { return x.id !== f.id; }); });
                  });
                }
              }, "×")));
        }))));
  }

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
      activeSection(data),
      h("div", { class: "fc-two" }, deckSection(data), strengthsSection(data)),
      bigPicture(data),
      pastSection(data),
      reviewSection(data)));
  }

  return { render: render, focusDialog: focusDialog, place: place, hashLink: hashLink, STATUS_NAME: STATUS_NAME };
})();
