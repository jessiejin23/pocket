/* One day's checklist: the sessions planned for it, each opening into its
 * items, with the controls for that day (tick, move, remove). The Week
 * screen uses it for the day you open.
 *
 * Each session's header has a checkbox (done or not: the one place that says
 * so, and what logs its time) and a small minutes field you can type into.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.day = (function () {
  var ui = Pocket.ui, h = ui.h;
  var P = Pocket.planner, S = Pocket.store, D = Pocket.dates;

  // Screen-only state (not saved): which block is open, what just got ticked.
  var state = { open: {}, pop: null, cheerCheck: null, cheered: false };

  function openKey(date, plan) {
    if (Object.prototype.hasOwnProperty.call(state.open, date)) return state.open[date];
    var first = plan.blocks.filter(function (b) { return !b.done; })[0] || null;
    return first ? first.key : null;
  }

  function dayName(date) { return D.WEEKDAY_NAMES[D.weekday(date)]; }
  // "for today", or "for Tuesday" when Week has another day open.
  function forDay(date) { return date === D.today() ? "for today" : "for " + dayName(date); }

  // ---------- actions ----------

  function tick(date, b, it) {
    state.pop = b.key + "|" + it.key;
    state.cheerCheck = { date: date, key: b.key, wasDone: b.done };
    S.quiet(function (data) { P.toggleItem(data, date, b, it.key); });
    // Just finished the block? Fold it up and open the next unfinished one.
    var plan = P.planDay(S.get(), date);
    var now = plan.blocks.filter(function (x) { return x.key === b.key; })[0];
    if (now && now.done && !b.done) {
      var next = plan.blocks.filter(function (x) { return !x.done; })[0];
      state.open[date] = next ? next.key : "";
    }
    S.notify();
  }

  function moveDialog(date, b) {
    var days = D.weekDays(date).filter(function (d) { return d !== date; });
    var body = h("div", { class: "day-pick" }, days.map(function (d) {
      return h("button", {
        type: "button", class: "btn",
        onclick: function () {
          ui.closeDialog();
          S.change(function (data) { P.moveSession(data, date, b.key, d); });
          ui.toast("Moved to " + dayName(d) + ".");
        }
      }, D.pretty(d, { weekday: "short", month: "short", day: "numeric" }));
    }));
    ui.dialog("Move " + b.name + " to…", body, [{ label: "Cancel" }]);
  }

  // How long a session is: a choice of lengths, with its usual one (and
  // whatever it's set to now) always in the list.
  var LENGTHS = [];
  for (var m = 10; m <= 180; m += 10) LENGTHS.push(m);   // every 10 minutes, up to 3 hours
  function lengthSelect(current, usual) {
    var list = LENGTHS.slice();
    [current, usual].forEach(function (m) { if (m != null && list.indexOf(m) < 0) list.push(m); });
    list.sort(function (a, b) { return a - b; });
    return ui.select(list.map(function (m) {
      return { value: String(m), label: ui.duration(m) + (m === usual ? " (usual)" : "") };
    }), String(current));
  }

  // The form for a session's name and length, when you add one or
  // change it. Leaving the usual length stores nothing, so Conditioning keeps
  // following its routine's time. onSave(fields) gets { title?, minutes }.
  function sessionForm(title, t, now, usual, saveLabel, onSave) {
    var name = t.named ? h("input", { type: "text", maxlength: "80", placeholder: ":D" }) : null;
    if (name) name.value = now.title || "";
    var current = now.minutes != null ? now.minutes : usual;
    var length = lengthSelect(current, usual);
    function save() {
      var fields = { minutes: Number(length.value) === usual ? undefined : Number(length.value) };
      if (name) fields.title = name.value;
      onSave(fields);
    }
    var box = ui.dialog(title, h("div", null,
      name ? ui.field(t.id === "class" ? "Class name" : "Name", name) : null,
      ui.field("How long", length)
    ), [{ label: "Cancel" }, { label: saveLabel, primary: true, onclick: save }]);
    if (name) name.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); box.querySelector(".btn.primary").click(); }
    });
  }

  // "+ Add session": a small menu of the six session types. Rest goes straight
  // in; the others ask for a name and how long first.
  // onAdded: what to do afterwards (Week opens that day); otherwise just redraw.
  function addButton(date, text, onAdded) {
    function add(t, fields) {
      var added;
      S.quiet(function (data) { added = P.addSession(data, date, t.id, fields); });
      state.open[date] = added.id;
      if (onAdded) onAdded();
      S.notify();
    }
    return ui.menuButton(P.TYPES.map(function (t) {
      return {
        label: t.name, onclick: function () {
          if (t.session === false) { add(t); return; }
          var usual = P.defaultMinutes(S.get(), t.id);
          sessionForm("Add " + t.name.toLowerCase() + " " + forDay(date), t, {}, usual, "Add", function (fields) { add(t, fields); });
        }
      };
    }), "Add a session " + forDay(date), { text: text || "+ Add session", className: "text-btn add-session" });
  }

  // ⋯ → Edit class… (Edit conditioning…, and so on): its name and length.
  function editSession(date, b) {
    var t = P.typeOf(b.type), data = S.get(), s = P.sessionOf(data, date, b.key);
    if (!t || !s) return;
    var usual = P.defaultMinutes(data, t.id, s.routineId);
    sessionForm("Edit " + t.name.toLowerCase(), t, s, usual, "Save", function (fields) {
      S.change(function (d) { P.setSession(d, date, b.key, fields); });
    });
  }

  function removeSession(date, b) {
    function go() {
      S.change(function (data) { P.removeSession(data, date, b.key); });
      ui.toast(b.name + " removed.");
    }
    if (b.markedDone) ui.confirm("Remove " + b.name + "?", "It's marked done: its logged time goes too, and what you ticked in it.", "Remove", go);
    else if (b.doneCount) ui.confirm("Remove " + b.name + "?", "What you ticked in it goes too.", "Remove", go);
    else go();
  }

  // The checkbox on a session's header: done, or not. Done logs its time
  // (planner.js); the open session folds up and the next unfinished one opens.
  function markDone(date, plan, b) {
    var value = !b.done, wasOpen = openKey(date, plan) === b.key;
    state.pop = "session|" + b.key;
    state.cheerCheck = { date: date, key: b.key, wasDone: b.done };
    S.quiet(function (data) { P.setBlockDone(data, date, b, value); });
    if (value && wasOpen) {
      var next = P.planDay(S.get(), date).blocks.filter(function (x) { return !x.done; })[0];
      state.open[date] = next ? next.key : "";
    }
    S.notify();
  }

  // The small minutes field on a session's header. Typing its usual length
  // (or clearing it) goes back to following the usual length.
  function minutesField(date, b) {
    var inp = h("input", {
      type: "number", class: "min-input", min: "0", max: "600", step: "10", inputmode: "numeric",
      "aria-label": "Minutes for " + label(b), title: "How long, in minutes. Logged to your hours when you mark it done."
    });
    inp.value = String(b.minutes || 0);
    var last = inp.value;
    inp.addEventListener("change", function () {
      var v = inp.value.trim();
      if (v === last) return;
      var n = v === "" ? b.usual : Math.max(0, Math.min(600, Math.round(Number(v))));
      if (n == null || isNaN(n)) { inp.value = last; return; }
      S.change(function (data) { P.setSession(data, date, b.key, { minutes: n === b.usual ? undefined : n }); });
    });
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });
    return h("label", { class: "block-min" }, inp, h("span", null, "min"));
  }

  function label(b) { return b.title ? b.name + ": " + b.title : b.name; }

  function addChoreoDialog(date) {
    var monthYear = D.parse(date).toLocaleDateString(undefined, { month: "short", year: "numeric" });
    var f = {
      choreographer: h("input", { type: "text", placeholder: "Who taught it" }),
      song: h("input", { type: "text", placeholder: "optional" }),
      date: h("input", { type: "text", value: monthYear }),
      link: h("input", { type: "url", placeholder: "Instagram link, optional" }),
      notes: h("textarea", { rows: "4", placeholder: "Fix notes, one per line" }),
      where: ui.select([
        { value: "top", label: "Top of Drilling (drill it next)" },
        { value: "bottom", label: "Bottom of Drilling" },
        { value: "want", label: "Want to learn" }
      ], "top")
    };
    ui.dialog("Add this choreo to my board", h("div", null,
      ui.field("Choreographer", f.choreographer), ui.field("Song", f.song), ui.field("Date", f.date),
      ui.field("Link", f.link), ui.field("Fix notes", f.notes), ui.field("Where", f.where)
    ), [
      { label: "Cancel" },
      {
        label: "Add", primary: true, onclick: function () {
          var who = f.choreographer.value.trim(), song = f.song.value.trim();
          if (!who && !song) { f.choreographer.focus(); return false; }
          var where = f.where.value;
          S.change(function (data) {
            var list = where === "want" ? "want" : "drilling";
            var same = data.choreos.filter(function (c) { return c.list === list; });
            var orders = same.map(function (c) { return c.order || 0; });
            var order = where === "top" ? (orders.length ? Math.min.apply(null, orders) - 1 : 1) : (orders.length ? Math.max.apply(null, orders) + 1 : 1);
            data.choreos.push({
              id: S.uid("ch"), list: list, order: order, choreographer: who, song: song,
              date: f.date.value.trim(), link: f.link.value.trim(),
              notes: f.notes.value.split("\n").map(function (s) { return s.trim(); }).filter(Boolean)
            });
          });
          ui.toast("Added to your board.");
        }
      }
    ]);
  }

  // ---------- pieces ----------

  function emptyEl(message, action) { return ui.empty(message, action); }

  function itemEl(date, b, it) {
    var key = b.key + "|" + it.key;
    var sub = [];
    if (it.cue) sub.push(h("span", { class: "cue-note" }, it.cue));
    if (it.note) sub.push(h("span", null, it.note));
    if (it.link) sub.push(ui.link(it.link, "reference"));

    var right = [];
    if (it.last) right.push(h("span", { class: "last", title: "Last logged " + D.short(it.last.date) }, "last: " + it.last.value));
    if (it.logKey) {
      var timer = null;
      right.push(h("input", {
        class: "log", type: "text", value: it.log, placeholder: "note", title: "Weight or reps today", "aria-label": "Weight or reps for " + it.name,
        oninput: function (e) {
          var v = e.target.value;
          clearTimeout(timer);
          timer = setTimeout(function () { S.quiet(function (data) { P.setLog(data, date, it.logKey, v); }); }, 300);
        },
        onchange: function (e) { S.quiet(function (data) { P.setLog(data, date, it.logKey, e.target.value); }); }
      }));
    }
    if (it.dose) right.push(h("span", { class: "dose" }, it.dose));

    var actions = [];
    if (it.swappable) {
      actions.push(h("button", {
        type: "button", class: "text-btn", title: "Show a different item instead",
        onclick: function () { S.change(function (data) { P.swapItem(data, date, b.key, it.key); }); }
      }, "swap"));
    }
    actions.push(h("button", {
      type: "button", class: "x-btn", title: "Remove " + forDay(date), "aria-label": "Remove " + it.name + " " + forDay(date),
      onclick: function () { S.change(function (data) { P.removeItem(data, date, b.key, it.key); }); }
    }, "×"));

    if (b.fill === "freestyle") {
      return h("div", { class: "item card-item" + (it.done ? " done" : "") },
        ui.checkbox(it.done, it.name, function () { tick(date, b, it); }, { pop: state.pop === key }),
        h("div", { class: "item-main" },
          h("div", { class: "item-name" }, it.name),
          it.how ? h("p", { class: "how" }, it.how) : null,
          it.watch ? h("p", { class: "watch" }, h("b", null, "Watch for: "), it.watch) : null),
        h("div", { class: "item-actions" }, actions));
    }

    return h("div", { class: "item" + (it.done ? " done" : "") + (it.optional ? " optional" : "") },
      ui.checkbox(it.done, it.name, function () { tick(date, b, it); }, { pop: state.pop === key }),
      h("div", { class: "item-main" },
        h("span", { class: "item-name" }, it.name, it.optional ? h("span", { class: "tag" }, "optional") : null),
        sub.length ? h("span", { class: "item-sub" }, sub) : null),
      right.length ? h("div", { class: "item-right" }, right) : null,
      h("div", { class: "item-actions" }, actions));
  }

  function bodyEl(date, b) {
    var kids = [];
    if (b.note) kids.push(h("p", { class: "block-note" }, b.note));

    if (b.fill === "routine" && S.get().routines.length > 1) {
      kids.push(h("div", { class: "block-tools" },
        h("label", { class: "inline-field" }, "Routine ",
          ui.select(S.get().routines.map(function (r) { return { value: r.id, label: r.name }; }), b.routineId, function (v) {
            S.change(function (data) { P.setSession(data, date, b.key, { routineId: v }); });
          }))));
    }

    if (b.fill === "choreo") {
      var extras = [];
      if (b.link) extras.push(ui.link(b.link, "video"));
      if (b.choices && b.choices.length > 1) {
        extras.push(h("label", { class: "inline-field" }, "Drill ",
          ui.select(b.choices.map(function (c) { return { value: c.id, label: c.name }; }), b.choreoId, function (v) {
            S.change(function (data) { P.setPick(data, date, b.key, { choreoId: v }); });
          })));
      }
      if (extras.length) kids.push(h("div", { class: "block-tools" }, extras));
    }

    if (b.empty) {
      var action = null;
      if (b.fill === "choreo") action = h("button", { type: "button", class: "btn small", onclick: function () { addChoreoDialog(date); } }, "Add a choreo");
      kids.push(emptyEl(b.empty, action));
    }

    var lastGroup = null;
    b.items.forEach(function (it) {
      if (it.group && it.group !== lastGroup) {
        lastGroup = it.group;
        kids.push(h("div", { class: "group" }, h("span", null, it.group), it.groupNote ? h("small", null, it.groupNote) : null));
      }
      kids.push(itemEl(date, b, it));
    });

    if (b.fill === "freestyle" && !b.empty) {
      kids.push(h("div", { class: "block-tools" },
        h("button", { type: "button", class: "btn small", onclick: function () { S.change(function (data) { P.drawAgain(data, date, b.key); }); } }, "Draw again"),
        ui.timer(date + "|" + b.key, b.timerSec, function (sec) {
          S.change(function (data) { data.settings.freestyleTimerSec = sec; });
        })));
    }

    if (b.fill === "curriculum" && b.rotation && b.rotation.length > 1) {
      kids.push(h("div", { class: "block-tools" },
        h("label", { class: "inline-field" }, "Style ",
          ui.select(S.get().curricula.map(function (c) { return { value: c.id, label: c.name }; }), b.curriculumId, function (v) {
            S.change(function (d) { P.setPick(d, date, b.key, { curriculumId: v }); delete (d.days[date].swaps || {})[b.key]; });
          }))));
    }

    if (b.addChoreoButton) {
      kids.push(h("div", { class: "block-tools" },
        h("button", { type: "button", class: "btn small", onclick: function () { addChoreoDialog(date); } }, "Add this choreo to my board")));
    }

    if (b.hiddenItems) {
      kids.push(h("p", { class: "muted small" }, b.hiddenItems + (b.hiddenItems === 1 ? " item" : " items") + " removed " + forDay(date) + " · ",
        h("button", { type: "button", class: "text-btn", onclick: function () { S.change(function (data) { P.restoreItems(data, date, b.key); }); } }, "bring back")));
    }
    return h("div", { class: "block-body" }, kids);
  }

  function blockEl(date, plan, b) {
    var isOpen = openKey(date, plan) === b.key;
    var cheer = state.cheerCheck && state.cheerCheck.date === date && state.cheerCheck.key === b.key && !state.cheerCheck.wasDone && b.done;
    if (cheer) state.cheered = true;

    var check = ui.checkbox(b.done, label(b) + " done", function () { markDone(date, plan, b); }, { pop: state.pop === "session|" + b.key });
    check.title = b.done ? "Done. Untick if it isn't" : "Mark done";

    var head = h("button", {
      type: "button", class: "block-head", "aria-expanded": isOpen ? "true" : "false",
      onclick: function () { state.open[date] = isOpen ? "" : b.key; Pocket.app.render(); }
    },
      h("span", { class: "block-name" }, b.name),
      b.detail ? h("span", { class: "block-detail" }, b.detail) : null,
      h("span", { class: "block-count" }, b.done ? "done" : (b.total ? b.doneCount + " of " + b.total : "")),
      cheer ? Pocket.mascot.el("cheer", "cheer") : null
    );

    var menu = ui.menuButton([
      b.session ? { label: "Edit " + b.name.toLowerCase() + "…", onclick: function () { editSession(date, b); } } : null,
      { label: "Move to another day…", onclick: function () { moveDialog(date, b); } },
      { label: "Remove", onclick: function () { removeSession(date, b); } }
    ], "Options for " + b.name);

    return h("section", { class: "block" + (b.done ? " done" : "") + (isOpen ? " open" : "") },
      h("div", { class: "block-top" }, check, head, b.session ? minutesField(date, b) : null, menu),
      isOpen ? bodyEl(date, b) : null);
  }

  // The checklist column for a date.
  // opts.add: show "+ Add session" under the sessions (the Week screen).
  function render(date, plan, opts) {
    plan = plan || P.planDay(S.get(), date);
    opts = opts || {};
    var col = h("div", { class: "checklist" },
      plan.blocks.length ? plan.blocks.map(function (b) { return blockEl(date, plan, b); })
        : emptyEl(["Nothing planned " + (date === D.today() ? "today" : "on " + dayName(date)) + ". ", addButton(date, "Add a session"), "."]),
      opts.add && plan.blocks.length ? h("div", { class: "day-tools" }, addButton(date)) : null);
    // One-shot effects are used up once drawn.
    var cheered = state.cheered;
    state.pop = null;
    state.cheerCheck = null;
    state.cheered = false;
    if (cheered && !ui.reducedMotion()) {
      var m = document.querySelector(".brand .mascot");
      if (m) { m.classList.remove("hop"); void m.getBoundingClientRect(); m.classList.add("hop"); }
    }
    return col;
  }

  return { render: render, addButton: addButton, addChoreoDialog: addChoreoDialog, state: state };
})();
