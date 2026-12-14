/* The mascot: a golden retriever pup with mismatched googly eyes, a curl of
 * hair, floppy ears and its tongue out. Four moods, all plain SVG so they
 * scale cleanly and need no image files:
 *   groove   the header: just the head, bobbing, tail wagging behind
 *   dance    the password screen: the whole pup, waving and kicking
 *   stretch  empty states: sitting, eyes shut, resting
 *   cheer    pops up for a moment when you finish a block
 * Line weight comes from --sw, set per place in style.css, so the marker line
 * reads the same at every size. The motion is in style.css too, and stops
 * when the browser asks for reduced motion.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.mascot = (function () {
  var INK = "#1C1C1C", WHITE = "#FFFFFF", GOLD = "#FFE680", PINK = "#F5A3B7";

  function n(x) { return +x.toFixed(2); }
  function at(x, y) { return ' style="transform-origin:' + x + "px " + y + 'px"'; }
  function path(d, fill, cls, extra) {
    return "<path" + (cls ? ' class="' + cls + '"' : "") + (fill ? ' fill="' + fill + '"' : "") + (extra || "") + ' d="' + d + '"/>';
  }
  // A group that moves (cls, animated in style.css) around the point x, y.
  function moving(cls, x, y, inner) { return '<g class="' + cls + '"' + at(x, y) + ">" + inner + "</g>"; }
  function dot(x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + INK + '" stroke="none"/>'; }
  function sparkle(x, y, s) {
    var k = s * 0.22;
    return '<path class="th m-spark"' + at(x, y) + ' fill="' + GOLD + '" d="M' + x + " " + n(y - s) +
      "Q" + n(x + k) + " " + n(y - k) + " " + n(x + s) + " " + y + "Q" + n(x + k) + " " + n(y + k) + " " + x + " " + n(y + s) +
      "Q" + n(x - k) + " " + n(y + k) + " " + n(x - s) + " " + y + "Q" + n(x - k) + " " + n(y - k) + " " + x + " " + n(y - s) + 'Z"/>';
  }
  function paw(x, y, rot) {
    return '<ellipse fill="' + WHITE + '" cx="' + x + '" cy="' + y + '" rx="2.7" ry="1.7"' +
      (rot ? ' transform="rotate(' + rot + " " + x + " " + y + ')"' : "") + "/>";
  }

  // ---------- the parts ----------
  var HEAD = path("M18 35C18 26 24.2 20.5 32 20.5S46 26 46 35C46 41.8 40 45.5 32 45.5S18 41.8 18 35Z", GOLD);
  var CURL = "M31.4 20.8C30 16.6 32.2 13 35.8 13C38.4 13 39.2 16 37.4 17.2C36 18 34.4 16.8 35.2 15.3";
  // The ears' inner edges are left open, so they seem to grow out of the head.
  var EAR_L = "M25.4 22C20.6 21.4 16.2 24.6 14.8 30.4C13.8 34.6 14.4 38.2 16.8 39C18.2 39.5 19 38.4 19.4 37.4C20.4 38.2 21.6 37.6 21.8 36.2C22.2 33.2 21.6 29.4 20.8 27.2";
  var EAR_R = "M38.6 22C43.4 21.4 47.8 24.6 49.2 30.4C50.2 34.6 49.6 38.2 47.2 39C45.8 39.5 45 38.4 44.6 37.4C43.6 38.2 42.4 37.6 42.2 36.2C41.8 33.2 42.4 29.4 43.2 27.2";
  var TAIL = path("M43.2 41.2C47.8 41.4 51.6 38.6 53 34.2C53.4 33 55 33 55.2 34.4C55.8 39.6 51.4 44.6 44.4 44.8Z", GOLD) +
    path("M49.6 41.4C51.2 40.2 52.4 38.6 53.2 36.6", null, "th");
  var MUZZLE = '<ellipse fill="' + WHITE + '" stroke="none" cx="32" cy="38.2" rx="6.6" ry="4.6"/>';
  var NOSE = path("M29.6 34.8C29.6 33.6 34.4 33.6 34.4 34.8C34.4 36 33 37 32 37S29.6 36 29.6 34.8Z", INK, null, ' stroke="none"');
  // Googly eyes that don't match: two sizes, pupils looking two ways.
  var EYES =
    '<circle fill="' + WHITE + '" cx="27.2" cy="29.8" r="4.6"/><circle fill="' + WHITE + '" cx="36.9" cy="29" r="3.9"/>' +
    moving("m-pupil-l", 27.2, 29.8, dot(28.5, 31.5, 2.16)) + moving("m-pupil-r", 36.9, 29, dot(35.6, 27.7, 1.95));
  var GRIN = path("M32 37V38.4", null, "th") + path("M27.6 38.4C28.8 43 35.2 43 36.4 38.4Z", INK) +
    moving("m-tongue", 33.6, 41,
      path("M32.8 40.8C34.8 40.4 36.8 41.4 37 44C37.2 46 35.6 47.2 34.2 46.2C33.2 45.4 33.4 43.2 32.8 40.8Z", PINK) +
      path("M34.9 42.6L35.3 44.8", null, "th"));
  var LIVELY_HEAD = HEAD + moving("m-curl", 31.6, 21, path(CURL)) +
    moving("m-ear-l", 23, 23, path(EAR_L, GOLD)) + moving("m-ear-r", 41, 23, path(EAR_R, GOLD)) +
    MUZZLE + EYES + NOSE + GRIN;

  var POSES = {
    groove: {
      box: "12 10 45 40",
      draw: moving("m-wag", 44, 43, TAIL) + moving("m-bob", 32, 46, LIVELY_HEAD)
    },
    dance: {
      box: "9 11 48 46",
      draw: moving("m-groove", 32, 53,
        moving("m-wag", 44, 43, TAIL) +
        moving("m-wave", 20, 41.4, path("M20 41.4C16.6 42.2 13.4 41 11.8 38") + '<circle fill="' + WHITE + '" cx="11.8" cy="37.6" r="1.7"/>') +
        path("M27.8 45.2L27.4 51.8") + paw(26.4, 52.8) +
        moving("m-kick", 36, 45.2, path("M36 45.2C38 47.8 40.8 49.4 44.2 49.6") + paw(45.4, 49.4, -14)) +
        LIVELY_HEAD)
    },
    stretch: {
      box: "12 11 44 40",
      draw: moving("m-breathe", 32, 48,
        path("M43.4 42.4C47.6 44.6 51.6 43.4 52.8 40C53.3 38.6 52.2 37.8 51.2 38.6C49.4 40 46.8 40.4 44.4 39.6Z", GOLD) +
        paw(27, 46.6) + paw(37, 46.6) +
        HEAD + path(CURL) + path(EAR_L, GOLD) + path(EAR_R, GOLD) + MUZZLE +
        path("M24.6 30.2q2.6 2.4 5.2 0M34.6 29.6q2.3 2.2 4.6 0") + NOSE +
        path("M32 37V38.2", null, "th") + path("M28.8 38.6C30 40.6 34 40.6 35.2 38.6"))
    },
    cheer: {
      box: "8 8 50 42",
      draw: '<g transform="translate(0 -2)">' +
        HEAD + path(CURL) +
        path(EAR_L, GOLD, null, ' transform="rotate(22 24 23)"') + path(EAR_R, GOLD, null, ' transform="rotate(-22 40 23)"') +
        MUZZLE + path("M24.8 31q2.4-3.2 4.8 0M34.7 30.4q2.2-3 4.4 0") + NOSE +
        path("M32 37V38", null, "th") + path("M27 38C28.4 44.4 35.6 44.4 37 38Z", INK) +
        path("M32.6 41C34.6 40.6 36.4 41.6 36.6 44C36.8 45.8 35.4 47 34 46.2C33 45.4 33.2 43.4 32.6 41Z", PINK) +
        "</g>" + sparkle(13, 15, 2.8) + sparkle(52, 12, 2.2) + sparkle(56, 24, 1.6)
    }
  };

  // Returns an <svg> element. The markup is fixed, trusted text from above.
  function el(pose, className) {
    if (!POSES[pose]) pose = "groove";
    var wrap = document.createElement("span");
    wrap.innerHTML =
      '<svg class="mascot m-' + pose + " " + (className || "") + '" viewBox="' + POSES[pose].box + '" aria-hidden="true" ' +
      'fill="none" stroke="' + INK + '" stroke-linecap="round" stroke-linejoin="round">' + POSES[pose].draw + "</svg>";
    return wrap.firstChild;
  }

  return { el: el, POSES: POSES };
})();
