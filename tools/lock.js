#!/usr/bin/env node
/* Lock or unlock Pocket's private content with the password.
 *
 *   node tools/lock.js unlock          decrypt js/starter.locked.js → private/starter.json
 *   node tools/lock.js lock            encrypt private/starter.json → js/starter.locked.js
 *   node tools/lock.js unlock brief    decrypt docs/brief.locked.json → private/brief.md
 *   node tools/lock.js lock brief      encrypt private/brief.md → docs/brief.locked.json
 *
 * It asks for the password (twice when locking). For scripts, set POCKET_PASSWORD instead.
 * The password itself is written nowhere. `private/` is git-ignored: never commit it.
 *
 * How the lock works (js/lock.js does the same in the browser):
 *   key   = PBKDF2-SHA256(password, random 16-byte salt, 600,000 rounds) → 32 bytes
 *   check = SHA-256("pocket-check" + key), so a wrong password is caught before decrypting
 *   box   = AES-256-GCM(content, key, fresh 12-byte iv, additional data "pocket-locked-v1")
 * The locked file holds salt, rounds, check, iv and ciphertext. Without the password it
 * reads as nothing; the lock is as strong as the password.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const readline = require("readline");

const ROOT = path.join(__dirname, "..");
const ITER = 600000;
const AAD = Buffer.from("pocket-locked-v1");
const TARGETS = {
  starter: {
    plain: "private/starter.json",
    locked: "js/starter.locked.js",
    write(box) {
      return "/* Pocket's starter content, locked with the password (see js/lock.js and tools/lock.js).\n" +
        " * Made by `node tools/lock.js lock`. Do not edit by hand. */\n" +
        "var Pocket = globalThis.Pocket || (globalThis.Pocket = {});\n" +
        "Pocket.LOCKED_STARTER = " + JSON.stringify(box) + ";\n";
    },
    read(text) {
      const start = text.indexOf("{", text.indexOf("LOCKED_STARTER ="));
      return JSON.parse(text.slice(start, text.lastIndexOf("}") + 1));
    }
  },
  // The original brief Pocket was built from: who it's for, what it should do, and the starter content.
  brief: {
    plain: "private/brief.md",
    locked: "docs/brief.locked.json",
    json: false,
    write(box) { return JSON.stringify(box) + "\n"; },
    read(text) { return JSON.parse(text); }
  }
};

function normalize(pw) { return String(pw).trim().normalize("NFC"); }

function keyFor(pw, salt, iter) {
  const bits = crypto.pbkdf2Sync(normalize(pw), salt, iter, 32, "sha256");
  const check = crypto.createHash("sha256").update(Buffer.concat([Buffer.from("pocket-check"), bits])).digest();
  return { bits, check };
}

function lock(text, pw) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const { bits, check } = keyFor(pw, salt, ITER);
  const c = crypto.createCipheriv("aes-256-gcm", bits, iv);
  c.setAAD(AAD);
  const ct = Buffer.concat([c.update(Buffer.from(text, "utf8")), c.final(), c.getAuthTag()]);
  return {
    kind: "pocket-locked", v: 1,
    salt: salt.toString("base64"), iter: ITER, check: check.toString("base64"),
    iv: iv.toString("base64"), ct: ct.toString("base64")
  };
}

// Returns the content as text, or null if the password is wrong.
function unlock(box, pw) {
  const { bits, check } = keyFor(pw, Buffer.from(box.salt, "base64"), box.iter);
  if (!crypto.timingSafeEqual(check, Buffer.from(box.check, "base64"))) return null;
  const all = Buffer.from(box.ct, "base64");
  const d = crypto.createDecipheriv("aes-256-gcm", bits, Buffer.from(box.iv, "base64"));
  d.setAAD(AAD);
  d.setAuthTag(all.subarray(all.length - 16));
  return Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]).toString("utf8");
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) process.stdout.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer); });
  });
}

async function password(twice) {
  if (process.env.POCKET_PASSWORD) return process.env.POCKET_PASSWORD;
  const pw = await ask("Password: ");
  if (twice && pw !== await ask("Again: ")) { console.error("The two didn't match. Nothing was changed."); process.exit(1); }
  if (twice && normalize(pw).length < 8) { console.error("Use at least 8 characters. Nothing was changed."); process.exit(1); }
  return pw;
}

async function main() {
  const [cmd, which = "starter"] = process.argv.slice(2);
  const t = TARGETS[which];
  if (!t || (cmd !== "lock" && cmd !== "unlock")) {
    console.log("Usage: node tools/lock.js lock|unlock [starter|brief]");
    process.exit(1);
  }
  const plainPath = path.join(ROOT, t.plain), lockedPath = path.join(ROOT, t.locked);
  if (cmd === "lock") {
    const text = fs.readFileSync(plainPath, "utf8");
    if (t.json !== false) JSON.parse(text); // must be valid JSON before it's locked
    const box = lock(text, await password(true));
    fs.mkdirSync(path.dirname(lockedPath), { recursive: true });
    fs.writeFileSync(lockedPath, t.write(box));
    console.log("Locked " + t.plain + " → " + t.locked);
  } else {
    const box = t.read(fs.readFileSync(lockedPath, "utf8"));
    const text = unlock(box, await password(false));
    if (text == null) { console.error("Wrong password. Nothing was changed."); process.exit(1); }
    fs.mkdirSync(path.dirname(plainPath), { recursive: true });
    fs.writeFileSync(plainPath, text);
    console.log("Unlocked " + t.locked + " → " + t.plain + " (git-ignored; don't commit it)");
  }
}

if (require.main === module) main();
module.exports = { lock, unlock, TARGETS };
