/* The mascot: a calm, hand-drawn face. One loose marker loop that doesn't
 * quite close, two dot eyes and a plain smile. Three moods, all plain SVG so
 * they scale cleanly and need no image files:
 *   groove   the header
 *   stretch  empty states and the password screen (eyes closed, resting)
 *   cheer    pops up for a moment when you finish a block
 * The line is drawn to scale, so it reads like a marker at every size.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.mascot = (function () {
  var INK = "#1C1C1C";

  // The loop: starts at the upper left, goes all the way round, and stops
  // short of where it began.
  var LOOP = "M9 11C10 6 13 2.5 19 1.8C30 .5 44 1 53 4.5C62 7.5 66 12.5 65.5 19C65 30 56 40 45 45C35 48.5 19 48.5 8 47C2 46 .5 42 1.5 37C2.5 32 4 29 6.5 26.5";
  // The same shape closed, for a fill behind the line (the icon uses it).
  var SHAPE = LOOP + "C7.5 21 8 15 9 11Z";

  function dot(x, y) { return '<circle cx="' + x + '" cy="' + y + '" r="2.7" fill="' + INK + '" stroke="none"/>'; }

  var FACES = {
    groove:
      dot(18.6, 21) + dot(38.4, 18.2) +
      '<path d="M13 29C17 36 38 38.5 49 28"/>',

    stretch:
      '<path d="M15.6 21q3 2.4 6 0M35.4 18.2q3 2.4 6 0"/>' +
      '<path d="M17 30C22 35 34 35.5 42 29.5"/>',

    cheer:
      '<path d="M15.6 22.2q3-3.4 6 0M35.4 19.4q3-3.4 6 0"/>' +
      '<path d="M12 28C17 39 39 40.5 51 27"/>' +
      '<path d="M62-1l2-2.2M67 5l2.8-.8"/>'
  };

  function markup(pose, fill) {
    return (fill ? '<path d="' + SHAPE + '" fill="' + fill + '" stroke="none"/>' : "") +
      '<path d="' + LOOP + '"/>' + (FACES[pose] || FACES.groove);
  }

  // Returns an <svg> element. The markup is fixed, trusted text from above.
  function el(pose, className) {
    var wrap = document.createElement("span");
    wrap.innerHTML =
      '<svg class="mascot ' + (className || "") + '" viewBox="-3 -5 74 56" aria-hidden="true" ' +
      'fill="none" stroke="' + INK + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' +
      markup(pose) + "</svg>";
    return wrap.firstChild;
  }

  return { el: el, markup: markup, FACES: FACES };
})();
