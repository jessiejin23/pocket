#!/usr/bin/env node
/* Writes js/version.js with a new version (the date and time). index.html
 * asks for that file fresh on every load and fetches every other file under
 * its version, so after an update a plain reload gets the new files, even
 * though GitHub Pages lets browsers keep files (index.html too) for 10
 * minutes. Run it before committing any change to js/ or style.css:
 *   node tools/stamp.js
 */
var fs = require("fs");
var path = require("path");

var stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12); // YYYYMMDDHHMM, UTC
fs.writeFileSync(path.join(__dirname, "..", "js", "version.js"),
  "// Written by tools/stamp.js. index.html loads every file as ?v=<this>.\n" +
  'var POCKET_VERSION = "' + stamp + '";\n');
console.log("js/version.js: " + stamp);
