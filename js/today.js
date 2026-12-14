/* Today: the home screen. Whatever you planned for today, your top 3 focus
 * titles, and one line about the week. Nothing else.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.today = (function () {
  var ui = Pocket.ui, h = ui.h;
  var P = Pocket.planner, S = Pocket.store, D = Pocket.dates;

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

  // "3 of 5 sessions done this week", for the week of `date`.
  function weekLine(data, date) {
    var wk = P.weekSummary(data, date);
    if (!wk.planned) return "No sessions planned this week.";
    return [h("b", null, wk.done + " of " + wk.planned), wk.planned === 1 ? " session done this week" : " sessions done this week"];
  }

  function side(data, date) {
    var top = P.focusList(data).slice(0, 3);
    return h("aside", { class: "side" },
      h("h2", null, "My focuses"),
      top.length
        ? top.map(function (f) { return h("a", { class: "focus-chip", href: "#focus" }, h("b", null, f.title)); })
        : h("p", { class: "muted" }, "No focuses yet. Add some in the Focus tab."),
      h("p", { class: "week-line" }, weekLine(data, date)));
  }

  function render(root) {
    var data = S.get();
    var date = D.today();
    root.appendChild(h("div", { class: "today" },
      h("header", { class: "today-head" }, h("h1", { class: "date" }, D.pretty(date))),
      S.backupDue() ? backupBanner() : null,
      h("div", { class: "today-grid" },
        Pocket.day.render(date),
        side(data, date))));
  }

  return { render: render, weekLine: weekLine };
})();
