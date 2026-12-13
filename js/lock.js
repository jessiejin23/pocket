/* The password lock, in the browser.
 *
 * The starter content (js/starter.locked.js) is encrypted with the password, so
 * the file reads as nothing without it. The password is not in this file or
 * anywhere in the site: the locked file holds a random salt and a check value,
 * and a password typed in is put through the same 600,000 rounds of
 * PBKDF2-SHA256. If its check matches, its key opens the content (AES-256-GCM).
 * tools/lock.js does the same in Node, and is what locks the content.
 *
 * What this can't do: the site's code is public, so anyone can skip the
 * password screen in their own browser. All that gets them is an empty Pocket:
 * the content stays encrypted. What you type is saved only in your own browser.
 */
var Pocket = globalThis.Pocket || (globalThis.Pocket = {});

Pocket.lock = (function () {
  var AAD = "pocket-locked-v1";
  var te = new TextEncoder(), td = new TextDecoder();

  function b64d(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function same(a, b) {
    if (a.length !== b.length) return false;
    var d = 0;
    for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i];
    return d === 0;
  }

  function available() {
    return !!(globalThis.crypto && crypto.subtle);
  }

  // Resolves to the unlocked content (parsed JSON), or null if the password is wrong.
  async function open(password, box) {
    var pw = te.encode(String(password).trim().normalize("NFC"));
    var base = await crypto.subtle.importKey("raw", pw, "PBKDF2", false, ["deriveBits"]);
    var bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: b64d(box.salt), iterations: box.iter }, base, 256));
    var tag = te.encode("pocket-check");
    var both = new Uint8Array(tag.length + bits.length);
    both.set(tag); both.set(bits, tag.length);
    var ok = same(new Uint8Array(await crypto.subtle.digest("SHA-256", both)), b64d(box.check));
    if (!ok) { bits.fill(0); return null; }
    var key = await crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]);
    bits.fill(0);
    var plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64d(box.iv), additionalData: te.encode(AAD) }, key, b64d(box.ct));
    return JSON.parse(td.decode(plain));
  }

  return { open: open, available: available };
})();
