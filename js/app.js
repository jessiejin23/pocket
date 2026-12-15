/* The app shell: the top bar with the five tabs, and switching between them
 * by the address (#week, #focus, #library, #settings; old #today links open
 * Week). Loaded last.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});
Pocket.screens = Pocket.screens || {};

Pocket.app = (function () {
  var ui = Pocket.ui, h = ui.h, S = Pocket.store, D = Pocket.dates;

  var TABS = [
    { id: "week", label: "Week" },
    { id: "focus", label: "Focus" },
    { id: "library", label: "Library" },
    { id: "settings", label: "Settings" }
  ];

  var main, tabEls = {}, shownDate = D.today();

  function route() {
    var hash = (location.hash || "").replace(/^#\/?/, "");
    var parts = hash.split("/");
    var tab = TABS.some(function (t) { return t.id === parts[0]; }) ? parts[0] : "week";
    return { tab: tab, arg: parts.slice(1).join("/") };
  }

  function shell() {
    var nav = h("nav", { class: "tabs", "aria-label": "Sections" }, TABS.map(function (t) {
      return (tabEls[t.id] = h("a", { href: "#" + t.id, class: "tab" }, t.label));
    }));
    main = h("main", { id: "main" });
    document.body.appendChild(h("div", { class: "app" },
      h("header", { class: "bar" },
        h("a", { class: "brand", href: "#week", "aria-label": "Pocket, this week" }, Pocket.mascot.el("groove"), h("span", null, "Pocket")),
        nav),
      main));
  }

  function render() {
    if (Pocket.upgrade) Pocket.upgrade.maybeRun();   // once, after the update to version 2
    var r = route();
    shownDate = D.today();
    Object.keys(tabEls).forEach(function (id) {
      tabEls[id].classList.toggle("on", id === r.tab);
      if (id === r.tab) tabEls[id].setAttribute("aria-current", "page"); else tabEls[id].removeAttribute("aria-current");
    });
    var y = window.scrollY;
    main.innerHTML = "";
    if (S.problem()) {
      main.appendChild(h("div", { class: "banner warn" }, h("span", null, S.problem()),
        h("button", { type: "button", class: "text-btn", onclick: function () { S.clearProblem(); render(); } }, "OK")));
    }
    var screen = Pocket.screens[r.tab];
    if (screen) {
      try { screen.render(main, r.arg); } catch (e) {
        if (globalThis.console) console.error(e);
        main.appendChild(h("div", { class: "banner warn" }, "Something went wrong drawing this screen (" + e.message + "). Your data is safe; try reloading."));
      }
    }
    else main.appendChild(h("div", { class: "coming" }, Pocket.mascot.el("stretch"), h("p", null, "This part of Pocket didn't load. Try reloading the page.")));
    window.scrollTo(0, y);
  }

  // A new browser: ask for the password, unlock the starter content, then open.
  function gate() {
    document.body.classList.add("locked");
    var input = h("input", { type: "password", autocomplete: "current-password", "aria-label": "Password", placeholder: "Password" });
    var msg = h("p", { class: "gate-msg", role: "status" });
    var btn = h("button", { type: "submit", class: "btn primary" }, "Open");
    var form = h("form", { class: "gate-form" }, input, btn);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!input.value.trim()) { input.focus(); return; }
      btn.disabled = true;
      msg.textContent = "Opening…";
      Pocket.lock.open(input.value, Pocket.LOCKED_STARTER).then(function (content) {
        if (!content) {
          btn.disabled = false;
          msg.textContent = "That's not it. Try again.";
          input.select();
          return;
        }
        S.begin(content);
        document.body.classList.remove("locked");
        launch();
      }).catch(function () {
        btn.disabled = false;
        msg.textContent = "Something went wrong opening Pocket. Try again, or reload the page.";
      });
    });
    var problem = S.problem();
    main.innerHTML = "";
    main.appendChild(h("div", { class: "gate" },
      Pocket.mascot.el("dance"),
      h("h1", null, "Pocket is locked"),
      h("p", { class: "muted" }, "Type the password to open it. You'll only be asked once in this browser."),
      form, msg,
      problem ? h("p", { class: "muted small" }, problem) : null));
    if (!Pocket.LOCKED_STARTER || !Pocket.lock.available()) {
      btn.disabled = true;
      msg.textContent = !Pocket.LOCKED_STARTER
        ? "The locked starter content is missing, so Pocket can't open here."
        : "This browser can't unlock Pocket. Try Chrome.";
      return;
    }
    input.focus();
  }

  // More than a week since the last backup: a pop-up, at most once a day.
  // "Not now" waits until tomorrow. Which day it last asked is kept apart
  // from your data, so it never ends up in a backup.
  var REMINDED_KEY = "pocket-backup-reminded", remindedToday = null;
  function backupReminder() {
    var today = D.today();
    if (!S.backupDue() || document.querySelector(".backdrop")) return;
    try { remindedToday = localStorage.getItem(REMINDED_KEY) || remindedToday; } catch (e) { /* private browsing: remember for this visit */ }
    if (remindedToday === today) return;
    remindedToday = today;
    try { localStorage.setItem(REMINDED_KEY, today); } catch (e) { /* as above */ }
    var last = S.get().settings.lastBackupAt;
    var days = last ? D.diffDays(last, today) : 0;
    ui.dialog("Time for a backup", h("div", null,
      h("p", null, last ? "It's been " + days + " days since your last backup." : "You haven't downloaded a backup yet."),
      h("p", { class: "muted" }, "A backup is one file with everything in Pocket. Keep it somewhere safe, like iCloud Drive.")
    ), [
      { label: "Not now" },
      {
        label: "Download backup", primary: true, onclick: function () {
          var f = S.backupFile();
          ui.download(f.filename, f.text);
          ui.toast("Backup downloaded.");
          render();
        }
      }
    ]);
  }

  function launch() {
    S.persist();
    S.subscribe(render);
    window.addEventListener("hashchange", function () { ui.closeMenu(); ui.closeDialog(); render(); window.scrollTo(0, 0); });
    // Another tab changed the data: pick it up.
    window.addEventListener("storage", function (e) { if (e.key === S.KEY && S.load()) render(); });
    // Left open past midnight? Move on to the new day, once you can see it:
    // leaving or reloading the page also fires a (hidden) visibility change,
    // and the reminder shouldn't be spent on a page that is going away.
    function checkDay() {
      if (document.hidden || D.today() === shownDate || document.querySelector(".backdrop")) return;
      render();
      backupReminder();
    }
    document.addEventListener("visibilitychange", checkDay);
    setInterval(checkDay, 60000);
    render();
    backupReminder();
  }

  function start() {
    shell();
    if (S.load()) launch(); else gate();
    // Opened: take down the loading message from index.html.
    var boot = document.getElementById("boot");
    if (boot) boot.parentNode.removeChild(boot);
  }

  return { start: start, render: render };
})();

Pocket.app.start();
