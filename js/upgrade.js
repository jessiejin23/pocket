/* Version 2 gave the starter content new wording for its focuses (and took
 * names out of two strengths), and version 4 a corrected Perspective
 * breakdown. Data saved before then still has the old starter wording
 * wherever you hadn't changed it, and this swaps it for the new wording, once.
 *
 * The new wording is personal, so it isn't here in plain text. Each new text
 * in js/upgrade.locked.js is encrypted with a key made from the OLD text it
 * replaces (PBKDF2-SHA256 → AES-256-GCM). Only a browser that still has the
 * old text, word for word, can make the key; text you edited never matches,
 * so it's left as it is.
 *
 * The migrations to versions 2 and 4 (store.js) leave the old wording in
 * data.upgradeCheck; this runs as soon as the app sees it, then removes it.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.upgrade = (function () {
  var AAD = "pocket-upgrade-v2";
  var running = false;

  function b64d(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  function available() { return !!(globalThis.crypto && crypto.subtle && globalThis.TextEncoder); }

  // The new fields for one check entry ({ kind, id, text }), or null.
  function newFields(entry, boxes) {
    var box = (boxes || []).filter(function (b) { return b.kind === entry.kind && b.id === entry.id; })[0];
    if (!box) return Promise.resolve(null);
    var te = new TextEncoder();
    return crypto.subtle.importKey("raw", te.encode(entry.kind + "\n" + entry.text), "PBKDF2", false, ["deriveKey"])
      .then(function (base) {
        return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64d(box.salt), iterations: box.iter },
          base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      })
      .then(function (key) {
        return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(box.iv), additionalData: te.encode(AAD) }, key, b64d(box.ct));
      })
      .then(function (plain) { return JSON.parse(new TextDecoder().decode(plain)); },
        function () { return null; });   // the old text was changed: nothing to swap
  }

  // Resolves to the swaps to make: [{ kind, id, fields }].
  function swaps(check, boxes) {
    return Promise.all((check || []).map(function (entry) {
      return newFields(entry, boxes).then(function (fields) { return fields ? { kind: entry.kind, id: entry.id, fields: fields } : null; });
    })).then(function (list) { return list.filter(Boolean); });
  }

  function applySwaps(data, list) {
    var lists = { focus: data.focuses || [], strength: data.strengths || [] };
    (list || []).forEach(function (s) {
      var item = s.kind === "perspective" ? data.perspective
        : (lists[s.kind] || []).filter(function (x) { return x.id === s.id; })[0];
      if (item) Object.keys(s.fields).forEach(function (k) { item[k] = s.fields[k]; });
    });
    delete data.upgradeCheck;
  }

  // Called on every redraw; does something only once, when data.upgradeCheck is there.
  function maybeRun() {
    var S = Pocket.store, data = S.get();
    if (!data || !data.upgradeCheck || running) return;
    running = true;
    var boxes = (Pocket.UPGRADE_V2 || []).concat(Pocket.UPGRADE_V4 || []);
    var work = available() ? swaps(data.upgradeCheck, boxes) : Promise.resolve([]);
    work.catch(function () { return []; }).then(function (list) {
      running = false;
      S.change(function (d) { applySwaps(d, list); });
    });
  }

  return { maybeRun: maybeRun, swaps: swaps, applySwaps: applySwaps };
})();
