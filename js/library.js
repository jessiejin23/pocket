/* Library: everything the plan draws from, in four parts.
 *   Conditioning  routines, and the exercise library they're made from
 *   Foundations   curricula: lists of moves, each not started → learning → solid
 *   Freestyle     the card deck
 *   Choreos       want to learn → drilling → polished
 * Nothing here is the plan itself. You plan sessions by hand in Week; each
 * session fills itself from here (a Conditioning session runs the routine
 * picked for it, or your first routine if that one is gone).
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

  // Sessions planned with a deleted routine run the first routine instead (planner.js).
  function deleteRoutine(r) {
    var others = S.get().routines.filter(function (x) { return x.id !== r.id; });
    ui.confirm("Delete " + r.name + "?",
      others.length ? "Conditioning sessions planned with it will run " + others[0].name + " instead."
        : "Conditioning sessions planned with it will be empty until you make a new routine.",
      "Delete", function () {
        S.change(function (d) { d.routines = d.routines.filter(function (x) { return x.id !== r.id; }); });
        ui.toast("Routine deleted.");
      });
  }

  function routinesSection(data) {
    var rows = data.routines.map(function (r, i) {
      var n = countItems(r);
      return h("div", { class: "row" },
        h("div", { class: "row-main" },
          h("div", null,
            h("button", { type: "button", class: "lib-link row-title", onclick: function () { routineDialog(r); } }, r.name)),
          h("p", { class: "row-sub" }, [r.minutes ? r.minutes + " min" : null, n + (n === 1 ? " exercise" : " exercises")].filter(Boolean).join(" · "))),
        h("div", { class: "row-actions" },
          ui.orderButtons(i, data.routines.length, function (d) { S.change(function (dd) { ui.move(dd.routines, i, d); }); }, r.name),
          btn("edit", function () { routineDialog(r); }, "text-btn lib-act", { "aria-label": "Edit " + r.name }),
          ui.menuButton([
            { label: "Duplicate", onclick: function () { duplicateRoutine(r); } },
            { label: "Delete…", danger: true, onclick: function () { deleteRoutine(r); } }
          ], "Options for " + r.name)));
    });
    return ui.section("Routines", {
      hint: "Named lists of exercises. You pick one when you plan a Conditioning session.",
      right: btn("New routine", function () { routineDialog(null); })
    }, rows.length ? h("div", { class: "rows" }, rows) : ui.empty("No routines yet. Make one, then pick it when you plan a Conditioning session."));
  }

  // ---------- conditioning: the exercise library ----------

  function exerciseDialog(ex) {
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
          });
          ui.toast(isNew ? "Exercise added." : "Exercise saved.");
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

  function conditioningTab(root, data) {
    root.appendChild(routinesSection(data));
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
    ui.confirm("Delete " + c.name + "?",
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
      total ? h("div", { class: "lib-items" }, shown.map(function (it, ii) { return itemRow(c, it, ii); }))
        : h("p", { class: "muted small lib-gap" }, "No items yet. Add the first one below."),
      foldable ? btn(open ? "Show fewer" : "Show all " + total, function () { state.open[c.id] = !open; Pocket.app.render(); }, "text-btn lib-act lib-gap") : null,
      add);
  }

  function foundationsTab(root, data) {
    root.appendChild(h("div", { class: "toolbar lib-bar" },
      h("p", { class: "muted small" }, "Click a status to move it along: not started → learning → solid. Solid items stop coming up in your sessions."),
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
    var cardTags = [];
    data.freestyle.forEach(function (c) { (c.tags || []).forEach(function (t) { cardTags.push(t); }); });
    var title = h("input", { type: "text", value: w.title, placeholder: "e.g. Mirror a partner" });
    var how = textarea(w.how, { placeholder: "What to do" });
    var watch = textarea(w.watch, { rows: "2", placeholder: "The one thing to notice (optional)" });
    ui.dialog(card ? "Edit card" : "New freestyle card", h("div", null,
      ui.field("Title", title),
      ui.field("Instructions", how),
      ui.field("Watch for", watch),
      h("div", { class: "field" }, h("span", null, "Tags"), tagPicker(w.tags, uniq(cardTags.sort())))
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
      h("p", { class: "muted small" }, live.length + (live.length === 1 ? " card" : " cards") + " in the deck."),
      h("span", { class: "lib-bar-right" },
        archived.length ? btn(state.showArchived ? "Hide archived" : "Show archived (" + archived.length + ")",
          function () { state.showArchived = !state.showArchived; Pocket.app.render(); }, "text-btn lib-act") : null,
        btn("New card", add))));
    root.appendChild(live.length
      ? h("div", { class: "cards lib-fs" }, live.map(freestyleCard))
      : ui.empty("No freestyle cards in the deck. Add one and it'll come up on freestyle days.", btn("New card", add)));
    if (state.showArchived && archived.length) {
      root.appendChild(ui.section("Archived", { hint: "These never come up in your sessions.", class: "lib-archived" },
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
    _moveChoreo: moveChoreo, _shiftChoreo: shiftChoreo,
    _renumber: renumber, _listOf: listOf, _allTags: allTags, _routinesWith: routinesWith
  };
})();
