/* Library: everything the plan draws from, in four parts.
 *   Conditioning  the current training block, routines, the exercise library, the inbox
 *   Foundations   curricula: lists of moves, each not started → learning → solid
 *   Freestyle     the card deck
 *   Choreos       want to learn → drilling → polished
 * Nothing here is the plan itself. The weekly templates (Settings) decide
 * what happens on each day; they pull routines, curricula, cards and
 * choreos from here.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.library = (function () {
  var ui = Pocket.ui, h = ui ? ui.h : null;
  var S = Pocket.store, D = Pocket.dates, P = Pocket.planner;

  var TABS = [
    { id: "conditioning", label: "Conditioning" },
    { id: "foundations", label: "Foundations" },
    { id: "freestyle", label: "Freestyle" },
    { id: "choreos", label: "Choreos" }
  ];
  var STANDARD_TAGS = ["strength", "plyo/power", "stamina", "core", "mobility", "warm-up"];
  var STATES = ["new", "learning", "solid"];
  var STATE_LABEL = { "new": "not started", learning: "learning", solid: "solid" };
  var LISTS = [
    { id: "want", label: "Want to learn", empty: "Nothing here yet. Add a choreo you want to learn." },
    { id: "drilling", label: "Drilling", empty: "Nothing drilling yet. Add a choreo from your last class." },
    { id: "polished", label: "Polished", empty: "Nothing polished yet. Move a choreo here when it feels clean." }
  ];
  var SHOW_ITEMS = 8;   // a longer curriculum folds up to this many items

  // Screen-only state (not saved).
  var state = {
    search: "", tag: null, showArchived: false,
    open: {},        // curriculum id → showing every item
    notesOpen: {},   // choreo id → showing every fix note
    draft: { title: "", link: "", dose: "", note: "" },   // the inbox quick-add form
    focusAfter: null // a CSS selector to focus after the next redraw
  };
  var dragId = null;  // the choreo being dragged

  // ---------- small helpers (no screen needed; the tests use these) ----------

  function find(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function indexOf(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return i;
    return -1;
  }
  function byName(a, b) { return String(a.name).localeCompare(String(b.name)); }
  function uniq(list) {
    var seen = {};
    return list.filter(function (x) { if (!x || seen[x]) return false; seen[x] = true; return true; });
  }
  function shortDay(wd) { return D.WEEKDAY_NAMES[wd].slice(0, 3); }

  // Where something is used in the weekly templates: ["on Mon, Wed in <season>", "every day in <season>"].
  // match(slot) is checked against every slot and its "or…" alternative.
  function usage(data, match) {
    var out = [];
    (data.seasons || []).forEach(function (s) {
      var days = D.WEEKDAYS.filter(function (wd) {
        return ((s.week && s.week[wd]) || []).some(function (slot) { return match(slot) || (slot.alt && match(slot.alt)); });
      });
      if (!days.length) return;
      out.push(days.length === 7 ? "every day in " + s.name : "on " + days.map(shortDay).join(", ") + " in " + s.name);
    });
    return out;
  }
  function usageLine(list) { return list.length ? "Used " + list.join(" · ") : "Not in any weekly template"; }
  function routineUsage(data, id) { return usage(data, function (s) { return s.routineId === id; }); }
  function curriculumUsage(data, id) { return usage(data, function (s) { return (s.curricula || []).indexOf(id) >= 0; }); }

  // "Block 1" → "Block 2". Names that don't end in a number get a fresh name.
  function nextName(name) {
    var m = /^(.*?)(\d+)\s*$/.exec(name || "");
    return m ? m[1] + (parseInt(m[2], 10) + 1) : "Next block";
  }

  // Where today falls in a training block.
  function blockInfo(cb, today) {
    var weeks = Math.max(1, cb.weeks || 6);
    var end = D.addDays(cb.start, weeks * 7 - 1);
    var day = D.diffDays(cb.start, today);
    return {
      weeks: weeks, end: end, week: Math.floor(day / 7) + 1,
      before: day < 0, ended: today > end
    };
  }

  function countItems(r) {
    return (r.sections || []).reduce(function (n, s) { return n + (s.items || []).length; }, 0);
  }
  function routinesWith(data, exId) {
    return data.routines.filter(function (r) {
      return (r.sections || []).some(function (s) { return (s.items || []).some(function (it) { return it.exerciseId === exId; }); });
    });
  }
  function allTags(data) {
    var used = [];
    data.exercises.forEach(function (e) { (e.tags || []).forEach(function (t) { used.push(t); }); });
    var extra = uniq(used).filter(function (t) { return STANDARD_TAGS.indexOf(t) < 0; }).sort();
    return STANDARD_TAGS.concat(extra);
  }

  // Choreos: each list is ordered by `order`, renumbered 1..n after every change.
  function listOf(data, listId) {
    return data.choreos.filter(function (c) { return c.list === listId; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function renumber(data) {
    LISTS.forEach(function (L) { listOf(data, L.id).forEach(function (c, i) { c.order = i + 1; }); });
  }
  // Put a choreo into a list, before another one (or at the bottom).
  function moveChoreo(data, id, listId, beforeId) {
    var c = find(data.choreos, id);
    if (!c) return;
    var rest = listOf(data, listId).filter(function (x) { return x.id !== id; });
    var at = beforeId ? indexOf(rest, beforeId) : -1;
    rest.splice(at < 0 ? rest.length : at, 0, c);
    c.list = listId;
    rest.forEach(function (x, i) { x.order = i + 1; });
    renumber(data);
  }
  function shiftChoreo(data, id, delta) {
    var c = find(data.choreos, id);
    if (!c) return;
    var list = listOf(data, c.list);
    var i = indexOf(list, id), j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    var t = list[i]; list[i] = list[j]; list[j] = t;
    list.forEach(function (x, k) { x.order = k + 1; });
  }

  // ---------- shared pieces ----------

  function btn(label, onclick, cls, attrs) {
    return h("button", Object.assign({ type: "button", class: cls || "btn small", onclick: onclick }, attrs || {}), label);
  }

  function rangeText(a, b) {
    var md = { month: "short", day: "numeric" };
    if (D.parse(a).getFullYear() === D.parse(b).getFullYear()) return D.pretty(a, md) + " – " + D.short(b);
    return D.short(a) + " – " + D.short(b);
  }

  // Toggle chips for tags, plus a box to add a new one. Changes `selected` in place.
  function tagPicker(selected, options) {
    var box = h("div", { class: "lib-tags" });
    var extra = [];
    function paint(refocus) {
      box.innerHTML = "";
      var all = uniq(options.concat(selected, extra));
      box.appendChild(h("div", { class: "chips" }, all.map(function (t) {
        var on = selected.indexOf(t) >= 0;
        return h("button", {
          type: "button", class: "chip" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () {
            var i = selected.indexOf(t);
            if (i >= 0) selected.splice(i, 1); else selected.push(t);
            paint();
          }
        }, t);
      })));
      var add = h("input", { type: "text", class: "lib-addtag", placeholder: "Add a tag, then Enter", "aria-label": "Add a tag" });
      add.addEventListener("keydown", function (e) {
        if (e.key !== "Enter") return;
        e.preventDefault();
        var t = add.value.trim().toLowerCase();
        if (!t) return;
        if (selected.indexOf(t) < 0) selected.push(t);
        if (all.indexOf(t) < 0) extra.push(t);
        paint(true);
      });
      box.appendChild(add);
      if (refocus) add.focus();
    }
    paint();
    return box;
  }

  function textarea(value, attrs) {
    var t = h("textarea", Object.assign({ rows: "3" }, attrs || {}));
    t.value = value || "";
    return t;
  }

  // ---------- conditioning: the current block ----------

  function blockDialog(cb, title, saveLabel) {
    var data = S.get();
    var ids = (cb.routineIds || []).slice();
    var name = h("input", { type: "text", value: cb.name || "", placeholder: "e.g. Block 1" });
    var start = h("input", { type: "date", value: cb.start || D.today() });
    var weeks = h("input", { type: "number", min: "1", max: "52", value: String(cb.weeks || 6) });
    var checks = data.routines.map(function (r) {
      var box = h("input", { type: "checkbox", checked: ids.indexOf(r.id) >= 0 });
      return { id: r.id, box: box, el: h("label", { class: "inline-check" }, box, r.name) };
    });
    ui.dialog(title, h("div", null,
      ui.field("Name", name),
      h("div", { class: "form-grid" }, ui.field("Starts", start), ui.field("Length in weeks", weeks)),
      h("div", { class: "field" }, h("span", null, "Routines in rotation"),
        checks.length ? h("div", { class: "lib-checks" }, checks.map(function (c) { return c.el; }))
          : h("small", null, "No routines yet. Make one first, then add it here."))
    ), [
      { label: "Cancel" },
      {
        label: saveLabel || "Save", primary: true, onclick: function () {
          if (!D.isYmd(start.value)) { start.focus(); return false; }
          var n = Math.max(1, Math.min(52, parseInt(weeks.value, 10) || 6));
          var chosen = checks.filter(function (c) { return c.box.checked; }).map(function (c) { return c.id; });
          S.change(function (d) {
            d.conditioningBlock = Object.assign({}, d.conditioningBlock || {}, {
              name: name.value.trim() || "Training block", start: start.value, weeks: n, routineIds: chosen
            });
          });
          ui.toast(saveLabel === "Start" ? "New block started." : "Block saved.");
        }
      }
    ]);
  }

  function blockCard(data, today) {
    var cb = data.conditioningBlock;
    if (!cb || !D.isYmd(cb.start || "")) {
      return h("div", { class: "card" },
        h("h3", null, "No training block yet"),
        h("p", { class: "muted small lib-gap" }, "A block is a few weeks (usually 6) with a set of routines in rotation."),
        btn("Start a block", function () { blockDialog({ start: today, weeks: 6, routineIds: [] }, "Start a training block", "Start"); }, "btn small lib-gap"));
    }
    var b = blockInfo(cb, today);
    var status = b.before ? "Starts " + D.short(cb.start) : b.ended ? "Finished " + D.short(b.end) : "Week " + b.week + " of " + b.weeks;
    var rotation = (cb.routineIds || []).map(function (id) { return find(data.routines, id); }).filter(Boolean);
    return h("div", { class: "card lib-block" + (b.ended || b.before ? "" : " hi") },
      h("div", { class: "lib-card-head" },
        h("div", null, h("h3", null, cb.name || "Training block"), h("p", { class: "lib-status" }, status)),
        btn("Edit", function () { blockDialog(cb, "Edit the training block"); }, "btn small", { "aria-label": "Edit the training block" })),
      h("p", { class: "muted small lib-gap" }, rangeText(cb.start, b.end) + " · " + b.weeks + (b.weeks === 1 ? " week" : " weeks")),
      rotation.length
        ? h("div", { class: "chips lib-gap" }, rotation.map(function (r) { return h("span", { class: "chip" }, r.name); }))
        : h("p", { class: "muted small lib-gap" }, "No routines in rotation yet."),
      b.ended ? h("div", { class: "note-box lib-done" },
        h("p", null, "Block done: bump reps/weight or swap in 1–2 exercises from your inbox?"),
        btn("Start the next block", function () {
          blockDialog({ name: nextName(cb.name), start: today, weeks: b.weeks, routineIds: cb.routineIds }, "Start the next block", "Start");
        }, "btn small primary")) : null);
  }

  // ---------- conditioning: routines ----------

  function newSection(name) { return { id: S.uid("sec"), name: name == null ? "Exercises" : name, rounds: null, note: "", items: [] }; }

  function routineDialog(original) {
    var data = S.get();
    var r = original ? S.clone(original) : { id: S.uid("rt"), name: "", minutes: null, note: "", sections: [newSection("Exercises")] };
    if (!r.sections) r.sections = [];
    var added = [];   // exercises made inside this dialog; saved only if used
    var body = h("div", { class: "lib-editor" });
    var nameIn = null;

    function exercises() { return data.exercises.concat(added).slice().sort(byName); }

    function itemEditor(sec, it, ii) {
      var picker;
      if (it._creating) {
        var nm = h("input", { type: "text", placeholder: "New exercise name", "aria-label": "New exercise name" });
        var make = function () {
          var v = nm.value.trim();
          if (!v) { nm.focus(); return; }
          var ex = { id: S.uid("ex"), name: v, tags: [], note: "" };
          added.push(ex);
          it.exerciseId = ex.id;
          delete it._creating;
          paint();
        };
        nm.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); make(); } });
        picker = h("span", { class: "lib-newex" }, nm,
          btn("Add", make),
          btn("Cancel", function () { delete it._creating; paint(); }, "btn small ghost"));
        setTimeout(function () { nm.focus(); }, 0);
      } else {
        var opts = [{ value: "", label: it.name && !it.exerciseId ? it.name + " (not in library)" : "Choose an exercise…" }]
          .concat(exercises().map(function (e) { return { value: e.id, label: e.name }; }))
          .concat([{ value: "__new", label: "+ New exercise…" }]);
        picker = ui.select(opts, it.exerciseId || "", function (v) {
          if (v === "__new") { it._creating = true; paint(); return; }
          it.exerciseId = v;
        });
        picker.setAttribute("aria-label", "Exercise");
      }
      return h("div", { class: "lib-item-edit" }, picker,
        h("input", { type: "text", class: "lib-dose", value: it.dose || "", placeholder: "3×8–10", "aria-label": "Sets and reps", oninput: function (e) { it.dose = e.target.value; } }),
        h("input", { type: "text", value: it.note || "", placeholder: "note", "aria-label": "Note", oninput: function (e) { it.note = e.target.value; } }),
        ui.orderButtons(ii, sec.items.length, function (d) { ui.move(sec.items, ii, d); paint(); }, "exercise"),
        h("button", { type: "button", class: "x-btn", title: "Remove", "aria-label": "Remove this exercise", onclick: function () { sec.items.splice(ii, 1); paint(); } }, "×"));
    }

    function sectionEditor(sec, si) {
      if (!sec.items) sec.items = [];
      return h("div", { class: "lib-sec" },
        h("div", { class: "lib-sec-head" },
          h("input", { type: "text", class: "lib-sec-name", value: sec.name || "", placeholder: "Section name, e.g. Warm-up", "aria-label": "Section name", oninput: function (e) { sec.name = e.target.value; } }),
          h("label", { class: "inline-field" }, "Rounds",
            h("input", {
              type: "number", min: "1", class: "lib-rounds", value: sec.rounds == null ? "" : String(sec.rounds),
              oninput: function (e) { sec.rounds = parseInt(e.target.value, 10) || null; }
            })),
          h("label", { class: "inline-check", title: "Shows the whole section as one item to tick, like a warm-up" },
            h("input", { type: "checkbox", checked: !!sec.oneTick, onchange: function (e) { sec.oneTick = e.target.checked; } }),
            "One tick for the whole section"),
          h("span", { class: "lib-sec-tools" },
            ui.orderButtons(si, r.sections.length, function (d) { ui.move(r.sections, si, d); paint(); }, "section"),
            h("button", { type: "button", class: "x-btn", title: "Remove section", "aria-label": "Remove this section", onclick: function () { r.sections.splice(si, 1); paint(); } }, "×"))),
        h("input", { type: "text", class: "lib-sec-note", value: sec.note || "", placeholder: "Section note (optional)", "aria-label": "Section note", oninput: function (e) { sec.note = e.target.value; } }),
        sec.items.map(function (it, ii) { return itemEditor(sec, it, ii); }),
        btn("+ Add an exercise", function () {
          sec.items.push({ id: S.uid("it"), exerciseId: "", dose: "", note: "" });
          paint();
        }, "text-btn lib-act lib-gap"));
    }

    function paint() {
      body.innerHTML = "";
      nameIn = h("input", { type: "text", value: r.name, placeholder: "e.g. Strength A", oninput: function (e) { r.name = e.target.value; } });
      body.appendChild(h("div", { class: "lib-editor-top" },
        ui.field("Name", nameIn),
        ui.field("Minutes", h("input", {
          type: "number", min: "1", value: r.minutes == null ? "" : String(r.minutes),
          oninput: function (e) { r.minutes = parseInt(e.target.value, 10) || null; }
        }))));
      body.appendChild(ui.field("Note", textarea(r.note, { rows: "2", placeholder: "optional", oninput: function (e) { r.note = e.target.value; } })));
      r.sections.forEach(function (sec, si) { body.appendChild(sectionEditor(sec, si)); });
      body.appendChild(btn("+ Add a section", function () { r.sections.push(newSection("")); paint(); }, "btn small lib-gap"));
    }

    paint();
    ui.dialog(original ? "Edit routine" : "New routine", body, [
      { label: "Cancel" },
      {
        label: "Save", primary: true, onclick: function () {
          r.name = (r.name || "").trim();
          if (!r.name) { nameIn.placeholder = "Give it a name"; nameIn.focus(); return false; }
          var used = {};
          r.sections.forEach(function (sec) {
            sec.name = (sec.name || "").trim() || "Exercises";
            sec.items = sec.items.filter(function (it) { delete it._creating; return it.exerciseId || it.name; });
            sec.items.forEach(function (it) { used[it.exerciseId] = true; });
          });
          S.change(function (d) {
            added.forEach(function (ex) { if (used[ex.id]) d.exercises.push(ex); });
            var i = indexOf(d.routines, r.id);
            if (i >= 0) d.routines[i] = r; else d.routines.push(r);
          });
          ui.toast(original ? "Routine saved." : "Routine added.");
        }
      }
    ], { wide: true });
  }

  function duplicateRoutine(r) {
    var copy = S.clone(r);
    copy.id = S.uid("rt");
    copy.name = r.name + " copy";
    (copy.sections || []).forEach(function (s) {
      s.id = S.uid("sec");
      (s.items || []).forEach(function (it) { it.id = S.uid("it"); });   // new ids, so weight notes stay apart
    });
    S.change(function (d) { d.routines.splice(indexOf(d.routines, r.id) + 1, 0, copy); });
    ui.toast("Duplicated. Edit the copy to change it.");
  }

  function deleteRoutine(r) {
    var where = routineUsage(S.get(), r.id);
    ui.confirm("Delete " + r.name + "?",
      where.length
        ? "It's in your weekly plan (" + where.join(" · ") + "). Those days will ask you to pick another routine."
        : "It isn't in any weekly template.",
      "Delete", function () {
        S.change(function (d) {
          d.routines = d.routines.filter(function (x) { return x.id !== r.id; });
          if (d.conditioningBlock && d.conditioningBlock.routineIds) {
            d.conditioningBlock.routineIds = d.conditioningBlock.routineIds.filter(function (id) { return id !== r.id; });
          }
        });
        ui.toast("Routine deleted.");
      });
  }

  function routinesSection(data) {
    var rotation = (data.conditioningBlock && data.conditioningBlock.routineIds) || [];
    var rows = data.routines.map(function (r, i) {
      var n = countItems(r);
      return h("div", { class: "row" },
        h("div", { class: "row-main" },
          h("div", null,
            h("button", { type: "button", class: "lib-link row-title", onclick: function () { routineDialog(r); } }, r.name),
            rotation.indexOf(r.id) >= 0 ? h("span", { class: "tag" }, "in rotation") : null),
          h("p", { class: "row-sub" }, [r.minutes ? r.minutes + " min" : null, n + (n === 1 ? " exercise" : " exercises"), usageLine(routineUsage(data, r.id))].filter(Boolean).join(" · "))),
        h("div", { class: "row-actions" },
          ui.orderButtons(i, data.routines.length, function (d) { S.change(function (dd) { ui.move(dd.routines, i, d); }); }, r.name),
          btn("edit", function () { routineDialog(r); }, "text-btn lib-act", { "aria-label": "Edit " + r.name }),
          ui.menuButton([
            { label: "Duplicate", onclick: function () { duplicateRoutine(r); } },
            { label: "Delete…", danger: true, onclick: function () { deleteRoutine(r); } }
          ], "Options for " + r.name)));
    });
    return ui.section("Routines", {
      hint: "Named lists of exercises. Your weekly templates choose which one runs on which day.",
      right: btn("New routine", function () { routineDialog(null); })
    }, rows.length ? h("div", { class: "rows" }, rows) : ui.empty("No routines yet. Make one, then put it in a weekly template in Settings."));
  }

  // ---------- conditioning: the exercise library ----------

  function exerciseDialog(ex, opts) {
    opts = opts || {};
    var data = S.get();
    var w = ex ? S.clone(ex) : { id: S.uid("ex"), name: "", tags: [], note: "" };
    if (!w.tags) w.tags = [];
    var isNew = !find(data.exercises, w.id);
    var name = h("input", { type: "text", value: w.name || "", placeholder: "e.g. Box jumps" });
    var note = textarea(w.note, { placeholder: "Cues, a link, anything useful" });
    ui.dialog(isNew ? "New exercise" : "Edit exercise", h("div", null,
      ui.field("Name", name),
      h("div", { class: "field" }, h("span", null, "Tags"), tagPicker(w.tags, allTags(data))),
      ui.field("Note", note)
    ), [
      { label: "Cancel" },
      {
        label: "Save", primary: true, onclick: function () {
          var n = name.value.trim();
          if (!n) { name.focus(); return false; }
          w.name = n;
          w.note = note.value.trim();
          S.change(function (d) {
            var i = indexOf(d.exercises, w.id);
            if (i >= 0) d.exercises[i] = w; else d.exercises.push(w);
            if (opts.inboxId) d.inbox = (d.inbox || []).filter(function (x) { return x.id !== opts.inboxId; });
          });
          ui.toast(opts.inboxId ? "Added to your library." : (isNew ? "Exercise added." : "Exercise saved."));
        }
      }
    ]);
  }

  function deleteExercise(ex) {
    var inR = routinesWith(S.get(), ex.id);
    ui.confirm("Delete " + ex.name + "?",
      inR.length
        ? "It's in " + inR.map(function (r) { return r.name; }).join(", ") + ". It comes out of " + (inR.length === 1 ? "that routine" : "those routines") + " too."
        : "It isn't in any routine.",
      "Delete", function () {
        S.change(function (d) {
          d.exercises = d.exercises.filter(function (x) { return x.id !== ex.id; });
          d.routines.forEach(function (r) {
            (r.sections || []).forEach(function (s) {
              s.items = (s.items || []).filter(function (it) { return it.exerciseId !== ex.id; });
            });
          });
        });
        ui.toast("Exercise deleted.");
      });
  }

  function exerciseRow(data, ex) {
    var n = routinesWith(data, ex.id).length;
    return h("div", { class: "row" },
      h("div", { class: "row-main" },
        h("div", { class: "lib-ex-line" },
          h("button", { type: "button", class: "lib-link lib-exname", onclick: function () { exerciseDialog(ex); } }, ex.name),
          (ex.tags || []).length ? h("span", { class: "chips lib-ex-tags" }, ex.tags.map(function (t) { return h("span", { class: "chip" }, t); })) : null),
        ex.note ? h("p", { class: "row-sub" }, ex.note) : null),
      h("span", { class: "lib-uses" }, n ? "in " + n + (n === 1 ? " routine" : " routines") : "not in a routine"),
      h("div", { class: "row-actions" },
        btn("edit", function () { exerciseDialog(ex); }, "text-btn lib-act", { "aria-label": "Edit " + ex.name }),
        h("button", { type: "button", class: "x-btn", title: "Delete", "aria-label": "Delete " + ex.name, onclick: function () { deleteExercise(ex); } }, "×")));
  }

  function exercisesSection(data) {
    var chipBox = h("div", { class: "chips" });
    var listBox = h("div");

    function matches(ex) {
      var q = state.search.trim().toLowerCase();
      if (state.tag && (ex.tags || []).indexOf(state.tag) < 0) return false;
      if (!q) return true;
      return [ex.name, ex.note, (ex.tags || []).join(" ")].join(" ").toLowerCase().indexOf(q) >= 0;
    }
    function paintChips() {
      chipBox.innerHTML = "";
      allTags(data).forEach(function (t) {
        var on = state.tag === t;
        chipBox.appendChild(h("button", {
          type: "button", class: "chip" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false",
          onclick: function () { state.tag = on ? null : t; paintChips(); paintList(); }
        }, t));
      });
    }
    function paintList() {
      listBox.innerHTML = "";
      var list = data.exercises.filter(matches).sort(byName);
      listBox.appendChild(list.length
        ? h("div", { class: "rows" }, list.map(function (ex) { return exerciseRow(data, ex); }))
        : h("p", { class: "muted small" }, data.exercises.length ? "No exercises match that." : "No exercises yet. Add the ones you know."));
    }
    var search = h("input", {
      type: "text", class: "search", placeholder: "Search exercises", "aria-label": "Search exercises",
      value: state.search, oninput: function (e) { state.search = e.target.value; paintList(); }
    });
    paintChips();
    paintList();
    return ui.section("Exercise library", {
      hint: "Everything you know. Only exercises in a routine show up in your plan.",
      right: btn("New exercise", function () { exerciseDialog(null); })
    }, h("div", { class: "toolbar lib-search" }, search, chipBox), listBox);
  }

  // ---------- conditioning: the inbox ----------

  function toRoutineDialog(item) {
    var data = S.get();
    if (!data.routines.length) { ui.toast("Make a routine first, then add this to it."); return; }
    var sel = { routine: data.routines[0].id, section: "" };
    var secBox = h("div");
    var dose = h("input", { type: "text", value: item.dose || "", placeholder: "e.g. 3×10" });
    function paintSections() {
      secBox.innerHTML = "";
      var secs = (find(data.routines, sel.routine) || {}).sections || [];
      var main = secs.filter(function (s) { return !s.oneTick; })[0] || secs[0];
      sel.section = main ? main.id : "";
      secBox.appendChild(secs.length
        ? ui.field("Section", ui.select(secs.map(function (s) { return { value: s.id, label: s.name || "Exercises" }; }), sel.section, function (v) { sel.section = v; }))
        : h("p", { class: "muted small" }, "This routine has no sections yet; it gets one."));
    }
    paintSections();
    ui.dialog("Add to a routine", h("div", null,
      h("p", { class: "muted" }, "“" + item.title + "” goes into the routine and into your exercise library."),
      ui.field("Routine", ui.select(data.routines.map(function (r) { return { value: r.id, label: r.name }; }), sel.routine, function (v) { sel.routine = v; paintSections(); })),
      secBox,
      ui.field("Sets and reps", dose)
    ), [
      { label: "Cancel" },
      {
        label: "Add", primary: true, onclick: function () {
          var rName = "";
          S.change(function (d) {
            var ex = { id: S.uid("ex"), name: item.title, tags: [], note: [item.note, item.link].filter(Boolean).join(" ") };
            d.exercises.push(ex);
            var r = find(d.routines, sel.routine);
            rName = r.name;
            if (!r.sections) r.sections = [];
            var sec = find(r.sections, sel.section);
            if (!sec) { sec = newSection("Exercises"); r.sections.push(sec); }
            sec.items.push({ id: S.uid("it"), exerciseId: ex.id, dose: dose.value.trim(), note: "" });
            d.inbox = (d.inbox || []).filter(function (x) { return x.id !== item.id; });
          });
          ui.toast("Added to " + rName + ".");
        }
      }
    ]);
  }

  function inboxSection(data) {
    var f = state.draft;
    function add() {
      var t = f.title.trim();
      if (!t) { var el = document.querySelector(".lib-inbox-title"); if (el) el.focus(); return; }
      var item = { id: S.uid("in"), title: t, link: f.link.trim(), note: f.note.trim(), dose: f.dose.trim(), addedAt: D.today() };
      state.draft = { title: "", link: "", dose: "", note: "" };
      state.focusAfter = ".lib-inbox-title";
      S.change(function (d) { if (!d.inbox) d.inbox = []; d.inbox.unshift(item); });
      ui.toast("In your inbox.");
    }
    function inp(key, attrs) {
      return h("input", Object.assign({
        type: "text", value: f[key],
        oninput: function (e) { f[key] = e.target.value; },
        onkeydown: function (e) { if (e.key === "Enter") { e.preventDefault(); add(); } }
      }, attrs));
    }
    var items = data.inbox || [];
    var form = h("div", { class: "lib-inbox-form" },
      inp("title", { class: "lib-inbox-title", placeholder: "What did you see? e.g. Single-leg box jumps", "aria-label": "Title" }),
      inp("link", { type: "url", placeholder: "Link (optional)", "aria-label": "Link" }),
      inp("dose", { placeholder: "Sets/reps (optional)", "aria-label": "Sets and reps" }),
      inp("note", { class: "lib-inbox-note", placeholder: "Note (optional)", "aria-label": "Note" }),
      btn("Add to inbox", add, "btn small primary lib-inbox-add"));
    var rows = items.map(function (it) {
      var sub = [it.dose, it.note, it.addedAt ? "added " + D.pretty(it.addedAt, { month: "short", day: "numeric" }) : null].filter(Boolean).join(" · ");
      return h("div", { class: "row lib-inbox-row" },
        h("div", { class: "row-main" },
          h("div", null, h("span", { class: "row-title" }, it.title), it.link ? [" ", ui.link(it.link, "link")] : null),
          sub ? h("p", { class: "row-sub" }, sub) : null,
          h("div", { class: "lib-inbox-actions" },
            btn("Add to library", function () {
              exerciseDialog({ id: S.uid("ex"), name: it.title, tags: [], note: [it.note, it.link].filter(Boolean).join(" ") }, { inboxId: it.id });
            }, "text-btn lib-act"),
            btn("Add to a routine…", function () { toRoutineDialog(it); }, "text-btn lib-act"))),
        h("button", {
          type: "button", class: "x-btn", title: "Delete", "aria-label": "Delete " + it.title,
          onclick: function () {
            ui.confirm("Delete this from your inbox?", "“" + it.title + "” will be gone.", "Delete", function () {
              S.change(function (d) { d.inbox = d.inbox.filter(function (x) { return x.id !== it.id; }); });
            });
          }
        }, "×"));
    });
    return ui.section("Inbox", { hint: "Inbox items never show up in your plan. Bring them in at the end of a block." },
      form,
      rows.length ? h("div", { class: "rows" }, rows) : ui.empty("Nothing in your inbox. Add reels and tips here as you find them."));
  }

  function conditioningTab(root, data) {
    var today = D.today();
    root.appendChild(h("div", { class: "lib-top" },
      h("div", null, ui.section("Current block", null, blockCard(data, today)), routinesSection(data)),
      inboxSection(data)));
    root.appendChild(exercisesSection(data));
  }

  // ---------- foundations ----------

  function curriculumDialog(c) {
    var name = h("input", { type: "text", value: c ? c.name : "", placeholder: "e.g. House foundations" });
    var note = textarea(c ? c.note : "", { rows: "2", placeholder: "Where it's from, how to use it (optional)" });
    ui.dialog(c ? "Edit curriculum" : "New curriculum", h("div", null, ui.field("Name", name), ui.field("Note", note)), [
      { label: "Cancel" },
      {
        label: "Save", primary: true, onclick: function () {
          var n = name.value.trim();
          if (!n) { name.focus(); return false; }
          S.change(function (d) {
            if (c) {
              var x = find(d.curricula, c.id);
              x.name = n; x.note = note.value.trim();
            } else {
              d.curricula.push({ id: S.uid("cur"), name: n, note: note.value.trim(), items: [] });
            }
          });
          ui.toast(c ? "Saved." : "Curriculum added. Add its items below.");
        }
      }
    ]);
  }

  function deleteCurriculum(c) {
    var where = curriculumUsage(S.get(), c.id);
    ui.confirm("Delete " + c.name + "?",
      (where.length ? "It's in your weekly plan (" + where.join(" · ") + "). Those blocks will skip it. " : "") +
      "Its " + c.items.length + (c.items.length === 1 ? " item goes" : " items go") + " too.",
      "Delete", function () {
        S.change(function (d) { d.curricula = d.curricula.filter(function (x) { return x.id !== c.id; }); });
        ui.toast("Curriculum deleted.");
      });
  }

  function itemDialog(c, it) {
    var name = h("input", { type: "text", value: it.name });
    var cue = h("input", { type: "text", value: it.cue || "", placeholder: "A short reminder (optional)" });
    var link = h("input", { type: "url", value: it.link || "", placeholder: "https://… (optional)" });
    ui.dialog("Edit item", h("div", null, ui.field("Name", name), ui.field("Cue", cue), ui.field("Reference link", link)), [
      { label: "Cancel" },
      {
        label: "Save", primary: true, onclick: function () {
          var n = name.value.trim();
          if (!n) { name.focus(); return false; }
          S.change(function (d) {
            var x = find(find(d.curricula, c.id).items, it.id);
            x.name = n; x.cue = cue.value.trim(); x.link = link.value.trim();
          });
        }
      }
    ]);
  }

  function itemRow(c, it, ii) {
    var st = STATES.indexOf(it.state) >= 0 ? it.state : "new";
    var next = STATES[(STATES.indexOf(st) + 1) % STATES.length];
    return h("div", { class: "row lib-item" },
      h("button", {
        type: "button", class: "lib-state s-" + st, title: "Click to mark " + STATE_LABEL[next],
        "aria-label": it.name + ": " + STATE_LABEL[st] + ". Click to mark " + STATE_LABEL[next] + ".",
        onclick: function () {
          S.change(function (d) { find(find(d.curricula, c.id).items, it.id).state = next; });
        }
      }, STATE_LABEL[st]),
      h("div", { class: "row-main" },
        h("span", { class: "lib-iname" }, it.name),
        it.cue || it.link ? h("span", { class: "row-sub lib-cue" }, it.cue || "", it.cue && it.link ? " " : "", ui.link(it.link, "reference")) : null),
      h("div", { class: "row-actions" },
        ui.orderButtons(ii, c.items.length, function (d) { S.change(function (dd) { ui.move(find(dd.curricula, c.id).items, ii, d); }); }, it.name),
        btn("edit", function () { itemDialog(c, it); }, "text-btn lib-act", { "aria-label": "Edit " + it.name }),
        h("button", {
          type: "button", class: "x-btn", title: "Remove", "aria-label": "Remove " + it.name,
          onclick: function () {
            ui.confirm("Remove this item?", "“" + it.name + "” comes out of " + c.name + ".", "Remove", function () {
              S.change(function (d) { var x = find(d.curricula, c.id); x.items = x.items.filter(function (y) { return y.id !== it.id; }); });
            });
          }
        }, "×")));
  }

  function curriculumCard(data, c, ci) {
    var items = c.items || [];
    var total = items.length;
    var solid = items.filter(function (i) { return i.state === "solid"; }).length;
    var learning = items.filter(function (i) { return i.state === "learning"; }).length;
    var pct = total ? Math.round(solid / total * 100) : 0;
    var foldable = total > SHOW_ITEMS + 2;   // don't fold away just one or two
    var open = !foldable || !!state.open[c.id];
    var shown = open ? items : items.slice(0, SHOW_ITEMS);
    var key = "lib-add-" + String(c.id).replace(/[^\w-]/g, "");

    var add = h("input", { type: "text", class: "lib-add " + key, placeholder: "Add an item, then press Enter", "aria-label": "Add an item to " + c.name });
    add.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var v = add.value.trim();
      if (!v) return;
      state.open[c.id] = true;
      state.focusAfter = "." + key;
      S.change(function (d) { find(d.curricula, c.id).items.push({ id: S.uid("fi"), name: v, cue: "", link: "", state: "new" }); });
    });

    return h("section", { class: "card lib-cur" },
      h("div", { class: "lib-card-head" },
        h("div", null, h("h3", null, c.name), c.note ? h("p", { class: "muted small" }, c.note) : null),
        h("div", { class: "lib-head-tools" },
          ui.orderButtons(ci, data.curricula.length, function (d) { S.change(function (dd) { ui.move(dd.curricula, ci, d); }); }, c.name),
          ui.menuButton([
            { label: "Edit name and note", onclick: function () { curriculumDialog(c); } },
            { label: "Delete…", danger: true, onclick: function () { deleteCurriculum(c); } }
          ], "Options for " + c.name))),
      h("div", { class: "lib-progress" },
        h("div", { class: "progress", role: "progressbar", "aria-label": c.name + ": " + solid + " of " + total + " solid", "aria-valuenow": String(pct), "aria-valuemin": "0", "aria-valuemax": "100" },
          h("span", { style: { width: pct + "%" } })),
        h("span", { class: "small muted" }, solid + " of " + total + " solid" + (learning ? " · " + learning + " learning" : ""))),
      h("p", { class: "small muted lib-used" }, usageLine(curriculumUsage(data, c.id))),
      total ? h("div", { class: "lib-items" }, shown.map(function (it, ii) { return itemRow(c, it, ii); }))
        : h("p", { class: "muted small lib-gap" }, "No items yet. Add the first one below."),
      foldable ? btn(open ? "Show fewer" : "Show all " + total, function () { state.open[c.id] = !open; Pocket.app.render(); }, "text-btn lib-act lib-gap") : null,
      add);
  }

  function foundationsTab(root, data) {
    root.appendChild(h("div", { class: "toolbar lib-bar" },
      h("p", { class: "muted small" }, "Click a status to move it along: not started → learning → solid. Solid items stop coming up on Today."),
      btn("New curriculum", function () { curriculumDialog(null); })));
    if (!data.curricula.length) {
      root.appendChild(ui.empty("No curricula yet. Make one for a style you want to build foundations in.",
        btn("New curriculum", function () { curriculumDialog(null); })));
      return;
    }
    root.appendChild(h("div", { class: "lib-curs" }, data.curricula.map(function (c, ci) { return curriculumCard(data, c, ci); })));
  }

  // ---------- freestyle ----------

  function cardDialog(card) {
    var data = S.get();
    var w = card ? S.clone(card) : { id: S.uid("fs"), title: "", how: "", watch: "", tags: [], archived: false };
    if (!w.tags) w.tags = [];
    var focusTags = [];
    (data.focuses || []).forEach(function (f) { if (f.status !== "archived") (f.tags || []).forEach(function (t) { focusTags.push(t); }); });
    var cardTags = [];
    data.freestyle.forEach(function (c) { (c.tags || []).forEach(function (t) { cardTags.push(t); }); });
    var title = h("input", { type: "text", value: w.title, placeholder: "e.g. Mirror a partner" });
    var how = textarea(w.how, { placeholder: "What to do" });
    var watch = textarea(w.watch, { rows: "2", placeholder: "The one thing to notice (optional)" });
    ui.dialog(card ? "Edit card" : "New freestyle card", h("div", null,
      ui.field("Title", title),
      ui.field("Instructions", how),
      ui.field("Watch for", watch),
      h("div", { class: "field" }, h("span", null, "Tags"),
        tagPicker(w.tags, uniq(focusTags.concat(cardTags.sort()))),
        h("small", null, "A tag that matches one of a focus's tags links the card to that focus."))
    ), [
      { label: "Cancel" },
      {
        label: "Save", primary: true, onclick: function () {
          var t = title.value.trim();
          if (!t) { title.focus(); return false; }
          w.title = t; w.how = how.value.trim(); w.watch = watch.value.trim();
          S.change(function (d) {
            var i = indexOf(d.freestyle, w.id);
            if (i >= 0) d.freestyle[i] = w; else d.freestyle.push(w);
          });
          ui.toast(card ? "Card saved." : "Card added to the deck.");
        }
      }
    ]);
  }

  function freestyleCard(c) {
    return h("article", { class: "card lib-fs-card" + (c.archived ? " archived" : "") },
      h("div", { class: "lib-card-head" },
        h("h3", null, c.title),
        ui.menuButton([
          { label: "Edit", onclick: function () { cardDialog(c); } },
          {
            label: c.archived ? "Bring back to the deck" : "Archive", onclick: function () {
              S.change(function (d) { find(d.freestyle, c.id).archived = !c.archived; });
              ui.toast(c.archived ? "Back in the deck." : "Archived. It won't be drawn.");
            }
          },
          {
            label: "Delete…", danger: true, onclick: function () {
              ui.confirm("Delete this card?", "“" + c.title + "” will be gone for good. Archiving keeps it out of the deck instead.", "Delete", function () {
                S.change(function (d) { d.freestyle = d.freestyle.filter(function (x) { return x.id !== c.id; }); });
              });
            }
          }
        ], "Options for " + c.title)),
      c.how ? h("p", null, c.how) : null,
      c.watch ? h("p", { class: "lib-watch" }, h("b", null, "Watch for: "), c.watch) : null,
      (c.tags || []).length ? h("div", { class: "chips lib-fs-tags" }, c.tags.map(function (t) { return h("span", { class: "chip" }, t); })) : null);
  }

  function freestyleTab(root, data) {
    var live = data.freestyle.filter(function (c) { return !c.archived; });
    var archived = data.freestyle.filter(function (c) { return c.archived; });
    var add = function () { cardDialog(null); };
    root.appendChild(h("div", { class: "toolbar lib-bar" },
      h("p", { class: "muted small" }, live.length + (live.length === 1 ? " card" : " cards") + " in the deck. Tags link cards to your focuses; “Only cards for my focuses” on Today uses them."),
      h("span", { class: "lib-bar-right" },
        archived.length ? btn(state.showArchived ? "Hide archived" : "Show archived (" + archived.length + ")",
          function () { state.showArchived = !state.showArchived; Pocket.app.render(); }, "text-btn lib-act") : null,
        btn("New card", add))));
    root.appendChild(live.length
      ? h("div", { class: "cards lib-fs" }, live.map(freestyleCard))
      : ui.empty("No freestyle cards in the deck. Add one and it'll come up on freestyle days.", btn("New card", add)));
    if (state.showArchived && archived.length) {
      root.appendChild(ui.section("Archived", { hint: "These never come up on Today.", class: "lib-archived" },
        h("div", { class: "cards lib-fs" }, archived.map(freestyleCard))));
    }
  }

  // ---------- choreos ----------

  function choreoDialog(c, listId) {
    var f = {
      who: h("input", { type: "text", value: c ? c.choreographer || "" : "", placeholder: "Who taught it" }),
      song: h("input", { type: "text", value: c ? c.song || "" : "", placeholder: "optional" }),
      date: h("input", { type: "text", value: c ? c.date || "" : D.parse(D.today()).toLocaleDateString(undefined, { month: "short", year: "numeric" }), placeholder: "e.g. Jan 2027" }),
      link: h("input", { type: "url", value: c ? c.link || "" : "", placeholder: "Video link (optional)" }),
      notes: textarea(c ? ui.fromLines(c.notes) : "", { rows: "5", placeholder: "Fix notes, one per line" })
    };
    var listName = (LISTS.filter(function (L) { return L.id === (c ? c.list : listId); })[0] || LISTS[1]).label;
    ui.dialog(c ? "Edit choreo" : "Add to " + listName, h("div", null,
      h("div", { class: "form-grid" }, ui.field("Choreographer", f.who), ui.field("Song", f.song)),
      h("div", { class: "form-grid" }, ui.field("Date", f.date), ui.field("Link", f.link)),
      ui.field("Fix notes", f.notes)
    ), [
      { label: "Cancel" },
      {
        label: "Save", primary: true, onclick: function () {
          var who = f.who.value.trim(), song = f.song.value.trim();
          if (!who && !song) { f.who.focus(); return false; }
          var fields = { choreographer: who, song: song, date: f.date.value.trim(), link: f.link.value.trim(), notes: ui.toLines(f.notes.value) };
          S.change(function (d) {
            if (c) Object.assign(find(d.choreos, c.id), fields);
            else d.choreos.push(Object.assign({ id: S.uid("ch"), list: listId, order: listOf(d, listId).length + 1 }, fields));
            renumber(d);
          });
          ui.toast(c ? "Saved." : "Added to " + listName + ".");
        }
      }
    ]);
  }

  function choreoCard(c, i, count, L) {
    var notes = (c.notes || []).filter(function (n) { return n && String(n).trim(); });
    var open = !!state.notesOpen[c.id];
    var shown = open ? notes : notes.slice(0, 2);
    var name = P.choreoName(c);
    var card = h("article", { class: "card lib-choreo", draggable: "true", "data-id": c.id },
      h("div", { class: "lib-card-head" },
        h("div", null,
          h("h3", null, name),
          L.id === "drilling" && i === 0 ? h("span", { class: "tag lib-next", title: "The Choreo drill block suggests this one" }, "next up") : null),
        ui.menuButton([{ label: "Edit", onclick: function () { choreoDialog(c); } }]
          .concat(LISTS.filter(function (o) { return o.id !== L.id; }).map(function (o) {
            return { label: "Move to " + o.label, onclick: function () { S.change(function (d) { moveChoreo(d, c.id, o.id, null); }); ui.toast("Moved to " + o.label + "."); } };
          }))
          .concat([
            i > 0 ? { label: "Move up", onclick: function () { S.change(function (d) { shiftChoreo(d, c.id, -1); }); } } : null,
            i < count - 1 ? { label: "Move down", onclick: function () { S.change(function (d) { shiftChoreo(d, c.id, 1); }); } } : null,
            {
              label: "Delete…", danger: true, onclick: function () {
                ui.confirm("Delete " + name + "?", "It comes off your board, fix notes and all.", "Delete", function () {
                  S.change(function (d) { d.choreos = d.choreos.filter(function (x) { return x.id !== c.id; }); renumber(d); });
                });
              }
            }
          ]), "Options for " + name)),
      c.date || ui.safeUrl(c.link) ? h("p", { class: "small muted lib-meta" }, c.date || "", c.date && ui.safeUrl(c.link) ? " · " : "", ui.link(c.link, "video")) : null,
      shown.length ? h("ul", { class: "lib-notes" }, shown.map(function (n) { return h("li", null, n); })) : null,
      notes.length > 2 ? btn(open ? "Show fewer" : notes.length - 2 + " more", function () { state.notesOpen[c.id] = !open; Pocket.app.render(); }, "text-btn lib-act") : null);
    card.addEventListener("dragstart", function (e) {
      dragId = c.id;
      card.classList.add("dragging");
      try { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; } catch (err) { /* older browsers */ }
    });
    card.addEventListener("dragend", function () { dragId = null; card.classList.remove("dragging"); });
    return card;
  }

  function choreoColumn(data, L) {
    var items = listOf(data, L.id);
    var col = h("section", { class: "lib-col", "aria-label": L.label },
      h("div", { class: "lib-col-head" },
        h("h2", null, L.label, h("span", { class: "lib-count" }, String(items.length))),
        btn("Add", function () { choreoDialog(null, L.id); }, "btn small", { "aria-label": "Add to " + L.label })),
      items.length ? items.map(function (c, i) { return choreoCard(c, i, items.length, L); }) : ui.empty(L.empty));
    col.addEventListener("dragover", function (e) { if (!dragId) return; e.preventDefault(); col.classList.add("drop-on"); });
    col.addEventListener("dragleave", function (e) { if (!col.contains(e.relatedTarget)) col.classList.remove("drop-on"); });
    col.addEventListener("drop", function (e) {
      e.preventDefault();
      col.classList.remove("drop-on");
      var id = dragId;
      dragId = null;
      if (!id) return;
      var target = e.target && e.target.closest ? e.target.closest(".lib-choreo") : null;
      var before = target ? target.getAttribute("data-id") : null;
      if (before === id) return;
      S.change(function (d) { moveChoreo(d, id, L.id, before); });
    });
    return col;
  }

  function choreosTab(root, data) {
    root.appendChild(h("p", { class: "muted small lib-intro" }, "The top of Drilling is what the Choreo drill block suggests. Drag a card to another list or spot, or use its ⋯ menu."));
    root.appendChild(h("div", { class: "lib-board" }, LISTS.map(function (L) { return choreoColumn(data, L); })));
  }

  // ---------- the screen ----------

  function render(root, arg) {
    var data = S.get();
    var want = String(arg || "").split("/")[0];
    var tab = TABS.some(function (t) { return t.id === want; }) ? want : "conditioning";
    root.appendChild(ui.screenHead("Library", "What your plan draws from. Change anything here."));
    root.appendChild(ui.subtabs(TABS, tab, "library"));
    var body = h("div", { class: "lib lib-tab-" + tab });
    root.appendChild(body);
    if (tab === "conditioning") conditioningTab(body, data);
    else if (tab === "foundations") foundationsTab(body, data);
    else if (tab === "freestyle") freestyleTab(body, data);
    else choreosTab(body, data);
    if (state.focusAfter) {
      var el = document.querySelector(state.focusAfter);
      state.focusAfter = null;
      if (el) el.focus({ preventScroll: true });
    }
  }

  return {
    render: render,
    // For tests:
    _usage: usage, _nextName: nextName, _blockInfo: blockInfo, _moveChoreo: moveChoreo, _shiftChoreo: shiftChoreo,
    _renumber: renumber, _listOf: listOf, _allTags: allTags, _routinesWith: routinesWith
  };
})();
