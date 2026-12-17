/* Perspective: how much you've danced, and what to remember. From top to
 * bottom: the big number (dance hours), this month and what's been logged in
 * Pocket, team and conditioning, "+ Log time" with its recent entries, the
 * Remember card, and how the numbers were worked out. The numbers come from
 * hours.js. Address: #perspective.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.perspective = (function () {
  var ui = Pocket.ui, h = ui.h, S = Pocket.store, D = Pocket.dates, H = Pocket.hours;

  // Screen-only state (not saved): what's open, and whether the card is being edited.
  var state = { editing: false, recentOpen: false, howOpen: false };

  function redraw() { Pocket.app.render(); }

  // "+ Log time": a date, a bucket and minutes, for anything not planned in Pocket.
  function logDialog() {
    var date = h("input", { type: "date", value: D.today() });
    var bucket = ui.select(H.BUCKETS.map(function (b) { return { value: b.id, label: b.name }; }), "dance");
    var minutes = h("input", { type: "number", min: "1", max: "1440", step: "10", inputmode: "numeric", placeholder: "e.g. 120" });
    var box = ui.dialog("Log time", h("div", null,
      ui.field("Date", date), ui.field("Bucket", bucket), ui.field("Minutes", minutes)
    ), [
      { label: "Cancel" },
      {
        label: "Log it", primary: true, onclick: function () {
          var fields = { date: date.value, bucket: bucket.value, minutes: minutes.value };
          if (!D.isYmd(fields.date)) { date.focus(); return false; }
          if (!(Number(fields.minutes) > 0)) { minutes.focus(); return false; }
          var entry;
          S.change(function (d) { entry = H.addEntry(d, fields); });
          if (entry) ui.toast(ui.duration(entry.minutes) + " of " + H.bucketName(entry.bucket).toLowerCase() + " logged.");
        }
      }
    ]);
    minutes.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); box.querySelector(".btn.primary").click(); }
    });
    minutes.focus();
  }

  // The last 10 entries logged by hand, collapsed until opened.
  function recentEl(data) {
    var list = H.recent(data, 10);
    if (!list.length) return null;
    var det = h("details", { class: "pv-recent", open: state.recentOpen },
      h("summary", null, "Recent entries"),
      h("ul", { class: "pv-entries" }, list.map(function (e) {
        var when = D.pretty(e.date, { weekday: "short", month: "short", day: "numeric" });
        return h("li", null,
          h("span", { class: "pv-when" }, when),
          h("span", null, H.bucketName(e.bucket)),
          h("span", { class: "pv-mins" }, ui.duration(e.minutes)),
          h("button", {
            type: "button", class: "x-btn", title: "Delete this entry",
            "aria-label": "Delete " + ui.duration(e.minutes) + " of " + H.bucketName(e.bucket).toLowerCase() + " on " + when,
            onclick: function () { S.change(function (d) { H.removeEntry(d, e.id); }); ui.toast("Entry deleted."); }
          }, "×"));
      })));
    det.addEventListener("toggle", function () { state.recentOpen = det.open; });
    return det;
  }

  // The Remember card: your words, line breaks and all. Edit, then Save.
  function rememberEl(data) {
    var text = (data.perspective || {}).remember || "";
    var head = h("div", { class: "pv-card-head" }, h("h2", null, "Remember"),
      state.editing ? null : h("button", { type: "button", class: "text-btn", onclick: function () { state.editing = true; redraw(); } }, "Edit"));
    if (!state.editing) {
      return h("section", { class: "card pv-card" }, head,
        text ? h("p", { class: "pv-text" }, text) : h("p", { class: "muted" }, "Nothing here yet. Edit to write what you want to remember."));
    }
    var ta = h("textarea", { class: "pv-edit", rows: "12", "aria-label": "Remember" });
    ta.value = text;
    setTimeout(function () { ta.focus(); }, 0);
    return h("section", { class: "card pv-card" }, head, ta,
      h("div", { class: "pv-actions" },
        h("button", { type: "button", class: "btn", onclick: function () { state.editing = false; redraw(); } }, "Cancel"),
        h("button", {
          type: "button", class: "btn primary",
          onclick: function () { state.editing = false; S.change(function (d) { H.setRemember(d, ta.value); }); }
        }, "Save")));
  }

  function baselinesDialog() {
    var p = S.get().perspective || {};
    var dance = h("input", { type: "number", min: "0", step: "1", inputmode: "decimal" });
    var team = h("input", { type: "number", min: "0", step: "1", inputmode: "decimal" });
    dance.value = String(p.danceBaseline || 0);
    team.value = String(p.teamBaseline || 0);
    ui.dialog("Edit baselines", h("div", null,
      h("p", { class: "muted small pv-hint" }, "Hours before Pocket. Time logged in Pocket is added on top."),
      ui.field("Dance baseline (hours)", dance),
      ui.field("Team baseline (hours)", team)
    ), [
      { label: "Cancel" },
      { label: "Save", primary: true, onclick: function () { S.change(function (d) { H.setBaselines(d, { dance: dance.value, team: team.value }); }); } }
    ]);
  }

  // How the baselines were worked out: read-only, with "Edit baselines" inside.
  function howEl(data) {
    var p = data.perspective || {};
    var det = h("details", { class: "pv-how", open: state.howOpen },
      h("summary", null, "How I got these numbers"),
      p.breakdown ? h("p", { class: "pv-text" }, p.breakdown)
        : h("p", { class: "muted" }, "Dance before Pocket: " + H.fmt(p.danceBaseline) + " h. Team: " + H.fmt(p.teamBaseline) + " h."),
      h("button", { type: "button", class: "text-btn pv-edit-base", onclick: baselinesDialog }, "Edit baselines"));
    det.addEventListener("toggle", function () { state.howOpen = det.open; });
    return det;
  }

  function render(root) {
    var data = S.get();
    var t = H.totals(data, D.today());
    var big = Math.round(t.dance);
    root.appendChild(h("div", { class: "pv" },
      h("h1", { class: "sr-only" }, "Perspective"),
      h("section", { class: "pv-hero" },
        Pocket.mascot.el("dance", "pv-mascot"),
        h("div", null,
          h("p", { class: "pv-big" }, h("span", { class: "pv-num" }, big.toLocaleString("en-US")), big === 1 ? " hour" : " hours"),
          h("p", { class: "pv-label" }, "classes + practice"))),
      h("div", { class: "pv-lines" },
        h("p", null, "This month: ", h("b", null, H.fmt(t.danceMonth) + " h")),
        h("p", null, "Logged in Pocket since " + D.pretty(t.since, { month: "short", year: "numeric" }) + ": ", h("b", null, H.fmt(t.danceLogged) + " h"))),
      h("p", { class: "pv-quiet" }, "Team: " + H.fmt(t.team) + " h · Conditioning: " + H.fmt(t.conditioning) + " h"),
      h("div", { class: "pv-log" },
        h("button", { type: "button", class: "btn small", onclick: logDialog }, "+ Log time"),
        recentEl(data)),
      rememberEl(data),
      howEl(data)));
  }

  return { render: render };
})();
