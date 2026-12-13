/* Settings: where everything in Pocket can be changed without touching code.
 * Six parts, each at its own address (#settings/<part>):
 *   seasons   which season applies when, each season's weekly template, and
 *             seasons switched on by hand
 *   blocks    block types and what low and high energy do to each
 *   daily     daily basics and the freestyle timer
 *   about     the About me text used in the review prompt
 *   review    the review reminder and the prompt template
 *   backup    download, restore, reset to starter content
 * #settings/seasons/<seasonId> opens that season's template (the Week screen links there).
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.settings = (function () {
  var ui = Pocket.ui || {}, h = ui.h;
  var S = Pocket.store, P = Pocket.planner, D = Pocket.dates;

  var PARTS = [
    { id: "seasons", label: "Seasons" },
    { id: "blocks", label: "Blocks & energy" },
    { id: "daily", label: "Daily" },
    { id: "about", label: "About me" },
    { id: "review", label: "Review" },
    { id: "backup", label: "Backup" }
  ];

  // How a block type fills itself in, in plain words.
  var FILLS = [
    { value: "routine", label: "A routine", plain: "a routine" },
    { value: "curriculum", label: "A curriculum", plain: "a curriculum" },
    { value: "choreo", label: "Your choreo board", plain: "your choreo board" },
    { value: "freestyle", label: "The freestyle deck", plain: "the freestyle deck" },
    { value: "items", label: "A fixed list", plain: "a fixed list" }
  ];

  // Fills where "how many" means something, and what one of them is called.
  var COUNT_UNIT = { curriculum: "item", freestyle: "card", choreo: "fix note" };
  var COUNT_DEFAULT = { curriculum: "3", freestyle: "1", choreo: "all" };

  var PLACEHOLDERS = [
    { key: "aboutMe", text: "your About me text" },
    { key: "activeFocuses", text: "your active focuses" },
    { key: "onDeckFocuses", text: "your on-deck focuses" },
    { key: "strengths", text: "your strengths" },
    { key: "lastReviewDate", text: "the date of your last review" },
    { key: "lastReviewSummary", text: "your last review's summary" },
    { key: "volumeSummary", text: "how much you trained since then, counted from your ticks" },
    { key: "extraContext", text: "anything else you add when you start a review" },
    { key: "pastedNotes", text: "the notes you paste in" }
  ];

  // ---------- screen-only state (not saved) ----------

  var state = {
    open: null,          // { seasonId: true }: which weekly templates are showing
    flashId: null,       // a season card to scroll to and highlight once
    linkPending: true,   // a fresh visit to #settings/seasons/<id> (not a redraw)
    refocus: null        // an element id to put the cursor back in after a redraw
  };
  if (typeof window !== "undefined") {
    window.addEventListener("hashchange", function () { state.linkPending = true; });
  }

  // ---------- small helpers ----------

  function find(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function num(v) {
    if (v === "" || v == null) return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function posNum(v) { var n = num(v); return n != null && n > 0 ? n : null; }
  function posInt(v) { var n = num(v); return n != null && n >= 1 ? Math.round(n) : null; }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function fillPlain(fill) { var f = FILLS.filter(function (x) { return x.value === fill; })[0]; return f ? f.plain : "nothing"; }
  function rangeText(r) { return D.short(r.start) + (r.end ? " – " + D.short(r.end) : " onward"); }
  function daysAgo(d) {
    var n = D.diffDays(d, D.today());
    return n <= 0 ? "today" : n === 1 ? "yesterday" : n + " days ago";
  }

  // How many template slots (or their "or…" alternatives) match.
  function slotsUsing(data, pred) {
    var n = 0;
    (data.seasons || []).forEach(function (s) {
      D.WEEKDAYS.forEach(function (wd) {
        ((s.week && s.week[wd]) || []).forEach(function (slot) {
          if (pred(slot) || (slot.alt && pred(slot.alt))) n++;
        });
      });
    });
    return n;
  }

  // A slot (or an "or…" alternative) in words: { name, detail }.
  function slotText(data, spec) {
    var bt = find(data.blockTypes, spec.type);
    var name = spec.label || (bt ? bt.name : "Deleted block type");
    var bits = [];
    var routine = bt && bt.fill === "routine" ? find(data.routines, spec.routineId) : null;
    if (bt && bt.fill === "routine") bits.push(routine ? routine.name : "no routine picked");
    if (bt && bt.fill === "curriculum") {
      var names = (spec.curricula || []).map(function (id) { var c = find(data.curricula, id); return c ? c.name : null; }).filter(Boolean);
      bits.push(names.length ? names.join(" → ") : "no curriculum picked");
    }
    // Same order as the planner: the slot's own minutes, then the routine's, then the type's.
    var min = spec.minutes != null ? spec.minutes : (routine && routine.minutes != null ? routine.minutes : (bt ? bt.minutes : null));
    if (min) bits.push(min + " min");
    if (spec.count != null && bt && COUNT_UNIT[bt.fill]) bits.push(plural(spec.count, COUNT_UNIT[bt.fill]));
    return { name: name, detail: bits.join(" · ") };
  }

  // Keep only the fields that matter for the spec's block type.
  function cleanSpec(data, obj) {
    var bt = find(data.blockTypes, obj.type);
    var out = { type: obj.type };
    var label = String(obj.label || "").trim();
    if (label) out.label = label;
    var m = posNum(obj.minutes);
    if (m != null) out.minutes = m;
    if (bt && COUNT_UNIT[bt.fill]) { var c = posInt(obj.count); if (c != null) out.count = c; }
    if (bt && bt.fill === "routine" && obj.routineId) out.routineId = obj.routineId;
    if (bt && bt.fill === "curriculum") out.curricula = (obj.curricula || []).slice();
    return out;
  }

  // What an energy rule does, in words: "becomes Mobility, 20 min" or "no change".
  function ruleText(data, bt, rule) {
    rule = rule || {};
    var unit = COUNT_UNIT[bt.fill] || "item";
    var parts = [];
    if (rule.becomes) {
      var t = find(data.blockTypes, rule.becomes);
      parts.push("becomes " + (t ? t.name : "a deleted block type"));
      if (rule.label) parts.push("called " + rule.label);
    } else if (rule.label) {
      parts.push("called " + rule.label);
    }
    if (rule.minutes != null) parts.push(rule.minutes + " min");
    if (!rule.becomes && rule.addMinutes) parts.push((rule.addMinutes > 0 ? "+" : "−") + Math.abs(rule.addMinutes) + " min");
    if (rule.count != null) parts.push(plural(rule.count, unit));
    if (!rule.becomes && rule.addCount) {
      parts.push(rule.addCount > 0 ? plural(rule.addCount, "more " + unit) : plural(-rule.addCount, "fewer " + unit));
    }
    if (rule.note) parts.push("its own note");
    if (rule.extras && rule.extras.length) parts.push("adds " + rule.extras.join(", ") + " (optional)");
    return parts.length ? parts.join(", ") : "no change";
  }

  // For each dated season, the name of an earlier season whose dates overlap it.
  function findOverlaps(data) {
    var out = {};
    var dated = (data.seasons || []).filter(function (s) { return s.mode === "dated"; });
    dated.forEach(function (b, j) {
      for (var i = 0; i < j; i++) {
        if (rangesOverlap(dated[i], b)) { out[b.id] = dated[i].name; break; }
      }
    });
    return out;
  }
  function rangesOverlap(a, b) {
    return (a.ranges || []).some(function (ra) {
      return ra.start && (b.ranges || []).some(function (rb) {
        return rb.start && ra.start <= (rb.end || "9999-12-31") && rb.start <= (ra.end || "9999-12-31");
      });
    });
  }

  // Lines of text → items, keeping the id of any line that was already there
  // (ticks are saved against item ids).
  function keepIds(oldItems, lines, prefix) {
    var pool = (oldItems || []).slice();
    return lines.map(function (name) {
      for (var i = 0; i < pool.length; i++) {
        if (pool[i].name === name) return pool.splice(i, 1)[0];
      }
      return { id: S.uid(prefix || "it"), name: name };
    });
  }

  function basicsOf(d) {
    if (!d.settings.dailyBasics) d.settings.dailyBasics = { on: true, items: [] };
    if (!d.settings.dailyBasics.items) d.settings.dailyBasics.items = [];
    return d.settings.dailyBasics;
  }

  function textIn(obj, key, attrs) {
    return h("input", Object.assign({ type: "text", value: obj[key] || "", oninput: function (e) { obj[key] = e.target.value; } }, attrs || {}));
  }
  function numIn(obj, key, attrs) {
    return h("input", Object.assign({ type: "number", min: "0", value: obj[key] != null ? obj[key] : "", oninput: function (e) { obj[key] = e.target.value; } }, attrs || {}));
  }
  function msgEl() { return h("p", { class: "st-msg", role: "status" }); }

  function downloadBackup() {
    var f = S.backupFile();
    ui.download(f.filename, f.text);
    ui.toast("Backup downloaded.");
    S.notify();
  }

  // ============ seasons ============

  function nowCard(data, today) {
    var now = P.seasonFor(data, today);
    var next = P.nextSeasonChange(data, today);
    var why = now.override
      ? (now.override.until ? "switched on by hand until " + D.short(now.override.until) : "switched on by hand")
      : (now.fallback ? "no season's dates cover today, so the fallback applies" : "by date");
    var fallback = ui.select(data.seasons.map(function (s) { return { value: s.id, label: s.name }; }),
      data.settings.fallbackSeasonId, function (v) { S.change(function (d) { d.settings.fallbackSeasonId = v; }); });
    return h("div", { class: "card st-now" },
      h("div", null,
        h("p", null, "Today: ", h("b", null, now.season ? now.season.name : "no season"), h("span", { class: "muted" }, " · " + why)),
        h("p", { class: "muted small" }, next
          ? "From " + D.pretty(next.date, { weekday: "short", month: "short", day: "numeric" }) + ": " + next.season.name + "."
          : "No change coming in the next year.")),
      h("label", { class: "inline-field st-fallback" }, "Used when no dates match", fallback));
  }

  function overridesSection(data, today) {
    var list = P.overridesFrom(data, today);
    var rows = list.map(function (o) {
      var s = find(data.seasons, o.seasonId);
      var current = o.from <= today;
      var when = (current ? "On since " + D.short(o.from) : "From " + D.short(o.from)) +
        (o.until ? (current ? ", until " : " to ") + D.short(o.until) : ", until you switch it off");
      return h("div", { class: "row" },
        h("div", { class: "row-main" },
          h("div", { class: "row-title" }, s ? s.name : "A deleted season", current ? h("span", { class: "tag st-on" }, "on now") : null),
          h("div", { class: "row-sub" }, when)),
        current
          ? h("button", { type: "button", class: "btn small", onclick: function () {
            S.change(function (d) { P.endOverride(d, o.id, today); });
            ui.toast((s ? s.name : "It") + " is off. The dated seasons apply again from today.");
          } }, "Switch off now")
          : h("button", { type: "button", class: "btn small", onclick: function () {
            S.change(function (d) { P.removeOverride(d, o.id); });
          } }, "Cancel it"));
    });
    return ui.section("Switched on by hand", {
      hint: "For stretches like an intensive or a trip: a season that takes over until a day you choose.",
      right: h("button", { type: "button", class: "btn small", onclick: function () { switchOnDialog(null); } }, "Switch a season on…")
    }, rows.length ? h("div", { class: "rows" }, rows) : h("p", { class: "muted small" }, "Nothing switched on. The dated seasons decide."));
  }

  function switchOnDialog(presetId) {
    var data = S.get(), today = D.today();
    var manual = data.seasons.filter(function (s) { return s.mode === "manual"; });
    var ordered = manual.concat(data.seasons.filter(function (s) { return s.mode !== "manual"; }));
    if (!ordered.length) return;
    var sel = ui.select(ordered.map(function (s) {
      return { value: s.id, label: s.name + (s.mode === "manual" ? "" : " (usually by date)") };
    }), presetId || ordered[0].id);
    var from = h("input", { type: "date", value: today });
    var until = h("input", { type: "date" });
    var msg = msgEl();
    ui.dialog("Switch a season on", h("div", null,
      h("p", { class: "muted" }, "It takes over from the dated seasons between these days."),
      ui.field("Season", sel),
      h("div", { class: "form-grid" },
        ui.field("From", from),
        ui.field("Last day", until, "Leave empty to keep it on until you switch it off.")),
      msg
    ), [
      { label: "Cancel" },
      {
        label: "Switch on", primary: true, onclick: function () {
          var f = from.value, u = until.value;
          if (!D.isYmd(f)) { msg.textContent = "Pick the first day."; return false; }
          if (u && u < f) { msg.textContent = "The last day can't be before the first."; return false; }
          var s = find(data.seasons, sel.value);
          S.change(function (d) { P.startOverride(d, sel.value, f, u); });
          ui.toast(s.name + " is on from " + D.pretty(f, { month: "short", day: "numeric" }) + ".");
        }
      }
    ]);
  }

  function seasonsPart(data, arg) {
    var today = D.today();
    var nowId = (P.seasonFor(data, today).season || {}).id;
    if (!state.open) { state.open = {}; if (nowId) state.open[nowId] = true; }
    var link = (arg || "").split("/")[1];
    if (link && state.linkPending && find(data.seasons, link)) { state.open[link] = true; state.flashId = link; }
    state.linkPending = false;
    // Older data may have switched-on seasons without ids; give them one.
    if ((data.overrides || []).some(function (o) { return !o.id; })) {
      S.quiet(function (d) { d.overrides.forEach(function (o) { if (!o.id) o.id = S.uid("ov"); }); });
    }
    var overlaps = findOverlaps(data);

    return [
      nowCard(data, today),
      overridesSection(data, today),
      ui.section("Seasons and weekly templates", {
        hint: "Seasons with dates switch on their own. If two overlap, the one higher in the list wins.",
        right: h("button", { type: "button", class: "btn small", onclick: function () { seasonDialog(null, null); } }, "+ New season")
      }, h("div", { class: "st-seasons" }, data.seasons.map(function (s, i) {
        return seasonCard(data, s, i, nowId, overlaps[s.id]);
      })))
    ];
  }

  function seasonCard(data, s, i, nowId, overlapsWith) {
    var open = !!state.open[s.id];
    var ranges = (s.ranges || []).filter(function (r) { return r.start; });
    var how = s.mode === "manual" ? "Only when you switch it on"
      : (ranges.length ? "By date: " + ranges.map(rangeText).join(" · ") : "By date, but no dates set yet");
    var busyDays = D.WEEKDAYS.filter(function (wd) { return ((s.week && s.week[wd]) || []).length; }).length;
    return h("div", { class: "card st-season", id: "st-season-" + s.id },
      h("div", { class: "st-season-head" },
        h("div", { class: "row-main" },
          h("div", { class: "st-title" },
            h("h3", null, s.name),
            s.id === nowId ? h("span", { class: "tag st-on" }, "today") : null,
            data.settings.fallbackSeasonId === s.id ? h("span", { class: "tag" }, "used when no dates match") : null),
          h("p", { class: "row-sub" }, how),
          s.note ? h("p", { class: "st-note" }, s.note) : null),
        ui.orderButtons(i, data.seasons.length, function (delta) {
          S.change(function (d) { ui.move(d.seasons, i, delta); });
        }, s.name),
        ui.menuButton([
          { label: "Edit name and dates…", onclick: function () { seasonDialog(s.id, null); } },
          s.mode === "manual" ? { label: "Switch it on…", onclick: function () { switchOnDialog(s.id); } } : null,
          { label: "New season from this one…", onclick: function () { seasonDialog(null, s.id); } },
          { label: "Delete…", danger: true, onclick: function () { deleteSeason(s.id); } }
        ], "Options for " + s.name)),
      overlapsWith ? h("p", { class: "st-warn" },
        "Some of these dates overlap " + overlapsWith + ", which is higher in the list, so " + overlapsWith +
        " wins on those days. Use the arrows to change the order.") : null,
      h("div", { class: "st-season-foot" },
        h("button", {
          type: "button", class: "btn small", "aria-expanded": open ? "true" : "false",
          onclick: function () { state.open[s.id] = !open; Pocket.app.render(); }
        }, open ? "Hide weekly template" : "Weekly template"),
        h("span", { class: "muted small" }, busyDays ? "Blocks on " + busyDays + " of 7 days" : "No blocks yet")),
      open ? weekEditor(data, s) : null);
  }

  function weekEditor(data, s) {
    return h("div", { class: "st-week" },
      h("p", { class: "muted small st-week-note" }, "Changes apply to every week of this season. Ticks you've already made stay."),
      D.WEEKDAYS.map(function (wd) { return dayRow(data, s, wd); }));
  }

  function dayRow(data, s, wd) {
    var slots = (s.week && s.week[wd]) || [];
    var dayName = D.WEEKDAY_NAMES[wd];
    return h("div", { class: "st-day" },
      h("div", { class: "st-day-name" }, dayName),
      h("div", { class: "st-slots" },
        slots.length ? slots.map(function (slot, i) { return slotRow(data, s, wd, slot, i, slots.length); })
          : h("p", { class: "muted small st-free" }, "Nothing planned"),
        h("div", { class: "st-day-tools" },
          h("button", { type: "button", class: "text-btn", onclick: function () { slotDialog(s.id, wd, null); } }, "+ Add a block"),
          slots.length ? h("button", { type: "button", class: "text-btn", onclick: function () { copyDayDialog(s.id, wd); } }, "Copy " + dayName + " to…") : null)));
  }

  function slotRow(data, s, wd, slot, i, n) {
    var t = slotText(data, slot);
    var dayName = D.WEEKDAY_NAMES[wd];
    return h("div", { class: "st-slot" },
      h("button", { type: "button", class: "st-slot-main", title: "Edit this block", onclick: function () { slotDialog(s.id, wd, i); } },
        h("b", null, t.name),
        t.detail ? h("span", { class: "st-slot-detail" }, t.detail) : null,
        slot.optional ? h("span", { class: "tag" }, "optional") : null,
        slot.alt ? h("span", { class: "st-slot-detail" }, "or " + slotText(data, slot.alt).name) : null),
      ui.orderButtons(i, n, function (delta) {
        S.change(function (d) { ui.move(find(d.seasons, s.id).week[wd], i, delta); });
      }, t.name),
      h("button", {
        type: "button", class: "x-btn", title: "Remove", "aria-label": "Remove " + t.name + " from " + dayName,
        onclick: function () {
          ui.confirm("Remove this block?", "Take " + t.name + " off every " + dayName + " in " + s.name + "?", "Remove", function () {
            S.change(function (d) { find(d.seasons, s.id).week[wd].splice(i, 1); });
          });
        }
      }, "×"));
  }

  // The fields that depend on a spec's block type, painted into `box`, editing `obj` in place.
  function typeFields(data, obj, box) {
    box.innerHTML = "";
    var bt = find(data.blockTypes, obj.type);
    if (!bt) return;
    var routine = bt.fill === "routine" ? find(data.routines, obj.routineId) : null;
    var minHint = bt.minutes ? String(bt.minutes) : (bt.fill === "routine" ? "the routine's" : "none");
    if (routine && routine.minutes) minHint = String(routine.minutes);
    box.appendChild(h("div", { class: "form-grid" },
      ui.field("Label", textIn(obj, "label", { placeholder: bt.name }), "Optional. Shown instead of the name."),
      ui.field("Minutes", numIn(obj, "minutes", { placeholder: minHint }), "Leave empty for the usual."),
      COUNT_UNIT[bt.fill]
        ? ui.field("How many " + COUNT_UNIT[bt.fill] + "s", numIn(obj, "count", { min: "1", placeholder: bt.count != null ? String(bt.count) : COUNT_DEFAULT[bt.fill] }), "Leave empty for the usual.")
        : null));
    if (bt.fill === "routine") {
      if (!data.routines.length) {
        box.appendChild(h("p", { class: "muted small" }, "There are no routines yet. Make one in Library → Conditioning."));
      } else {
        if (!find(data.routines, obj.routineId)) obj.routineId = data.routines[0].id;
        box.appendChild(ui.field("Routine", ui.select(data.routines.map(function (r) { return { value: r.id, label: r.name }; }), obj.routineId, function (v) { obj.routineId = v; })));
      }
    }
    if (bt.fill === "curriculum") {
      box.appendChild(h("div", { class: "field" },
        h("span", null, "Curricula, in the order they take turns"),
        rotationEditor(data, obj),
        h("small", null, "One style per session; the next one comes up after you practise.")));
    }
  }

  function rotationEditor(data, obj) {
    var box = h("div", { class: "st-rotation" });
    function paint() {
      box.innerHTML = "";
      var sel = (obj.curricula || []).filter(function (id) { return find(data.curricula, id); });
      obj.curricula = sel;
      sel.forEach(function (id, i) {
        var c = find(data.curricula, id);
        box.appendChild(h("div", { class: "st-rot-row" },
          h("label", { class: "inline-check" },
            h("input", { type: "checkbox", checked: true, onchange: function () { sel.splice(i, 1); paint(); } }),
            c.name),
          ui.orderButtons(i, sel.length, function (delta) { ui.move(sel, i, delta); paint(); }, c.name)));
      });
      data.curricula.filter(function (c) { return sel.indexOf(c.id) < 0; }).forEach(function (c) {
        box.appendChild(h("div", { class: "st-rot-row" },
          h("label", { class: "inline-check muted" },
            h("input", { type: "checkbox", onchange: function () { sel.push(c.id); paint(); } }),
            c.name)));
      });
      if (!data.curricula.length) box.appendChild(h("p", { class: "muted small" }, "There are no curricula yet. Make one in Library → Foundations."));
    }
    paint();
    return box;
  }

  function slotDialog(seasonId, wd, index) {
    var data = S.get();
    var season = find(data.seasons, seasonId);
    if (!season || !data.blockTypes.length) return;
    var isNew = index == null;
    var existing = isNew ? null : ((season.week && season.week[wd]) || [])[index];
    if (!isNew && !existing) return;
    var slot = isNew ? { id: S.uid("slot"), type: data.blockTypes[0].id } : S.clone(existing);
    var hasAlt = !!slot.alt;
    var alt = slot.alt ? S.clone(slot.alt) : {};
    var types = data.blockTypes.map(function (t) { return { value: t.id, label: t.name }; });
    var main = h("div"), altBox = h("div", { class: "st-alt-fields" });
    var msg = msgEl();

    if (!find(data.blockTypes, slot.type)) slot.type = data.blockTypes[0].id;
    var typeSel = ui.select(types, slot.type, function (v) { slot.type = v; typeFields(data, slot, main); });
    typeFields(data, slot, main);
    var optional = h("input", { type: "checkbox", checked: !!slot.optional });
    var altSel = ui.select([{ value: "", label: "Nothing else" }].concat(types), hasAlt ? alt.type : "", function (v) {
      hasAlt = !!v;
      if (v) { alt.type = v; typeFields(data, alt, altBox); } else altBox.innerHTML = "";
    });
    if (hasAlt) typeFields(data, alt, altBox);

    function problem(spec) {
      var bt = find(data.blockTypes, spec.type);
      if (!bt) return "Pick a block.";
      if (bt.fill === "curriculum" && !(spec.curricula || []).length) return "Pick at least one curriculum for " + (spec.label || bt.name) + ".";
      return null;
    }

    ui.dialog((isNew ? "Add a block on " : "Edit a block on ") + D.WEEKDAY_NAMES[wd] + "s", h("div", null,
      h("p", { class: "muted" }, season.name),
      ui.field("Block", typeSel),
      main,
      h("label", { class: "inline-check st-gap" }, optional, "Optional: doesn't count toward your week unless you do it"),
      h("div", { class: "st-alt" },
        ui.field("Or…", altSel, "For days like “class or choreo drill”: one tap on the day switches to this instead."),
        altBox),
      msg
    ), [
      { label: "Cancel" },
      {
        label: isNew ? "Add" : "Save", primary: true, onclick: function () {
          var out = Object.assign({ id: slot.id }, cleanSpec(data, slot));
          if (optional.checked) out.optional = true;
          if (hasAlt && alt.type) out.alt = cleanSpec(data, alt);
          var err = problem(out) || (out.alt && problem(out.alt));
          if (err) { msg.textContent = err; return false; }
          S.change(function (d) {
            var s = find(d.seasons, seasonId);
            if (!s.week) s.week = {};
            if (!s.week[wd]) s.week[wd] = [];
            if (isNew) s.week[wd].push(out);
            else s.week[wd][index] = out;
          });
        }
      }
    ], { wide: true });
  }

  function copyDayDialog(seasonId, wd) {
    var others = D.WEEKDAYS.filter(function (x) { return x !== wd; });
    var checks = {};
    var name = D.WEEKDAY_NAMES[wd];
    ui.dialog("Copy " + name + " to…", h("div", null,
      h("p", { class: "muted" }, "The days you pick get a copy of " + name + "'s blocks, replacing what they have now."),
      h("div", { class: "st-checks" }, others.map(function (x) {
        checks[x] = h("input", { type: "checkbox" });
        return h("label", { class: "inline-check" }, checks[x], D.WEEKDAY_NAMES[x]);
      }))
    ), [
      { label: "Cancel" },
      {
        label: "Copy", primary: true, onclick: function () {
          var targets = others.filter(function (x) { return checks[x].checked; });
          if (!targets.length) return false;
          S.change(function (d) {
            var s = find(d.seasons, seasonId);
            var src = (s.week && s.week[wd]) || [];
            targets.forEach(function (t) {
              s.week[t] = src.map(function (slot) { return Object.assign(S.clone(slot), { id: S.uid("slot") }); });
            });
          });
          ui.toast("Copied to " + plural(targets.length, "day") + ".");
        }
      }
    ]);
  }

  // Edit a season's name, dates and note; or make a new one (optionally copying another's week).
  function seasonDialog(seasonId, copyFromId) {
    var data = S.get();
    var orig = seasonId ? find(data.seasons, seasonId) : null;
    var src = copyFromId ? find(data.seasons, copyFromId) : null;
    var w = {
      mode: orig ? orig.mode : (src ? src.mode : "dated"),
      ranges: orig ? S.clone(orig.ranges || []) : []
    };
    if (!w.ranges.length) w.ranges.push({ start: "", end: "" });
    var name = h("input", { type: "text", value: orig ? orig.name : (src ? src.name + " (copy)" : "") });
    var note = h("textarea", { rows: "2", placeholder: "Optional: what this season is for" });
    note.value = orig ? (orig.note || "") : "";
    var msg = msgEl();

    var rangesBox = h("div", { class: "st-ranges" });
    function paintRanges() {
      rangesBox.innerHTML = "";
      w.ranges.forEach(function (r, i) {
        rangesBox.appendChild(h("div", { class: "st-range" },
          h("input", { type: "date", value: r.start || "", "aria-label": "First day", oninput: function (e) { r.start = e.target.value; } }),
          h("span", { class: "muted" }, "to"),
          h("input", { type: "date", value: r.end || "", "aria-label": "Last day (optional)", oninput: function (e) { r.end = e.target.value; } }),
          h("button", {
            type: "button", class: "x-btn", title: "Remove these dates", "aria-label": "Remove these dates",
            onclick: function () { w.ranges.splice(i, 1); paintRanges(); }
          }, "×")));
      });
      rangesBox.appendChild(h("button", { type: "button", class: "text-btn small", onclick: function () { w.ranges.push({ start: "", end: "" }); paintRanges(); } }, "+ Add more dates"));
    }
    paintRanges();
    var datesWrap = h("div", { class: "field" },
      h("span", null, "Dates"), rangesBox,
      h("small", null, "Leave the last day empty to keep going until another season starts. Add more dates to reuse this template, e.g. for every break."));
    datesWrap.style.display = w.mode === "dated" ? "" : "none";
    var modeSel = ui.select([
      { value: "dated", label: "By date" },
      { value: "manual", label: "Only when I switch it on" }
    ], w.mode, function (v) { w.mode = v; datesWrap.style.display = v === "dated" ? "" : "none"; });
    var startFrom = orig ? null : ui.select([{ value: "", label: "An empty week" }].concat(data.seasons.map(function (s) {
      return { value: s.id, label: "A copy of " + s.name + "'s week" };
    })), copyFromId || "");

    ui.dialog(orig ? "Edit " + orig.name : "New season", h("div", null,
      ui.field("Name", name),
      ui.field("Switches on", modeSel),
      datesWrap,
      startFrom ? ui.field("Start with", startFrom) : null,
      ui.field("Note", note),
      msg
    ), [
      { label: "Cancel" },
      {
        label: orig ? "Save" : "Make it", primary: true, onclick: function () {
          var nm = name.value.trim();
          if (!nm) { msg.textContent = "Give it a name."; name.focus(); return false; }
          var ranges = w.ranges.filter(function (r) { return r.start || r.end; }).map(function (r) { return { start: r.start || "", end: r.end || "" }; });
          if (w.mode === "dated") {
            for (var i = 0; i < ranges.length; i++) {
              if (!D.isYmd(ranges[i].start)) { msg.textContent = "Each set of dates needs a first day."; return false; }
              if (ranges[i].end && ranges[i].end < ranges[i].start) { msg.textContent = "A last day can't be before its first day."; return false; }
            }
          }
          var newId = null;
          S.change(function (d) {
            if (orig) {
              var s = find(d.seasons, orig.id);
              s.name = nm; s.mode = w.mode; s.ranges = ranges; s.note = note.value.trim();
              return;
            }
            var from = startFrom.value ? find(d.seasons, startFrom.value) : null;
            var week = {};
            D.WEEKDAYS.forEach(function (wd) {
              week[wd] = from ? ((from.week && from.week[wd]) || []).map(function (slot) {
                return Object.assign(S.clone(slot), { id: S.uid("slot") });
              }) : [];
            });
            var ns = { id: S.uid("season"), name: nm, mode: w.mode, ranges: ranges, note: note.value.trim(), week: week };
            d.seasons.push(ns);
            newId = ns.id;
            state.open[ns.id] = true;
            state.flashId = ns.id;
          });
          if (newId) Pocket.app.render();
        }
      }
    ]);
  }

  function deleteSeason(id) {
    var data = S.get(), s = find(data.seasons, id);
    if (!s) return;
    if (data.settings.fallbackSeasonId === id || data.seasons.length < 2) {
      ui.dialog("Can't delete this one yet", h("p", null,
        s.name + " is the season used when no dates match. Pick a different one for that at the top of this page first."), [{ label: "OK" }]);
      return;
    }
    ui.confirm("Delete " + s.name + "?", "Its weekly template goes too. Days in its dates will follow whichever season applies instead.", "Delete", function () {
      S.change(function (d) {
        d.seasons = d.seasons.filter(function (x) { return x.id !== id; });
        d.overrides = (d.overrides || []).filter(function (o) { return o.seasonId !== id; });
      });
      ui.toast("Deleted " + s.name + ".");
    });
  }

  // ============ block types and energy ============

  function blocksPart(data) {
    return ui.section("Block types", {
      hint: "The kinds of blocks your weekly templates are made of, and what your energy setting does to each.",
      right: h("button", { type: "button", class: "btn small", onclick: function () { typeDialog(null); } }, "+ New block type")
    }, h("div", { class: "cards st-types" }, data.blockTypes.map(function (bt) { return typeCard(data, bt); })));
  }

  function typeCard(data, bt) {
    var uses = slotsUsing(data, function (s) { return s.type === bt.id; });
    var items = bt.fill === "items" ? (bt.items || []).map(function (i) { return i.name; }) : [];
    return h("div", { class: "card st-type" },
      h("div", { class: "st-card-head" },
        h("h3", null, bt.name),
        ui.menuButton([
          { label: "Edit…", onclick: function () { typeDialog(bt.id); } },
          { label: "Delete…", danger: true, onclick: function () { deleteType(bt.id); } }
        ], "Options for " + bt.name)),
      h("p", { class: "st-line" }, "Fills from " + fillPlain(bt.fill) + (bt.minutes ? " · " + bt.minutes + " min" : "")),
      items.length ? h("p", { class: "row-sub" }, items.join(" · ")) : null,
      bt.session === false ? h("p", { class: "row-sub" }, "Doesn't count as a training session.") : null,
      h("p", { class: "st-line" }, h("b", null, "Low energy: "), ruleText(data, bt, bt.low)),
      h("p", { class: "st-line" }, h("b", null, "High energy: "), ruleText(data, bt, bt.high)),
      h("p", { class: "row-sub st-uses" }, uses ? "In " + plural(uses, "weekly template slot") : "Not in any weekly template yet"),
      h("div", { class: "st-actions" }, h("button", { type: "button", class: "btn small", onclick: function () { typeDialog(bt.id); } }, "Edit")));
  }

  // One energy level's editor. Returns { el, read }: read() gives the rule
  // to save ({} for no change), or null if it's incomplete.
  function energyPanel(data, w, level) {
    var r = S.clone(w[level] || {});
    if (Array.isArray(r.extras)) r.extras = r.extras.join("\n");
    var mode = r.becomes ? "becomes" : (Object.keys(r).length ? "changes" : "none");
    var content = h("div");
    function others() { return data.blockTypes.filter(function (t) { return t.id !== w.id; }); }
    function extrasIn() {
      var t = h("textarea", { rows: "2", placeholder: "One per line. Each is an optional tick box.", oninput: function (e) { r.extras = e.target.value; } });
      t.value = r.extras || "";
      return t;
    }
    function paint() {
      content.innerHTML = "";
      if (mode === "becomes") {
        var list = others();
        if (!list.some(function (t) { return t.id === r.becomes; })) r.becomes = list[0] ? list[0].id : "";
        content.appendChild(h("div", { class: "form-grid" },
          ui.field("Becomes", list.length
            ? ui.select(list.map(function (t) { return { value: t.id, label: t.name }; }), r.becomes, function (v) { r.becomes = v; })
            : h("p", { class: "muted small" }, "Make another block type first.")),
          ui.field("Label", textIn(r, "label", { placeholder: "optional" })),
          ui.field("Minutes", numIn(r, "minutes", { placeholder: "usual" })),
          ui.field("How many items", numIn(r, "count", { min: "1", placeholder: "usual" }))));
        content.appendChild(ui.field("Note", textIn(r, "note", { placeholder: "optional, e.g. what to do instead" })));
        content.appendChild(ui.field("Extra optional items", extrasIn()));
      } else if (mode === "changes") {
        content.appendChild(h("div", { class: "form-grid" },
          ui.field("Label", textIn(r, "label", { placeholder: "keep the name" })),
          ui.field("Set minutes to", numIn(r, "minutes", { placeholder: "usual" })),
          ui.field("Or add minutes", numIn(r, "addMinutes", { min: null, placeholder: "e.g. 10" }), "Use a minus for fewer."),
          ui.field("Set items to", numIn(r, "count", { min: "1", placeholder: "usual" })),
          ui.field("Or add items", numIn(r, "addCount", { min: null, placeholder: "e.g. 1" }))));
        content.appendChild(ui.field("Note", textIn(r, "note", { placeholder: "optional, replaces the usual note" })));
        content.appendChild(ui.field("Extra optional items", extrasIn()));
      }
    }
    var modeSel = ui.select([
      { value: "none", label: "No change" },
      { value: "becomes", label: "Becomes another block" },
      { value: "changes", label: "Changes this block" }
    ], mode, function (v) { mode = v; paint(); });
    paint();

    function read() {
      if (mode === "none") return {};
      var out = {};
      if (mode === "becomes") {
        if (!r.becomes || !find(data.blockTypes, r.becomes)) return null;
        out.becomes = r.becomes;
      }
      var label = String(r.label || "").trim();
      if (label) out.label = label;
      var m = posNum(r.minutes);
      if (m != null) out.minutes = m;
      else if (mode === "changes") { var am = num(r.addMinutes); if (am) out.addMinutes = am; }
      var c = posInt(r.count);
      if (c != null) out.count = c;
      else if (mode === "changes") { var ac = num(r.addCount); if (ac) out.addCount = Math.round(ac); }
      var note = String(r.note || "").trim();
      if (note) out.note = note;
      var extras = ui.toLines(r.extras);
      if (extras.length) out.extras = extras;
      return out;
    }

    var el = h("fieldset", { class: "st-energy" },
      h("legend", null, level === "low" ? "Low energy" : "High energy"),
      ui.field("What happens", modeSel),
      content);
    return { el: el, read: read };
  }

  function typeDialog(typeId) {
    var data = S.get();
    var orig = typeId ? find(data.blockTypes, typeId) : null;
    var w = orig ? S.clone(orig) : { id: S.uid("bt"), name: "", fill: "items", minutes: null, count: null, items: [], note: "", low: {}, high: {} };
    var name = h("input", { type: "text", value: w.name });
    var minutes = h("input", { type: "number", min: "0", value: w.minutes != null ? w.minutes : "", placeholder: "none" });
    var count = h("input", { type: "number", min: "1", value: w.count != null ? w.count : "" });
    var note = h("textarea", { rows: "2", placeholder: "Optional: a line shown inside the block, like a reminder" });
    note.value = w.note || "";
    var items = h("textarea", { rows: "4", placeholder: "One per line" });
    items.value = (w.items || []).map(function (i) { return i.name; }).join("\n");
    var session = h("input", { type: "checkbox", checked: w.session !== false });
    var choreoBtn = h("input", { type: "checkbox", checked: !!w.addChoreoButton });
    var countWrap = ui.field("How many", count, "Leave empty for the usual.");
    var itemsWrap = ui.field("Items", items, "One per line. Each becomes a tick box.");
    var msg = msgEl();
    function paintFill() {
      var unit = COUNT_UNIT[w.fill];
      countWrap.style.display = unit ? "" : "none";
      if (unit) { countWrap.firstChild.textContent = "How many " + unit + "s"; count.placeholder = COUNT_DEFAULT[w.fill]; }
      itemsWrap.style.display = w.fill === "items" ? "" : "none";
    }
    var fillSel = ui.select(FILLS, w.fill, function (v) { w.fill = v; paintFill(); });
    paintFill();
    var low = energyPanel(data, w, "low"), high = energyPanel(data, w, "high");

    ui.dialog(orig ? "Edit " + orig.name : "New block type", h("div", null,
      h("div", { class: "form-grid" },
        ui.field("Name", name),
        ui.field("Fills from", fillSel),
        ui.field("Usual minutes", minutes),
        countWrap),
      itemsWrap,
      ui.field("Note", note),
      h("div", { class: "st-checks" },
        h("label", { class: "inline-check" }, session, "Counts as a training session"),
        h("label", { class: "inline-check" }, choreoBtn, "Show an “Add this choreo to my board” button")),
      low.el, high.el,
      msg
    ), [
      { label: "Cancel" },
      {
        label: orig ? "Save" : "Add", primary: true, onclick: function () {
          var nm = name.value.trim();
          if (!nm) { msg.textContent = "Give it a name."; name.focus(); return false; }
          var lowRule = low.read(), highRule = high.read();
          if (!lowRule || !highRule) { msg.textContent = "Pick which block it becomes."; return false; }
          var out = Object.assign(w, {
            name: nm, minutes: posNum(minutes.value), count: COUNT_UNIT[w.fill] ? posInt(count.value) : null,
            note: note.value.trim(), low: lowRule, high: highRule
          });
          if (w.fill === "items") out.items = keepIds(orig ? orig.items : [], ui.toLines(items.value), "it");
          else out.items = orig ? (orig.items || []) : [];
          if (session.checked) delete out.session; else out.session = false;
          if (choreoBtn.checked) out.addChoreoButton = true; else delete out.addChoreoButton;
          S.change(function (d) {
            if (orig) {
              for (var i = 0; i < d.blockTypes.length; i++) if (d.blockTypes[i].id === orig.id) d.blockTypes[i] = out;
            } else d.blockTypes.push(out);
          });
          ui.toast(orig ? "Saved." : "Added " + nm + ".");
        }
      }
    ], { wide: true });
  }

  function deleteType(id) {
    var data = S.get(), bt = find(data.blockTypes, id);
    if (!bt) return;
    var uses = slotsUsing(data, function (s) { return s.type === id; });
    var turnInto = data.blockTypes.filter(function (t) {
      return t.id !== id && ((t.low && t.low.becomes === id) || (t.high && t.high.becomes === id));
    }).map(function (t) { return t.name; });
    var text = uses
      ? "It's in " + plural(uses, "weekly template slot") + ". Those will say “This block type was deleted” until you change them."
      : "It isn't in any weekly template.";
    if (turnInto.length) text += " " + turnInto.join(", ") + (turnInto.length === 1 ? " turns" : " turn") + " into it on low or high energy; that energy change will be cleared.";
    ui.confirm("Delete " + bt.name + "?", text, "Delete", function () {
      S.change(function (d) {
        d.blockTypes = d.blockTypes.filter(function (t) { return t.id !== id; });
        d.blockTypes.forEach(function (t) {
          ["low", "high"].forEach(function (l) { if (t[l] && t[l].becomes === id) t[l] = {}; });
        });
      });
      ui.toast("Deleted " + bt.name + ".");
    });
  }

  // ============ daily basics and the freestyle timer ============

  function dailyPart(data) {
    var db = data.settings.dailyBasics || { on: false, items: [] };
    var list = db.items || [];
    var addIn = h("input", { type: "text", id: "st-db-add", placeholder: "Add an item", "aria-label": "New daily basic" });
    function add() {
      var v = addIn.value.trim();
      if (!v) { addIn.focus(); return; }
      state.refocus = "st-db-add";
      S.change(function (d) { basicsOf(d).items.push({ id: S.uid("db"), name: v }); });
    }
    addIn.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); add(); } });
    var on = h("input", {
      type: "checkbox", checked: !!db.on,
      onchange: function (e) { var v = e.target.checked; S.change(function (d) { basicsOf(d).on = v; }); }
    });

    var sec = data.settings.freestyleTimerSec || 210;
    var mins = h("input", { type: "number", min: "0", max: "60", value: Math.floor(sec / 60), "aria-label": "Minutes" });
    var secs = h("input", { type: "number", min: "0", max: "59", value: sec % 60, "aria-label": "Seconds" });
    var saved = h("p", { class: "st-saved", role: "status" });
    function saveTimer() {
      var t = Math.max(10, Math.round((num(mins.value) || 0) * 60 + (num(secs.value) || 0)));
      S.quiet(function (d) { d.settings.freestyleTimerSec = t; });
      saved.textContent = "Saved: " + ui.mmss(t) + ".";
    }
    mins.addEventListener("change", saveTimer);
    secs.addEventListener("change", saveTimer);

    return [
      ui.section("Daily basics", { hint: "A small row of quick ticks on Today, like a morning stretch. They don't count toward your week." },
        h("div", { class: "card st-narrow" },
          h("label", { class: "inline-check" }, on, "Show daily basics on Today"),
          list.length
            ? h("div", { class: "rows st-gap" }, list.map(function (it, i) {
              return h("div", { class: "row" },
                ui.input(it.name, function (v) {
                  v = v.trim();
                  if (!v) return;
                  S.quiet(function (d) { var x = find(basicsOf(d).items, it.id); if (x) x.name = v; });
                  ui.toast("Saved.");
                }, { class: "st-grow", "aria-label": "Name of " + it.name }),
                h("div", { class: "row-actions" },
                  ui.orderButtons(i, list.length, function (delta) { S.change(function (d) { ui.move(basicsOf(d).items, i, delta); }); }, it.name),
                  h("button", {
                    type: "button", class: "x-btn", title: "Remove", "aria-label": "Remove " + it.name,
                    onclick: function () { S.change(function (d) { var b = basicsOf(d); b.items = b.items.filter(function (x) { return x.id !== it.id; }); }); }
                  }, "×")));
            }))
            : h("p", { class: "muted small st-gap" }, "No items yet. Add one below."),
          h("div", { class: "st-add" }, addIn, h("button", { type: "button", class: "btn small", onclick: add }, "Add")))),
      ui.section("Freestyle timer", { hint: "How long the timer on freestyle blocks runs. One song is about 3½ minutes." },
        h("div", { class: "card st-narrow" },
          h("div", { class: "st-time" }, mins, h("span", null, "min"), secs, h("span", null, "sec")),
          saved))
    ];
  }

  // ============ about me ============

  function aboutPart(data) {
    var saved = h("p", { class: "st-saved", role: "status" });
    var ta = h("textarea", {
      rows: "11", "aria-label": "About me",
      placeholder: "A few sentences about you as a dancer: how long you've danced, your styles, what you're good at, what keeps coming up in feedback."
    });
    ta.value = data.settings.aboutMe || "";
    ta.addEventListener("change", function () {
      var v = ta.value.trim();
      S.quiet(function (d) { d.settings.aboutMe = v; });
      saved.textContent = "Saved.";
    });
    return ui.section("About me", { hint: "Used in the review prompt, so the AI knows who it's coaching. It saves when you click away." },
      h("div", { class: "st-narrow" }, ta, saved));
  }

  // ============ review ============

  function reviewPart(data) {
    var weeks = h("input", { type: "number", min: "1", max: "52", value: data.settings.reviewIntervalWeeks || 10, "aria-label": "Weeks between reviews" });
    var weeksSaved = h("p", { class: "st-saved", role: "status" });
    weeks.addEventListener("change", function () {
      var n = posInt(weeks.value);
      if (!n) { weeks.value = data.settings.reviewIntervalWeeks || 10; return; }
      S.quiet(function (d) { d.settings.reviewIntervalWeeks = n; });
      weeksSaved.textContent = "Saved.";
    });

    var ta = h("textarea", { class: "st-prompt", rows: "22", spellcheck: "false", "aria-label": "Review prompt template" });
    ta.value = data.settings.reviewPrompt || "";
    var status = h("p", { class: "st-saved", role: "status" });
    function check(saved) {
      var missing = PLACEHOLDERS.filter(function (p) { return ta.value.indexOf("{" + p.key + "}") < 0; })
        .map(function (p) { return "{" + p.key + "}"; });
      status.textContent = (saved ? "Saved. " : "") +
        (missing.length ? "Not in your template, so left out of the prompt: " + missing.join(", ") + "." : "");
    }
    ta.addEventListener("change", function () {
      var v = ta.value;
      S.quiet(function (d) { d.settings.reviewPrompt = v; });
      check(true);
    });
    check(false);

    var original = Pocket.reviewLogic && Pocket.reviewLogic.DEFAULT_PROMPT;
    var resetBtn = original ? h("button", {
      type: "button", class: "btn small", onclick: function () {
        ui.confirm("Put the original template back?", "Your changes to the prompt template will be replaced.", "Put it back", function () {
          S.change(function (d) { d.settings.reviewPrompt = original; });
          ui.toast("The original template is back.");
        });
      }
    }, "Reset to the original template") : null;

    return [
      ui.section("Review reminder", { hint: "The Focus tab shows a small “time for a review” note this long after your last review." },
        h("div", { class: "card st-narrow" },
          h("label", { class: "inline-field st-weeks" }, "After", weeks, "weeks"),
          weeksSaved)),
      ui.section("Review prompt", {
        hint: "The message Pocket builds for you to paste into your own AI chat. Words in {curly braces} are filled in for you. It saves when you click away.",
        right: resetBtn
      },
        ta, status,
        h("div", { class: "st-placeholders" },
          h("p", { class: "st-ph-head" }, "What each one is filled with"),
          PLACEHOLDERS.map(function (p) { return [h("code", null, "{" + p.key + "}"), h("span", null, p.text)]; })))
    ];
  }

  // ============ backup ============

  function restoreFlow() {
    ui.pickFile(".json,application/json", function (text) {
      var parsed;
      try { parsed = S.parseBackup(text); } catch (e) {
        ui.dialog("That file can't be restored", h("p", null, e.message), [{ label: "OK" }]);
        return;
      }
      var sm = parsed.summary, c = sm.counts;
      var made = sm.exportedAt ? new Date(sm.exportedAt) : null;
      var madeText = made && !isNaN(made) ? made.toLocaleString(undefined, { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "on an unknown date";
      var lines = [
        plural(c.seasons, "season"), plural(c.routines, "routine"), plural(c.exercises, "exercise"),
        plural(c.curricula, "curriculum", "curricula"), plural(c.freestyleCards, "freestyle card"), plural(c.choreos, "choreo"),
        plural(c.focuses, "focus", "focuses"), plural(c.reviews, "review"), plural(c.inbox, "inbox item")
      ];
      ui.dialog("Restore this backup?", h("div", null,
        h("p", null, "Made " + madeText + "."),
        h("p", null, sm.daysLogged
          ? plural(sm.daysLogged, "day") + " of training, from " + D.short(sm.firstDay) + " to " + D.short(sm.lastDay) + "."
          : "No training days in it yet."),
        h("p", { class: "muted small" }, lines.join(" · ")),
        h("p", { class: "note-box" }, "This replaces everything in Pocket on this browser. If you might want what's here now, download a backup of it first.")
      ), [
        { label: "Cancel" },
        { label: "Download what's here first", onclick: function () { downloadBackup(); return false; } },
        {
          label: "Replace everything", primary: true, onclick: function () {
            S.restore(parsed.data);
            ui.toast("Backup restored.");
          }
        }
      ]);
    });
  }

  function resetFlow() {
    var pw = h("input", { type: "password", autocomplete: "current-password" });
    var msg = msgEl();
    var busy = false;
    var canUnlock = !!(Pocket.LOCKED_STARTER && Pocket.lock && Pocket.lock.available());
    ui.dialog("Reset to starter content?", h("div", null,
      h("p", null, "This replaces everything in Pocket on this browser with the content it started with. Your ticks, notes, edits and reviews all go."),
      h("p", null, "Download a backup first if there's anything you might want back. ",
        h("button", { type: "button", class: "text-btn", onclick: downloadBackup }, "Download backup")),
      ui.field("Password", pw, "The one you typed to open Pocket the first time."),
      msg
    ), [
      { label: "Cancel" },
      {
        label: "Reset everything", danger: true, onclick: function () {
          if (busy) return false;
          if (!canUnlock) { msg.textContent = "This browser can't unlock the starter content. Try Chrome."; return false; }
          if (!pw.value) { msg.textContent = "Type the password first."; pw.focus(); return false; }
          busy = true;
          msg.textContent = "Checking…";
          Pocket.lock.open(pw.value, Pocket.LOCKED_STARTER).then(function (content) {
            busy = false;
            if (!content) { msg.textContent = "That's not the password."; pw.select(); return; }
            ui.closeDialog();
            S.reset(content);
            ui.toast("Pocket is back to its starter content.");
          }, function () {
            busy = false;
            msg.textContent = "Something went wrong. Try again.";
          });
          return false;
        }
      }
    ]);
  }

  function persistLine() {
    var el = h("p", { class: "muted small" }, "Checking whether this browser will keep Pocket's data…");
    var unknown = "This browser doesn't say whether it will keep Pocket's data, so regular backups matter.";
    var st = globalThis.navigator && navigator.storage;
    if (!st || !st.persisted) { el.textContent = unknown; return el; }
    st.persisted().then(function (p) {
      el.textContent = p
        ? "This browser has agreed to keep Pocket's data, even when space runs low."
        : "This browser hasn't promised to keep Pocket's data, so regular backups matter.";
    }, function () { el.textContent = unknown; });
    return el;
  }

  function backupPart(data) {
    var last = data.settings.lastBackupAt;
    return [
      ui.section("Backup", { hint: "A backup is one file with everything in Pocket. Keep it somewhere safe, like a cloud drive." },
        h("div", { class: "card st-narrow" },
          h("p", null, last ? "Last backup: " + D.short(last) + " (" + daysAgo(last) + ")." : "No backup downloaded yet."),
          h("div", { class: "st-actions" },
            h("button", { type: "button", class: "btn primary", onclick: downloadBackup }, "Download backup"),
            h("button", { type: "button", class: "btn", onclick: restoreFlow }, "Restore from a backup…")))),
      ui.section("Where your data lives", null,
        h("div", { class: "card soft st-narrow st-prose" },
          h("p", null, "Pocket keeps everything in this browser on this computer. Nothing is sent anywhere and nothing syncs, so a phone and a laptop each have their own Pocket."),
          h("p", null, "Use Chrome. Safari can clear a site's data if you haven't opened it for a while."),
          h("p", null, "Moving to a new laptop: download a backup here, open Pocket on the new one, then restore the backup there."),
          persistLine())),
      ui.section("Start over", null,
        h("div", { class: "card soft st-narrow" },
          h("p", null, "Put everything back the way Pocket started. You'll need the password."),
          h("div", { class: "st-actions" },
            h("button", { type: "button", class: "btn", onclick: resetFlow }, "Reset to starter content…"))))
    ];
  }

  // ============ the screen ============

  function render(root, arg) {
    var data = S.get();
    var bits = String(arg || "").split("/");
    var part = PARTS.some(function (p) { return p.id === bits[0]; }) ? bits[0] : "seasons";
    var body;
    if (part === "seasons") body = seasonsPart(data, arg);
    else if (part === "blocks") body = blocksPart(data);
    else if (part === "daily") body = dailyPart(data);
    else if (part === "about") body = aboutPart(data);
    else if (part === "review") body = reviewPart(data);
    else body = backupPart(data);
    if (part !== "seasons") state.linkPending = false;

    root.appendChild(h("div", { class: "st" },
      ui.screenHead("Settings", "Everything in Pocket can be changed here."),
      ui.subtabs(PARTS, part, "settings"),
      body));

    // After drawing: scroll to a season someone linked to (or just made), or
    // put the cursor back where it was.
    var flash = state.flashId, refocus = state.refocus;
    state.flashId = null;
    state.refocus = null;
    if (flash || refocus) {
      setTimeout(function () {
        if (refocus) { var f = document.getElementById(refocus); if (f) f.focus(); }
        if (flash) {
          var el = document.getElementById("st-season-" + flash);
          if (!el) return;
          el.scrollIntoView({ block: "start", behavior: ui.reducedMotion() ? "auto" : "smooth" });
          el.classList.add("st-flash");
          setTimeout(function () { el.classList.remove("st-flash"); }, 1900);
        }
      }, 30);
    }
  }

  return {
    render: render,
    // Plain helpers, exported for the tests.
    _pure: { slotText: slotText, cleanSpec: cleanSpec, ruleText: ruleText, findOverlaps: findOverlaps, keepIds: keepIds, slotsUsing: slotsUsing }
  };
})();
