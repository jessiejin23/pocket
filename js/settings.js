/* Settings: one screen, two sections.
 *   Review   the About me text, how often the review reminder comes up, and
 *            the review prompt template (folded away under "Edit review prompt")
 *   Backup   download a backup, restore one, reset to starter content
 * Any #settings/... address opens this screen; older addresses like
 * #settings/seasons/<id> or #settings/daily just land here.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.screens.settings = (function () {
  var ui = Pocket.ui || {}, h = ui.h;
  var S = Pocket.store, D = Pocket.dates;

  // Screen-only state (not saved): whether "Edit review prompt" is open, so a redraw keeps it.
  var state = { promptOpen: false };

  // ---------- small helpers (no screen needed; the tests use these) ----------

  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function posInt(v) { var n = Number(v); return v !== "" && isFinite(n) && n >= 1 ? Math.round(n) : null; }
  function daysAgo(d) {
    var n = D.diffDays(d, D.today());
    return n <= 0 ? "today" : n === 1 ? "yesterday" : n + " days ago";
  }

  // The placeholders the review fills in: [{ key, label }] (review-logic.js keeps the list).
  function placeholders() {
    return (Pocket.reviewLogic && Pocket.reviewLogic.PLACEHOLDERS) || [];
  }

  // The placeholders a template leaves out, as "{key}" strings.
  function missingPlaceholders(template, list) {
    return (list || placeholders()).filter(function (p) { return String(template || "").indexOf("{" + p.key + "}") < 0; })
      .map(function (p) { return "{" + p.key + "}"; });
  }

  // What a backup holds, in words, for the restore preview. sm: S.parseBackup(...).summary
  function backupSummary(sm) {
    var c = sm.counts || {};
    return {
      days: sm.daysLogged
        ? plural(sm.daysLogged, "day") + " of training, from " + D.short(sm.firstDay) + " to " + D.short(sm.lastDay) + "."
        : "No training days in it yet.",
      counts: [
        plural(c.routines || 0, "routine"), plural(c.exercises || 0, "exercise"),
        plural(c.curricula || 0, "curriculum", "curricula"), plural(c.freestyleCards || 0, "freestyle card"),
        plural(c.choreos || 0, "choreo"), plural(c.focuses || 0, "focus", "focuses"), plural(c.reviews || 0, "review"),
        plural(c.timeEntries || 0, "time entry", "time entries")
      ].join(" · ")
    };
  }

  function savedNote() { return h("p", { class: "st-saved", role: "status" }); }

  function downloadBackup() {
    var f = S.backupFile();
    ui.download(f.filename, f.text);
    ui.toast("Backup downloaded.");
    S.notify();
  }

  // ---------- review ----------

  function promptEditor(data) {
    var ta = h("textarea", { class: "st-prompt", rows: "22", spellcheck: "false", "aria-label": "Review prompt template" });
    ta.value = data.settings.reviewPrompt || "";
    var status = savedNote();
    function check(saved) {
      var missing = missingPlaceholders(ta.value);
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

    var details = h("details", { class: "st-prompt-box", open: state.promptOpen },
      h("summary", null, "Edit review prompt"),
      h("p", { class: "muted small st-gap" }, "The message Pocket builds for you to paste into your own AI chat. Words in {curly braces} are filled in for you. It saves when you click away."),
      ta, status,
      resetBtn ? h("div", { class: "st-actions" }, resetBtn) : null,
      h("div", { class: "st-placeholders" },
        h("p", { class: "st-ph-head" }, "What each one is filled with"),
        placeholders().map(function (p) { return [h("code", null, "{" + p.key + "}"), h("span", null, p.label || p.text || "")]; })));
    details.addEventListener("toggle", function () { state.promptOpen = details.open; });
    return details;
  }

  function reviewSection(data) {
    var about = h("textarea", {
      rows: "8",
      placeholder: "A few sentences about you as a dancer: how long you've danced, your styles, what you're good at, what keeps coming up in feedback."
    });
    about.value = data.settings.aboutMe || "";
    var aboutSaved = savedNote();
    about.addEventListener("change", function () {
      var v = about.value.trim();
      S.quiet(function (d) { d.settings.aboutMe = v; });
      aboutSaved.textContent = "Saved.";
    });

    var weeks = h("input", { type: "number", min: "1", max: "52", value: data.settings.reviewIntervalWeeks || 10, "aria-label": "Weeks between reviews" });
    var weeksSaved = savedNote();
    weeks.addEventListener("change", function () {
      var n = posInt(weeks.value);
      if (!n) { weeks.value = data.settings.reviewIntervalWeeks || 10; return; }
      S.quiet(function (d) { d.settings.reviewIntervalWeeks = n; });
      weeksSaved.textContent = "Saved.";
    });

    return ui.section("Review", null,
      h("div", { class: "card st-narrow" },
        ui.field("About me", about, "Used in the review prompt, so the AI knows who it's coaching. It saves when you click away."),
        aboutSaved,
        h("div", { class: "field" },
          h("span", null, "Review reminder"),
          h("label", { class: "inline-field st-weeks" }, "After", weeks, "weeks"),
          h("small", null, "The Focus tab shows a small “time for a review” note this long after your last review.")),
        weeksSaved,
        promptEditor(data)));
  }

  // ---------- backup ----------

  function restoreFlow() {
    ui.pickFile(".json,application/json", function (text) {
      var parsed;
      try { parsed = S.parseBackup(text); } catch (e) {
        ui.dialog("That file can't be restored", h("p", null, e.message), [{ label: "OK" }]);
        return;
      }
      var sm = parsed.summary, words = backupSummary(sm);
      var made = sm.exportedAt ? new Date(sm.exportedAt) : null;
      var madeText = made && !isNaN(made) ? made.toLocaleString(undefined, { month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "on an unknown date";
      ui.dialog("Restore this backup?", h("div", null,
        h("p", null, "Made " + madeText + "."),
        h("p", null, words.days),
        h("p", { class: "muted small" }, words.counts),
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
    var msg = h("p", { class: "st-msg", role: "status" });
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

  function backupSection(data) {
    var last = data.settings.lastBackupAt;
    return ui.section("Backup", { hint: "A backup is one file with everything in Pocket. Keep it somewhere safe, like a cloud drive." },
      h("div", { class: "card st-narrow" },
        h("p", null, last ? "Last backup: " + D.short(last) + " (" + daysAgo(last) + ")." : "No backup downloaded yet."),
        h("div", { class: "st-actions" },
          h("button", { type: "button", class: "btn primary", onclick: downloadBackup }, "Download backup"),
          h("button", { type: "button", class: "btn", onclick: restoreFlow }, "Restore from a backup…")),
        h("div", { class: "st-actions st-reset" },
          h("button", { type: "button", class: "btn", onclick: resetFlow }, "Reset to starter content…"),
          h("span", { class: "muted small" }, "You'll need the password."))));
  }

  // ---------- the screen ----------

  // arg (whatever follows #settings/) is ignored: there's only one screen.
  function render(root) {
    var data = S.get();
    root.appendChild(h("div", { class: "st" },
      ui.screenHead("Settings"),
      reviewSection(data),
      backupSection(data)));
  }

  return {
    render: render,
    // Plain helpers, exported for the tests.
    _pure: { missingPlaceholders: missingPlaceholders, backupSummary: backupSummary, posInt: posInt }
  };
})();
