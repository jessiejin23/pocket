// Tests for the one-time swap of untouched starter wording (js/upgrade.js).
// The sample texts here are made up.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const { load } = require("./load");
const P = load(["js/dates.js", "js/seed.js", "js/store.js", "js/upgrade.js"]);
const U = P.upgrade;

// Lock new fields with a key made from the old text, as the update did.
function box(kind, id, oldText, fields) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(Buffer.from(kind + "\n" + oldText), salt, 1000, 32, "sha256");
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from("pocket-upgrade-v2"));
  const ct = Buffer.concat([c.update(JSON.stringify(fields), "utf8"), c.final(), c.getAuthTag()]);
  return { kind, id, iter: 1000, salt: salt.toString("base64"), iv: iv.toString("base64"), ct: ct.toString("base64") };
}

test("untouched old wording is swapped for the new; edited wording is left alone", async () => {
  const oldA = JSON.stringify(["Arms", "Old why", "", "", []]);
  const oldB = JSON.stringify(["Turns", "Old why B", "", "", []]);
  const boxes = [
    box("focus", "a", oldA, { title: "Arms, new", why: "New why" }),
    box("focus", "b", oldB, { title: "Turns, new", why: "New why B" }),
    box("strength", "s", JSON.stringify(["Memory", "A name"]), { evidence: "" })
  ];
  const data = {
    focuses: [{ id: "a", title: "Arms", why: "Old why", archived: false }, { id: "b", title: "My turns", why: "Mine", archived: false }],
    strengths: [{ id: "s", title: "Memory", evidence: "A name" }],
    upgradeCheck: [
      { kind: "focus", id: "a", text: oldA },
      { kind: "focus", id: "b", text: JSON.stringify(["My turns", "Mine", "", "", []]) },   // edited by hand
      { kind: "strength", id: "s", text: JSON.stringify(["Memory", "A name"]) },
      { kind: "focus", id: "zzz", text: "no box for this one" }
    ]
  };
  const swaps = await U.swaps(data.upgradeCheck, boxes);
  assert.deepEqual(swaps.map((s) => s.kind + ":" + s.id), ["focus:a", "strength:s"]);
  U.applySwaps(data, swaps);
  assert.deepEqual(data.focuses[0], { id: "a", title: "Arms, new", why: "New why", archived: false });
  assert.deepEqual(data.focuses[1], { id: "b", title: "My turns", why: "Mine", archived: false });
  assert.equal(data.strengths[0].evidence, "");
  assert.equal(data.upgradeCheck, undefined);
});

test("an untouched Perspective breakdown is swapped for the corrected one", async () => {
  const oldText = "Dance ≈ 10 h\n- Some classes: ~10";
  const boxes = [box("perspective", "breakdown", oldText, { breakdown: "Dance ≈ 12 h\n- Some classes: ~12" })];
  const data = { focuses: [], strengths: [], perspective: { danceBaseline: 12, breakdown: oldText }, upgradeCheck: [{ kind: "perspective", id: "breakdown", text: oldText }] };
  U.applySwaps(data, await U.swaps(data.upgradeCheck, boxes));
  assert.equal(data.perspective.breakdown, "Dance ≈ 12 h\n- Some classes: ~12");
  assert.equal(data.perspective.danceBaseline, 12);
  // Any other text can't open the box, so it stays as it is.
  const other = { focuses: [], strengths: [], perspective: { breakdown: "Something else" }, upgradeCheck: [{ kind: "perspective", id: "breakdown", text: "Something else" }] };
  U.applySwaps(other, await U.swaps(other.upgradeCheck, boxes));
  assert.equal(other.perspective.breakdown, "Something else");
});
