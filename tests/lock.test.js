const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./load");
const tool = require("../tools/lock.js");
const P = load(["js/dates.js", "js/lock.js"]);

test("what the tool locks, the browser code opens; a wrong password opens nothing", async () => {
  const content = { hello: "A sample cue", n: [1, 2, 3], accents: "碎步 · é" };
  const box = tool.lock(JSON.stringify(content), "  correct horse  ");
  assert.equal(box.kind, "pocket-locked");
  assert.ok(!JSON.stringify(box).includes("sample cue"));
  assert.deepEqual(await P.lock.open("correct horse", box), content);   // spaces around are ignored
  assert.equal(await P.lock.open("wrong horse", box), null);
  assert.equal(tool.unlock(box, "correct horse"), JSON.stringify(content));
  assert.equal(tool.unlock(box, "nope"), null);
});

test("each lock uses a fresh salt and iv", () => {
  const a = tool.lock("{}", "same password"), b = tool.lock("{}", "same password");
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ct, b.ct);
});

test("a tampered box doesn't open", async () => {
  const box = tool.lock('{"a":1}', "pw-123456");
  const ct = Buffer.from(box.ct, "base64"); ct[0] ^= 1;
  await assert.rejects(P.lock.open("pw-123456", { ...box, ct: ct.toString("base64") }));
});

test("the tool reads back the starter file it writes", () => {
  const box = tool.lock('{"a":1}', "pw-123456");
  const text = tool.TARGETS.starter.write(box);
  assert.deepEqual(tool.TARGETS.starter.read(text), box);
  assert.deepEqual(tool.TARGETS.brief.read(tool.TARGETS.brief.write(box)), box);
});
