#!/usr/bin/env node
/* Stamps every local file index.html loads with ?v=<date and time>, so that
 * after an update browsers fetch the new files instead of mixing them with
 * old copies they kept (GitHub Pages lets them keep files for 10 minutes).
 * Run it before committing any change to js/, style.css or icon.svg:
 *   node tools/stamp.js
 */
var fs = require("fs");
var path = require("path");

var file = path.join(__dirname, "..", "index.html");
var stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12); // YYYYMMDDHHMM, UTC
var html = fs.readFileSync(file, "utf8");
var count = 0;
var out = html.replace(/(src|href)="((?:js\/[\w.-]+\.js)|style\.css|icon\.svg)(?:\?v=\w+)?"/g, function (m, attr, name) {
  count++;
  return attr + '="' + name + "?v=" + stamp + '"';
});
fs.writeFileSync(file, out);
console.log("Stamped " + count + " files in index.html with ?v=" + stamp);
