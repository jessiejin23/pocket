/* The little dancer: a round, goofy character drawn in thin ink lines.
 * Three poses, all plain SVG so they scale cleanly and need no image files.
 *   groove   — the header
 *   stretch  — empty states ("nothing here yet")
 *   cheer    — appears for a moment when you finish a block
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.mascot = (function () {
  var INK = "#1C1C1C";

  // Mismatched googly eyes: the signature look.
  function googly(dy) {
    dy = dy || 0;
    return (
      '<circle cx="27.4" cy="' + (30.2 + dy) + '" r="3.1" fill="#fff"/>' +
      '<circle cx="28.5" cy="' + (31.3 + dy) + '" r="1.3" fill="' + INK + '" stroke="none"/>' +
      '<circle cx="36.6" cy="' + (29.8 + dy) + '" r="2.3" fill="#fff"/>' +
      '<circle cx="35.9" cy="' + (29.1 + dy) + '" r="1" fill="' + INK + '" stroke="none"/>'
    );
  }

  var POSES = {
    groove:
      '<ellipse cx="32" cy="33" rx="12" ry="11.4" fill="#fff"/>' +
      googly(0) +
      '<path d="M27.2 35.4c2.6 3.6 8 3.6 10.4-.8"/>' +
      '<path d="M33.4 37.6c.2 1.8 2.6 2 3-.3" fill="#fff"/>' +
      '<path d="M21.2 29.6C17.4 27 15.6 22.6 16.4 17.6"/>' +
      '<path d="M43.8 35.2c3.4.6 5.8 2.8 6.8 6"/>' +
      '<path d="M28.6 44.2l-1 8.6h-3.2"/>' +
      '<path d="M35.8 44.2c2 2.8 5 4.6 9 5"/>',

    stretch:
      '<ellipse cx="32" cy="35" rx="12" ry="11.4" fill="#fff"/>' +
      '<path d="M25.6 31.6l2.8 1.4-2.8 1.4"/>' +
      '<circle cx="36.4" cy="32.4" r="2.6" fill="#fff"/>' +
      '<circle cx="37.2" cy="31.8" r="1.1" fill="' + INK + '" stroke="none"/>' +
      '<path d="M28.4 38c2 2 6 2 8.2-.6"/>' +
      '<path d="M32.6 39.2c0 1.8 2.4 2.2 2.9.2" fill="#fff"/>' +
      '<path d="M22 31C24 24 30 19.6 37 19"/>' +
      '<path d="M42.4 30.6c1.8-3.4 2.4-6.6 1.8-9.6"/>' +
      '<path d="M23 43.6l-11 3.6"/>' +
      '<path d="M41 43.6l11 3.6"/>',

    cheer:
      '<ellipse cx="32" cy="29" rx="12" ry="11.4" fill="#fff"/>' +
      googly(-4) +
      '<path d="M27.6 30.6h9.2c0 3.6-2.2 5.4-4.6 5.4s-4.6-1.8-4.6-5.4z" fill="' + INK + '"/>' +
      '<path d="M21.4 25C18 21.8 16.8 17.4 17.6 13"/>' +
      '<path d="M42.6 25c3.4-3.2 4.6-7.6 3.8-12"/>' +
      '<path d="M28 40c-1 3-3 4.6-5.6 5"/>' +
      '<path d="M36 40c1 3 3 4.6 5.6 5"/>' +
      '<path d="M26 52h3M35 52h3M30.8 55h2.4"/>'
  };

  // Returns an <svg> element. The markup is fixed, trusted text from above.
  function el(pose, className) {
    var wrap = document.createElement("span");
    wrap.innerHTML =
      '<svg class="mascot ' + (className || "") + '" viewBox="9 9 46 48" aria-hidden="true" ' +
      'fill="none" stroke="' + INK + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      (POSES[pose] || POSES.groove) +
      "</svg>";
    return wrap.firstChild;
  }

  return { el: el, POSES: POSES };
})();
