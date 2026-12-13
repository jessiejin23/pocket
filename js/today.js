/* Today: the home screen. Only today — the checklist, your focuses, and one
 * small line about the week. Everything else lives in the other tabs.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.today = (function () {
  var ui = Pocket.ui, h = ui.h;
  var P = Pocket.planner, S = Pocket.store, D = Pocket.dates;

  function seasonLine(plan) {
    var name = plan.season ? plan.season.name : "No season";
    if (plan.override && plan.override.until) return name + " · until " + D.pretty(plan.override.until, { month: "short", day: "numeric" });
    return name;
  }

  function energyToggle(date, energy) {
    return h("div", { class: "energy", role: "group", "aria-label": "Energy today" },
      ["low", "normal", "high"].map(function (e) {
        return h("button", {
          type: "button", class: e === energy ? "on" : "", "aria-pressed": e === energy ? "true" : "false",
          onclick: function () { if (e !== energy) S.change(function (data) { P.setEnergy(data, date, e); }); }
        }, e);
      }));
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

  function side(data, date) {
    var focuses = P.activeFocuses(data);
    var wk = P.weekSummary(data, date);
    var weekText = wk.planned
      ? ["This week: ", h("b", null, wk.done + " of " + wk.planned), " training days done"]
      : (wk.done ? ["This week: ", h("b", null, String(wk.done)), wk.done === 1 ? " training day done" : " training days done"] : ["No training planned this week."]);
    return h("aside", { class: "side" },
      h("h2", null, "My focuses"),
      focuses.length
        ? focuses.map(function (f) {
          return h("a", { class: "focus-chip", href: "#focus" },
            h("b", null, f.title), f.cue ? h("span", null, f.cue) : null);
        })
        : h("p", { class: "muted" }, "No active focuses yet. Pick some in the Focus tab."),
      h("p", { class: "week-line" }, weekText));
  }

  function render(root) {
    var data = S.get();
    var date = D.today();
    var plan = P.planDay(data, date);
    root.appendChild(h("div", { class: "today" },
      h("header", { class: "today-head" },
        h("div", null,
          h("h1", { class: "date" }, D.pretty(date)),
          h("p", { class: "season" }, seasonLine(plan))),
        energyToggle(date, plan.energy)),
      S.backupDue() ? backupBanner() : null,
      h("div", { class: "today-grid" },
        Pocket.day.render(date, plan),
        side(data, date))));
  }

  return { render: render, energyToggle: energyToggle };
})();
