/* Week: the home screen, and where you plan. The seven days side by side,
 * each with its sessions and "+ Add session"; below, the day you opened
 * (today, unless you pick another) to tick, move and remove sessions, and
 * beside it the week's progress, "Copy last week" and your top 3 focuses.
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

  // Past days with training get a small mark: done, or a plain empty circle. No red, no counting.
  function mark(date, plan) {
    if (date >= D.today()) return null;
    var training = plan.blocks.filter(function (b) { return b.session; });
    if (!training.length) return null;
    return training.some(function (b) { return b.done; })
      ? h("span", { class: "wk-mark done", title: "Done" }, "✓")
      : h("span", { class: "wk-mark", title: "Not done" });
  }

  function dayCard(date, plan, selected) {
    var today = D.today();
    var lines = plan.blocks.map(function (b) {
      return h("li", { class: "wk-block" + (b.done ? " done" : "") },
        h("span", { class: "wk-what" },
          b.done ? h("span", { class: "wk-tick", "aria-hidden": "true" }, "✓ ") : null,
          P.typeOf(b.type).named && b.detail ? b.name + ": " + b.detail : b.name),
        b.minutes ? h("span", { class: "wk-time" }, ui.duration(b.minutes)) : null);
    });
    if (!lines.length) lines.push(h("li", { class: "wk-block none" }, "Nothing planned"));
    var cls = "wk-day" + (date === selected ? " sel" : "") + (date === today ? " today" : "") + (date < today ? " past" : "");
    return h("div", { class: cls },
      h("button", {
        type: "button", class: "wk-pick", "aria-pressed": date === selected ? "true" : "false",
        "aria-label": D.pretty(date) + (date === today ? ", today" : ""),
        onclick: function () { go(date); }
      },
        h("span", { class: "wk-top" },
          h("span", { class: "wk-when" }, h("span", { class: "wk-name" }, SHORT[D.weekday(date)]), " ", h("span", { class: "wk-date" }, String(D.parse(date).getDate()))),
          mark(date, plan)),
        h("ul", { class: "wk-blocks" }, lines)),
      Pocket.day.addButton(date, "+ Add session", function () { go(date); }));
  }

  // ---------- copy last week ----------

  function copyLastWeek(selected) {
    var data = S.get();
    var today = D.today();
    var days = D.weekDays(selected);
    var from = days[0] < today ? today : null;    // this week: from today on
    var targets = days.filter(function (d) { return !from || d >= from; });
    var available = targets.reduce(function (n, d) {
      var prev = data.days[D.addDays(d, -7)];
      return n + ((prev && prev.sessions) || []).length;
    }, 0);
    if (!available) { ui.toast("Last week has nothing planned" + (from ? " for the rest of the week." : ".")); return; }
    function go() {
      var n;
      S.change(function (d) { n = P.copyLastWeek(d, selected, from); });
      ui.toast("Copied " + n + (n === 1 ? " session" : " sessions") + " from last week.");
    }
    var busy = targets.some(function (d) { return ((data.days[d] || {}).sessions || []).length; });
    if (busy) ui.confirm("Copy last week as well?", "This week already has sessions planned. Last week's are added alongside them.", "Copy", go);
    else go();
  }

  function weekLine(data, date) {
    var wk = P.weekSummary(data, date);
    var thisWeek = D.weekStart(D.today()), shown = D.weekStart(date);
    if (shown === thisWeek) {
      if (!wk.planned) return "No sessions planned this week.";
      return [h("b", null, wk.done + " of " + wk.planned), wk.planned === 1 ? " session done this week" : " sessions done this week"];
    }
    if (!wk.planned) return "No sessions planned.";
    if (shown > thisWeek) return [h("b", null, String(wk.planned)), wk.planned === 1 ? " session planned" : " sessions planned"];
    return [h("b", null, wk.done + " of " + wk.planned), " sessions done"];
  }

  function backupBanner() {
    return h("div", { class: "banner" },
      h("span", null, "It's been a while since your last backup."),
      h("button", {
        type: "button", class: "btn small", onclick: function () {
          var f = S.backupFile();
          ui.download(f.filename, f.text);
          ui.toast("Backup downloaded.");
          Pocket.app.render();
        }
      }, "Download backup"));
  }

  function myFocuses(data) {
    var top = P.focusList(data).slice(0, 3);
    return [
      h("h2", { class: "side-head" }, "My focuses"),
      top.length
        ? top.map(function (f) { return h("a", { class: "focus-chip", href: "#focus" }, h("b", null, f.title)); })
        : h("p", { class: "muted" }, "No focuses yet. Add some in the Focus tab.")
    ];
  }

  // ---------- the screen ----------

  function render(root, arg) {
    var data = S.get();
    var today = D.today();
    var selected = D.isYmd(arg) ? arg : today;
    var days = D.weekDays(selected);
    var plans = days.map(function (d) { return P.planDay(data, d); });
    var selPlan = plans[days.indexOf(selected)];
    var thisWeek = D.weekStart(today), shown = D.weekStart(selected);

    var nav = h("div", { class: "wk-nav" },
      shown === thisWeek ? null : h("button", { type: "button", class: "btn small ghost", onclick: function () { go(today); } }, "Back to this week"),
      h("button", { type: "button", class: "btn small", "aria-label": "Previous week", title: "Previous week", onclick: function () { go(D.addDays(selected, -7)); } }, "‹"),
      h("span", { class: "wk-range" }, md(days[0]) + " – " + md(days[6])),
      h("button", { type: "button", class: "btn small", "aria-label": "Next week", title: "Next week", onclick: function () { go(D.addDays(selected, 7)); } }, "›"));

    root.appendChild(h("div", { class: "week" },
      ui.screenHead("Week", (shown === thisWeek ? "This week" : (shown < thisWeek ? "An earlier week" : "A week ahead")) + ". Plan it here.", nav),
      S.backupDue() ? backupBanner() : null,
      h("div", { class: "week-strip" }, days.map(function (d, i) { return dayCard(d, plans[i], selected); })),
      // A small line under the days: how the week's going, and the copy shortcut.
      h("p", { class: "wk-foot" }, weekLine(data, selected),
        shown >= thisWeek ? [h("span", { class: "wk-dot", "aria-hidden": "true" }, " · "),
          h("button", { type: "button", class: "text-btn", onclick: function () { copyLastWeek(selected); } }, "Copy last week")] : null),
      h("div", { class: "week-grid" },
        h("div", { class: "wk-panel" },
          h("header", { class: "wk-panel-head" }, h("h2", null, D.pretty(selected) + (selected === today ? ", today" : ""))),
          Pocket.day.render(selected, selPlan, { add: true })),
        h("aside", { class: "side" }, myFocuses(data)))));
  }

  return { render: render };
})();
