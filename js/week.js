/* Week: the seven days of a week side by side, with a small mark on past
 * days, and one day opened below with the same powers as Today (tick, skip,
 * move, add, energy). Also where you switch a season on by hand.
 * Address: #week (this week, today open) or #week/YYYY-MM-DD (that day open).
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.week = (function () {
  var ui = Pocket.ui, h = ui.h;
  var P = Pocket.planner, S = Pocket.store, D = Pocket.dates;

  var SHORT = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

  function md(date) { return D.pretty(date, { month: "short", day: "numeric" }); }
  function go(date) { location.hash = date === D.today() ? "#week" : "#week/" + date; }

  // ---------- the seven days ----------

  // Past days get a small mark: done, or a plain empty circle. No red, no counting.
  function mark(date, plan, since) {
    if (date >= D.today() || date < since) return null;
    var st = P.dayStatus(plan);
    if (!st.counts) return null;
    return st.done
      ? h("span", { class: "wk-mark done", title: "Done" }, "✓")
      : h("span", { class: "wk-mark", title: "Not done" });
  }

  function dayCard(date, plan, selected, showSeason, since) {
    var today = D.today();
    var lines = plan.blocks.map(function (b) {
      return h("li", { class: "wk-block" + (b.done ? " done" : "") + (b.optional && !b.done ? " optional" : "") },
        b.done ? h("span", { class: "wk-tick", "aria-hidden": "true" }, "✓ ") : null,
        b.name + (b.minutes ? " " + b.minutes : ""),
        b.movedFrom ? h("span", { class: "wk-moved" }, " · from " + SHORT[D.weekday(b.movedFrom)]) : null);
    });
    if (!lines.length) lines.push(h("li", { class: "wk-block optional" }, plan.basics ? "Daily basics" : "Nothing planned"));
    var st = P.dayStatus(plan);
    var label = D.pretty(date) + (date === today ? ", today" : "") + (date < today && date >= since && st.counts ? (st.done ? ", done" : ", not done") : "");
    var cls = "wk-day" + (date === selected ? " sel" : "") + (date === today ? " today" : "") + (date < today ? " past" : "");
    return h("button", {
      type: "button", class: cls, "aria-pressed": date === selected ? "true" : "false", "aria-label": label,
      onclick: function () { go(date); }
    },
      h("span", { class: "wk-top" },
        h("span", { class: "wk-when" }, h("span", { class: "wk-name" }, SHORT[D.weekday(date)]), " ", h("span", { class: "wk-date" }, String(D.parse(date).getDate()))),
        mark(date, plan, since)),
      showSeason && plan.season ? h("span", { class: "wk-season" }, plan.season.name) : null,
      plan.energy !== "normal" ? h("span", { class: "tag energy-" + plan.energy }, plan.energy + " energy") : null,
      h("ul", { class: "wk-blocks" }, lines));
  }

  // ---------- seasons ----------

  function switchSeasonDialog(fromDate) {
    var data = S.get();
    var seasons = data.seasons.slice().sort(function (a, b) { return (a.mode === "manual" ? 0 : 1) - (b.mode === "manual" ? 0 : 1); });
    if (!seasons.length) return;
    var f = {
      season: ui.select(seasons.map(function (s) { return { value: s.id, label: s.name + (s.mode === "manual" ? "" : " (normally by date)") }; }), seasons[0].id),
      from: h("input", { type: "date", value: fromDate }),
      until: h("input", { type: "date", value: D.addDays(fromDate, 13) })
    };
    var msg = h("p", { class: "muted small", role: "status" });
    ui.dialog("Switch a season on", h("div", null,
      h("p", { class: "muted" }, "For a trip or an intensive. Your usual seasons come back on their own afterwards."),
      ui.field("Season", f.season),
      h("div", { class: "form-grid" },
        ui.field("From", f.from),
        ui.field("Until", f.until, "Leave empty to keep it on until you switch it off.")),
      msg
    ), [
      { label: "Cancel" },
      {
        label: "Switch on", primary: true, onclick: function () {
          var from = f.from.value, until = f.until.value;
          if (!D.isYmd(from)) { msg.textContent = "Pick a start date."; return false; }
          if (until && until < from) { msg.textContent = "The end date is before the start date."; return false; }
          var id = f.season.value;
          S.change(function (d) { P.startOverride(d, id, from, until); });
          var s = S.get().seasons.filter(function (x) { return x.id === id; })[0];
          ui.toast((s ? s.name : "Season") + " is on" + (until ? " until " + md(until) : "") + ".");
        }
      }
    ]);
  }

  function seasonPanel(data, date) {
    var today = D.today();
    var s = P.seasonFor(data, date);
    var kids = [];
    kids.push(h("p", null, h("b", null, s.season ? s.season.name : "No season"),
      s.override ? h("span", { class: "muted" }, " (switched on)") : (s.fallback ? h("span", { class: "muted" }, " (when no dates match)") : null)));
    if (s.season && s.season.note) kids.push(h("p", { class: "muted small" }, s.season.note));

    P.overridesFrom(data, today).forEach(function (o) {
      var season = data.seasons.filter(function (x) { return x.id === o.seasonId; })[0];
      if (!season) return;
      var started = o.from <= today;
      kids.push(h("p", { class: "small wk-ov" },
        season.name + (started ? " is on" : " from " + md(o.from)) +
          (o.until ? " until " + md(o.until) : (started ? " until you switch it off" : "")) + " · ",
        h("button", {
          type: "button", class: "text-btn", onclick: function () {
            S.change(function (d) { if (started) P.endOverride(d, o.id, today); else P.removeOverride(d, o.id); });
            ui.toast(started ? season.name + " is off." : "Cancelled.");
          }
        }, started ? "switch it off" : "cancel")));
    });

    var next = P.nextSeasonChange(data, date, 120);
    if (next && next.season) kids.push(h("p", { class: "muted small" }, next.season.name + " from " + md(next.date) + "."));

    kids.push(h("div", { class: "wk-side-tools" },
      h("button", { type: "button", class: "btn small", onclick: function () { switchSeasonDialog(date < today ? today : date); } }, "Switch a season on…"),
      s.season ? h("a", { class: "text-btn small", href: "#settings/seasons/" + s.season.id }, "Edit this season's weekly template") : null));
    return kids;
  }

  function weekLine(data, date) {
    var wk = P.weekSummary(data, date);
    if (D.weekStart(date) > D.weekStart(D.today())) {
      return wk.planned ? [h("b", null, String(wk.planned)), wk.planned === 1 ? " training day planned" : " training days planned"] : ["No training planned."];
    }
    if (!wk.planned && !wk.done) return ["No training planned."];
    return [h("b", null, wk.done + " of " + wk.planned), " training days done"];
  }

  // ---------- the screen ----------

  function render(root, arg) {
    var data = S.get();
    var today = D.today();
    var selected = D.isYmd(arg) ? arg : today;
    var days = D.weekDays(selected);
    var since = (data.meta && data.meta.createdAt) || "";
    var plans = days.map(function (d) { return P.planDay(data, d); });
    var selPlan = plans[days.indexOf(selected)];
    var thisWeek = D.weekStart(today), shown = D.weekStart(selected);

    var nav = h("div", { class: "wk-nav" },
      shown === thisWeek ? null : h("button", { type: "button", class: "btn small ghost", onclick: function () { go(today); } }, "Back to this week"),
      h("button", { type: "button", class: "btn small", "aria-label": "Previous week", title: "Previous week", onclick: function () { go(D.addDays(selected, -7)); } }, "‹"),
      h("span", { class: "wk-range" }, md(days[0]) + " – " + md(days[6])),
      h("button", { type: "button", class: "btn small", "aria-label": "Next week", title: "Next week", onclick: function () { go(D.addDays(selected, 7)); } }, "›"));

    var strip = h("div", { class: "week-strip" }, days.map(function (d, i) {
      var showSeason = i === 0 ? plans.some(function (p) { return p.season !== plans[0].season; }) : plans[i].season !== plans[i - 1].season;
      return dayCard(d, plans[i], selected, showSeason, since);
    }));

    var head = h("header", { class: "wk-panel-head" },
      h("div", null,
        h("h2", null, D.pretty(selected)),
        h("p", { class: "muted small" }, selected === today ? "Today" : (selected < today ? "Changes here only touch this day." : "Plan ahead: changes here only touch this day."))),
      Pocket.screens.today.energyToggle(selected, selPlan.energy));

    root.appendChild(h("div", { class: "week" },
      ui.screenHead("Week", (shown === thisWeek ? "This week" : (shown < thisWeek ? "An earlier week" : "A week ahead")) + ". Click a day to open it.", nav),
      strip,
      h("div", { class: "today-grid" },
        h("div", { class: "wk-panel" }, head, Pocket.day.render(selected, selPlan)),
        h("aside", { class: "side" },
          h("h2", null, shown === thisWeek ? "This week" : "That week"),
          h("p", { class: "week-line wk-line" }, weekLine(data, selected)),
          h("h2", { class: "wk-side-h" }, "Season"),
          seasonPanel(data, selected)))));
  }

  return { render: render };
})();
