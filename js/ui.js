/* Shared building pieces for the screens: making elements, checkboxes,
 * small menus, dialogs, a timer, file download. Plain DOM, no framework.
 * Text always goes in as text (never as HTML), so nothing typed can break the page.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.ui = (function () {
  // h("div", { class: "x", onclick: fn }, "text", child, [more children])
  function h(tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
      else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (k === "href") { if (safeUrl(v) || /^#[\w\-\/]*$/.test(String(v))) el.setAttribute("href", v); }   // web links and in-app #addresses only
      else if (k === "value") el.value = v;
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    el.appendChild(typeof child === "string" || typeof child === "number" ? document.createTextNode(String(child)) : child);
  }

  // Only real web links become clickable.
  function safeUrl(u) { return typeof u === "string" && /^https?:\/\//i.test(u.trim()); }

  function link(url, label) {
    if (!safeUrl(url)) return null;
    return h("a", { class: "ext", href: url.trim(), target: "_blank", rel: "noopener" }, label || "link", " ↗");
  }

  var TICK_SVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6.4l2.4 2.3 4.8-5.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function checkbox(checked, label, onToggle, opts) {
    opts = opts || {};
    var b = h("button", {
      class: "check" + (checked ? " on" : "") + (opts.pop ? " pop" : ""),
      type: "button", role: "checkbox", "aria-checked": checked ? "true" : "false",
      "aria-label": label, title: checked ? "Untick" : "Tick",
      onclick: function (e) { e.stopPropagation(); onToggle(); }
    });
    b.innerHTML = TICK_SVG;
    return b;
  }

  // ---------- popover menu ----------

  var openMenu = null;
  function closeMenu() {
    if (openMenu) { openMenu.remove(); openMenu = null; }
  }
  document.addEventListener("click", closeMenu);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeMenu(); closeDialog(); } });

  // items: [{ label, onclick, danger }] (null entries are skipped)
  // opts.text / opts.className: a labelled button (e.g. "+ Add session") instead of "⋯".
  function menuButton(items, label, opts) {
    opts = opts || {};
    return h("button", {
      class: opts.className || "icon-btn", type: "button", "aria-label": label || "More", title: label || "More",
      onclick: function (e) {
        e.stopPropagation();
        var wasMine = openMenu && openMenu._owner === e.currentTarget;
        closeMenu();
        if (wasMine) return;
        var btn = e.currentTarget;
        var m = h("div", { class: "menu", role: "menu" }, items.filter(Boolean).map(function (it) {
          return h("button", {
            type: "button", role: "menuitem", class: it.danger ? "danger" : "",
            onclick: function (ev) { ev.stopPropagation(); closeMenu(); it.onclick(); }
          }, it.label);
        }));
        m._owner = btn;
        document.body.appendChild(m);
        var r = btn.getBoundingClientRect();
        var left = Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth);
        m.style.left = Math.max(8, left + window.scrollX) + "px";
        m.style.top = (r.bottom + window.scrollY + 4) + "px";
        openMenu = m;
      }
    }, opts.text || "⋯");
  }

  // ---------- dialogs ----------

  var openDialog = null;
  function closeDialog() {
    if (openDialog) { openDialog.remove(); openDialog = null; }
  }

  // dialog(title, body, actions) — actions: [{ label, primary, onclick }]; onclick returning false keeps it open.
  // opts.wide: a wider dialog, for editors.
  function dialog(title, body, actions, opts) {
    closeDialog();
    var box = h("div", { class: "dialog" + (opts && opts.wide ? " wide" : ""), role: "dialog", "aria-modal": "true", "aria-label": title },
      h("h2", null, title),
      body,
      h("div", { class: "dialog-actions" }, (actions || [{ label: "Close" }]).map(function (a) {
        return h("button", {
          type: "button", class: a.primary ? "btn primary" : (a.danger ? "btn danger" : "btn"),
          onclick: function () { if (!a.onclick || a.onclick() !== false) closeDialog(); }
        }, a.label);
      }))
    );
    var back = h("div", { class: "backdrop", onclick: function (e) { if (e.target === back) closeDialog(); } }, box);
    document.body.appendChild(back);
    openDialog = back;
    var first = box.querySelector("input, select, textarea, button.primary");
    if (first) first.focus();
    return box;
  }

  function confirm(title, message, okLabel, onOk) {
    dialog(title, h("p", null, message), [
      { label: "Cancel" },
      { label: okLabel || "OK", primary: true, onclick: onOk }
    ]);
  }

  function field(label, input, hint) {
    return h("label", { class: "field" }, h("span", null, label), input, hint ? h("small", null, hint) : null);
  }

  function select(options, value, onchange) {
    return h("select", { onchange: onchange ? function (e) { onchange(e.target.value); } : null },
      options.map(function (o) {
        return h("option", { value: o.value, selected: String(o.value) === String(value) }, o.label);
      }));
  }

  // ---------- small things ----------

  function toast(message) {
    Array.prototype.forEach.call(document.querySelectorAll(".toast"), function (old) { old.remove(); });
    var t = h("div", { class: "toast", role: "status" }, message);
    document.body.appendChild(t);
    setTimeout(function () { t.classList.add("bye"); }, 2200);
    setTimeout(function () { t.remove(); }, 2700);
  }

  function download(filename, text) {
    var blob = new Blob([text], { type: "application/json" });
    var a = h("a", { download: filename });
    a.href = URL.createObjectURL(blob);
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // 45 → "45 min", 60 → "1 hr", 90 → "1 hr 30 min".
  function duration(min) {
    min = Math.round(min);
    var hr = Math.floor(min / 60), m = min % 60;
    if (!hr) return m + " min";
    return hr + " hr" + (m ? " " + m + " min" : "");
  }

  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60);
  }

  // A simple countdown. Keeps running while the screen redraws, because
  // its state lives here rather than in the element. With onLength, − and +
  // buttons (shown while it isn't running) change its length by 30 seconds.
  var timers = {};
  function timer(id, seconds, onLength) {
    var t = timers[id];
    if (!t || t.total !== seconds) t = timers[id] = { total: seconds, left: seconds, running: false, endsAt: 0, iv: null };
    var face = h("span", { class: "timer-face" }, mmss(t.left));
    var btn = h("button", { type: "button", class: "btn small" }, t.running ? "Pause" : (t.left === 0 ? "Again" : (t.left < t.total ? "Resume" : "Start")));
    var reset = h("button", { type: "button", class: "btn small ghost" }, "Reset");
    var fresh = !t.running && t.left === t.total;
    function step(by) {
      return h("button", {
        type: "button", class: "btn small ghost timer-step", "aria-label": (by < 0 ? "Shorter" : "Longer") + " by 30 seconds", title: (by < 0 ? "Shorter" : "Longer") + " by 30 seconds",
        onclick: function () { onLength(Math.max(30, Math.min(1200, t.total + by))); }
      }, by < 0 ? "−" : "+");
    }
    var wrap = h("span", { class: "timer" + (t.left === 0 ? " finished" : "") },
      onLength && fresh ? step(-30) : null, face, onLength && fresh ? step(30) : null, btn, reset);

    function paint() {
      if (!document.body.contains(face)) return;
      face.textContent = t.left === 0 ? "Time!" : mmss(t.left);
      btn.textContent = t.running ? "Pause" : (t.left === 0 ? "Again" : (t.left < t.total ? "Resume" : "Start"));
      wrap.classList.toggle("finished", t.left === 0);
      wrap.classList.toggle("started", t.running || t.left !== t.total);
    }
    function tick() {
      t.left = Math.max(0, Math.ceil((t.endsAt - Date.now()) / 1000));
      if (t.left === 0) { clearInterval(t.iv); t.running = false; }
      paint();
    }
    btn.addEventListener("click", function () {
      if (t.running) { clearInterval(t.iv); t.running = false; tick(); t.running = false; paint(); return; }
      if (t.left === 0) t.left = t.total;
      t.running = true;
      t.endsAt = Date.now() + t.left * 1000;
      clearInterval(t.iv);
      t.iv = setInterval(tick, 250);
      paint();
    });
    reset.addEventListener("click", function () {
      clearInterval(t.iv); t.running = false; t.left = t.total; paint();
    });
    if (t.running) { clearInterval(t.iv); t.iv = setInterval(tick, 250); }
    if (t.left === 0) face.textContent = "Time!";
    return wrap;
  }

  function reducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // ---------- screen layout (shared by every tab) ----------

  // The title row at the top of a screen. `right` sits on the right (buttons, a toggle).
  function screenHead(title, sub, right) {
    return h("header", { class: "screen-head" },
      h("div", null, h("h1", null, title), sub ? h("p", { class: "sub" }, sub) : null),
      right ? h("div", { class: "screen-head-right" }, right) : null);
  }

  // Pill links under the title: items [{ id, label }], each going to #base/id.
  function subtabs(items, current, base) {
    return h("nav", { class: "subtabs", "aria-label": "Sections" }, items.map(function (it) {
      var on = it.id === current;
      return h("a", { class: "subtab" + (on ? " on" : ""), href: "#" + base + "/" + it.id, "aria-current": on ? "page" : null }, it.label);
    }));
  }

  // A titled part of a screen. opts: { hint, right, id, class }
  function section(title, opts) {
    opts = opts || {};
    var kids = Array.prototype.slice.call(arguments, 2);
    return h("section", { class: "section" + (opts.class ? " " + opts.class : ""), id: opts.id || null },
      title || opts.right ? h("div", { class: "section-head" },
        h("div", null, title ? h("h2", null, title) : null, opts.hint ? h("p", { class: "hint" }, opts.hint) : null),
        opts.right || null) : null,
      kids);
  }

  // "Nothing here yet" with the resting mascot. Say what to do next.
  function empty(message, action) {
    return h("div", { class: "empty" }, Pocket.mascot.el("stretch"), h("div", null, h("p", null, message), action || null));
  }

  // ---------- small helpers for editors ----------

  // Move list[i] up (-1) or down (+1) in place. Returns false at the ends.
  function move(list, i, delta) {
    var j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return false;
    var t = list[i]; list[i] = list[j]; list[j] = t;
    return true;
  }

  // Textarea text → a list of non-empty lines, and back.
  function toLines(text) { return String(text || "").split("\n").map(function (s) { return s.trim(); }).filter(Boolean); }
  function fromLines(list) { return (list || []).join("\n"); }

  // A text box that saves when you leave it or press Enter (not on every key,
  // so the screen doesn't redraw under your cursor). attrs go on the <input>.
  function input(value, onCommit, attrs) {
    var el = h("input", Object.assign({ type: "text" }, attrs || {}));
    el.value = value == null ? "" : value;
    var last = el.value;
    function commit() { if (el.value !== last) { last = el.value; onCommit(el.value); } }
    el.addEventListener("change", commit);
    el.addEventListener("keydown", function (e) { if (e.key === "Enter" && el.tagName === "INPUT") { e.preventDefault(); el.blur(); } });
    return el;
  }

  // Up/down buttons for reordering a row. onMove(delta).
  function orderButtons(i, count, onMove, label) {
    return h("span", { class: "order-btns" },
      h("button", { type: "button", class: "x-btn", title: "Move up", "aria-label": "Move " + (label || "") + " up", disabled: i === 0, onclick: function () { onMove(-1); } }, "↑"),
      h("button", { type: "button", class: "x-btn", title: "Move down", "aria-label": "Move " + (label || "") + " down", disabled: i === count - 1, onclick: function () { onMove(1); } }, "↓"));
  }

  // Copy text to the clipboard. Resolves true if it worked.
  function copyText(text) {
    function fallback() {
      var ta = h("textarea", { style: { position: "fixed", top: "-1000px", opacity: "0" } });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  // Ask for a file and read it as text: onText(text, file).
  function pickFile(accept, onText) {
    var inp = h("input", { type: "file", accept: accept || "", style: { display: "none" } });
    inp.addEventListener("change", function () {
      var f = inp.files && inp.files[0];
      inp.remove();
      if (!f) return;
      var r = new FileReader();
      r.onload = function () { onText(String(r.result), f); };
      r.onerror = function () { toast("That file couldn't be read."); };
      r.readAsText(f);
    });
    document.body.appendChild(inp);
    inp.click();
  }

  return {
    h: h, link: link, safeUrl: safeUrl, checkbox: checkbox, menuButton: menuButton, closeMenu: closeMenu,
    dialog: dialog, closeDialog: closeDialog, confirm: confirm, field: field, select: select,
    toast: toast, download: download, timer: timer, mmss: mmss, duration: duration, reducedMotion: reducedMotion,
    screenHead: screenHead, subtabs: subtabs, section: section, empty: empty,
    move: move, toLines: toLines, fromLines: fromLines, input: input, orderButtons: orderButtons,
    copyText: copyText, pickFile: pickFile
  };
})();
