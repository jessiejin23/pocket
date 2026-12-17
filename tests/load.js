// Loads Pocket's browser scripts into Node so they can be tested, with a
// pretend localStorage. No installs needed: from the repo folder, run `node --test`.
// (Each test file runs in its own Node process, so loading here is per file.)
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const CORE = ["js/dates.js", "js/seed.js", "js/store.js", "js/planner.js", "js/hours.js"];

function fakeStorage(initial) {
  const m = new Map(Object.entries(initial || {}));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    _map: m
  };
}

function load(files) {
  if (!globalThis.localStorage) globalThis.localStorage = fakeStorage();
  for (const f of files || CORE) {
    vm.runInThisContext(fs.readFileSync(path.join(__dirname, "..", f), "utf8"), { filename: f });
  }
  return globalThis.Pocket;
}

// The unlocked starter content: from private/starter.json if it's there (after
// `node tools/lock.js unlock`), or by unlocking js/starter.locked.js with the
// POCKET_PASSWORD environment variable. Null if neither, and tests that need it skip.
let CONTENT;
function starterContent() {
  if (CONTENT !== undefined) return CONTENT;
  const plain = path.join(__dirname, "..", "private", "starter.json");
  if (fs.existsSync(plain)) return (CONTENT = JSON.parse(fs.readFileSync(plain, "utf8")));
  if (process.env.POCKET_PASSWORD) {
    const { unlock, TARGETS } = require("../tools/lock.js");
    const box = TARGETS.starter.read(fs.readFileSync(path.join(__dirname, "..", TARGETS.starter.locked), "utf8"));
    const text = unlock(box, process.env.POCKET_PASSWORD);
    if (text == null) throw new Error("POCKET_PASSWORD is wrong.");
    return (CONTENT = JSON.parse(text));
  }
  return (CONTENT = null);
}
const NEEDS_STARTER = starterContent() ? false : "needs the starter content: run `node tools/lock.js unlock` or set POCKET_PASSWORD";

// A fresh copy of the starter data, as if first opened on `today` (upgraded
// to the current schema, so older starter files work too).
function starter(P, today) {
  return JSON.parse(JSON.stringify(P.store.fresh(starterContent(), today || "2027-01-11")));
}

module.exports = { load, starter, starterContent, fakeStorage, NEEDS_STARTER };
