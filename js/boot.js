/* Loaded first. Until Pocket has opened, index.html shows a short loading
 * message. If a script fails to load or throws while Pocket is starting, that
 * message stays up and this adds what went wrong, instead of a blank page.
 */
(function () {
  function show(text) {
    var el = document.getElementById("boot-error");
    if (!el || !document.getElementById("boot")) return; // already open: the app handles its own errors
    if (!el.hidden) return; // keep the first problem: later ones usually follow from it
    el.hidden = false;
    el.textContent = "What went wrong: " + text;
    document.getElementById("boot").className = "boot failed";
  }
  window.addEventListener("error", function (e) {
    var t = e.target;
    if (t && t !== window) {
      if (t.tagName === "SCRIPT" || t.tagName === "LINK") show("couldn't load " + (t.src || t.href).split("?")[0].split("/").pop() + ".");
    } else show(e.message || "an error while starting.");
  }, true);
})();
