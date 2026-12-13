/* One day's checklist: the blocks, daily basics, and the controls for
 * changing that day only (skip, add, move, switch). Today uses it, and the
 * Week screen uses it for any other day.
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
  // "for today" on Today; "for Tuesday" when the Week screen opens another day.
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
          S.change(function (data) { P.moveBlock(data, date, b.key, d); });
          ui.toast("Moved to " + dayName(d) + ".");
        }
      }, D.pretty(d, { weekday: "short", month: "short", day: "numeric" }));
    }));
    ui.dialog("Move " + b.name + " to…", h("div", null, h("p", { class: "muted" }, "Only this week changes. Your template stays the same."), body), [{ label: "Cancel" }]);
  }

  function addBlockDialog(date) {
    var data = S.get();
    var types = data.blockTypes;
    var chosen = { type: types[0] && types[0].id, routineId: (data.routines[0] || {}).id, curriculumId: (data.curricula[0] || {}).id, minutes: "" };
    var extra = h("div");
    function paintExtra() {
      extra.innerHTML = "";
      var bt = types.filter(function (t) { return t.id === chosen.type; })[0];
      if (!bt) return;
      if (bt.fill === "routine") {
        extra.appendChild(ui.field("Routine", ui.select(data.routines.map(function (r) { return { value: r.id, label: r.name }; }), chosen.routineId, function (v) { chosen.routineId = v; })));
      } else if (bt.fill === "curriculum") {
        extra.appendChild(ui.field("Style", ui.select(data.curricula.map(function (c) { return { value: c.id, label: c.name }; }), chosen.curriculumId, function (v) { chosen.curriculumId = v; })));
      }
      extra.appendChild(ui.field("Minutes (optional)", h("input", {
        type: "number", min: "1", value: chosen.minutes, placeholder: bt.minutes ? String(bt.minutes) : "",
        oninput: function (e) { chosen.minutes = e.target.value; }
      })));
    }
    var typeSel = ui.select(types.map(function (t) { return { value: t.id, label: t.name }; }), chosen.type, function (v) { chosen.type = v; paintExtra(); });
    paintExtra();
    ui.dialog("Add a block for " + (date === D.today() ? "today" : dayName(date)), h("div", null,
      h("p", { class: "muted" }, "Just for this day. Your template stays the same."),
      ui.field("Block", typeSel), extra
    ), [
      { label: "Cancel" },
      {
        label: "Add", primary: true, onclick: function () {
          var bt = types.filter(function (t) { return t.id === chosen.type; })[0];
          if (!bt) return;
          var spec = { type: bt.id };
          if (bt.fill === "routine") spec.routineId = chosen.routineId;
          if (bt.fill === "curriculum") spec.curricula = [chosen.curriculumId];
          if (+chosen.minutes > 0) spec.minutes = +chosen.minutes;
          var added;
          S.change(function (d) { added = P.addBlock(d, date, spec); });
          state.open[date] = added.id;
          Pocket.app.render();
        }
      }
    ]);
  }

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

    if (b.fill === "choreo") {
      if (b.cue) kids.push(h("p", { class: "cue" }, h("b", null, "Cue: "), b.cue));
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
        h("label", { class: "inline-check" },
          h("input", { type: "checkbox", checked: b.focusOnly, onchange: function (e) {
            var on = e.target.checked;
            S.change(function (data) { P.setPick(data, date, b.key, { focusOnly: on, draws: 0 }); });
          } }),
          "Only cards for my focuses"),
        ui.timer(date + "|" + b.key, b.timerSec)));
      if (b.filterNote) kids.push(h("p", { class: "muted small" }, b.filterNote));
    }

    if (b.fill === "curriculum" && b.rotation && b.rotation.length > 1) {
      var data = S.get();
      var ids = data.curricula.filter(function (c) { return b.group.split(",").indexOf(c.id) >= 0; });
      kids.push(h("div", { class: "block-tools" },
        h("label", { class: "inline-field" }, date === D.today() ? "Style today " : "Style ",
          ui.select(ids.map(function (c) { return { value: c.id, label: c.name }; }), b.curriculumId, function (v) {
            S.change(function (d) { P.setPick(d, date, b.key, { curriculumId: v }); delete (d.days[date].swaps || {})[b.key]; });
          })),
        h("span", { class: "muted small" }, "Rotates: " + b.rotation.join(" → "))));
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

    var tags = [];
    if (b.optional) tags.push(h("span", { class: "tag" }, "optional"));
    if (b.changedBy) tags.push(h("span", { class: "tag energy-" + b.changedBy }, b.changedBy + " energy"));
    if (b.movedFrom) tags.push(h("span", { class: "tag" }, "from " + D.WEEKDAY_NAMES[D.weekday(b.movedFrom)]));
    if (b.origin === "added") tags.push(h("span", { class: "tag" }, date === D.today() ? "just today" : "just " + dayName(date)));

    var head = h("button", {
      type: "button", class: "block-head", "aria-expanded": isOpen ? "true" : "false",
      onclick: function () { state.open[date] = isOpen ? "" : b.key; Pocket.app.render(); }
    },
      h("span", { class: "block-name" }, b.name),
      b.detail ? h("span", { class: "block-detail" }, b.detail) : null,
      b.minutes ? h("span", { class: "block-min" }, b.minutes + " min") : null,
      tags,
      h("span", { class: "block-count" }, b.done ? "done" : (b.total ? b.doneCount + " of " + b.total : "")),
      cheer ? Pocket.mascot.el("cheer", "cheer") : null
    );

    var menu = ui.menuButton([
      !b.done ? { label: "Mark block done", onclick: function () { S.change(function (data) { P.setBlockDone(data, date, b, true); }); } } : null,
      b.markedDone ? { label: "Mark not done", onclick: function () { S.change(function (data) { P.setBlockDone(data, date, b, false); }); } } : null,
      b.hasAlt ? { label: "Switch to " + b.altName, onclick: function () { S.change(function (data) { P.switchAlt(data, date, b.key); }); } } : null,
      { label: "Move to another day…", onclick: function () { moveDialog(date, b); } },
      { label: b.origin === "template" ? "Skip " + forDay(date) : "Remove", onclick: function () { S.change(function (data) { P.removeBlock(data, date, b.key); }); } }
    ], "Options for " + b.name);

    return h("section", { class: "block" + (b.done ? " done" : "") + (isOpen ? " open" : "") },
      h("div", { class: "block-top" }, head, menu),
      isOpen ? bodyEl(date, b) : null);
  }

  function basicsEl(date, basics) {
    return h("div", { class: "basics" },
      h("span", { class: "basics-name" }, basics.name),
      basics.items.map(function (it) {
        var key = "basics|" + it.key;
        return h("span", { class: "basic" + (it.done ? " done" : "") },
          ui.checkbox(it.done, it.name, function () {
            state.pop = key;
            S.change(function (data) { P.toggleItem(data, date, basics, it.key); });
          }, { pop: state.pop === key }),
          h("span", null, it.name));
      }),
      h("button", {
        type: "button", class: "x-btn", title: "Hide " + forDay(date), "aria-label": "Hide daily basics " + forDay(date),
        onclick: function () { S.change(function (data) { P.removeBlock(data, date, "basics"); }); }
      }, "×"));
  }

  function hiddenEl(date, plan) {
    var day = S.get().days[date] || {};
    var list = plan.hidden.slice();
    if (day.removed && day.removed.basics) list.push({ key: "basics", name: "Daily basics" });
    if (!list.length) return null;
    return h("div", { class: "hidden-list" }, list.map(function (x) {
      return h("p", { class: "muted small" },
        x.movedTo ? x.name + " moved to " + dayName(x.movedTo) + " · " : x.name + " skipped · ",
        h("button", { type: "button", class: "text-btn", onclick: function () { S.change(function (data) { P.restoreBlock(data, date, x.key); }); } }, "bring back"));
    }));
  }

  // The checklist column for a date.
  function render(date, plan) {
    plan = plan || P.planDay(S.get(), date);
    var col = h("div", { class: "checklist" },
      plan.blocks.length ? plan.blocks.map(function (b) { return blockEl(date, plan, b); })
        : emptyEl(date === D.today()
          ? (plan.basics ? "Nothing planned today, just your daily basics." : "Nothing planned today. Enjoy it.")
          : "Nothing planned " + forDay(date) + ". Add a block if you want one."),
      plan.basics ? basicsEl(date, plan.basics) : null,
      h("div", { class: "day-tools" },
        h("button", { type: "button", class: "text-btn", onclick: function () { addBlockDialog(date); } }, "+ Add a block")),
      hiddenEl(date, plan));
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

  return { render: render, addChoreoDialog: addChoreoDialog, state: state };
})();
