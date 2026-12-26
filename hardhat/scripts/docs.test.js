const { test } = require("node:test")
const assert = require("node:assert/strict")
const { checkLinks, checkSuites, differences } = require("./docs")

test("relative files resolve from the document and fenced examples are ignored", () => {
  checkLinks(__filename, "[package](../package.json)\n```text\n[example](absent.md)\n```")
  assert.throws(() => checkLinks(__filename, "[broken](absent.md)"), /broken link/)
  assert.throws(() => checkLinks(__filename, "[broken](../../README.md#missing-anchor)"), /missing heading/)
})

test("suite references are bidirectional and include the owning file", () => {
  const files = { "a.test.js": 'describe("Core", function () {})' }
  const map = "| [Core](../hardhat/test/a.test.js) | Ownership |"
  checkSuites(map, files)
  for (const stale of ["", map + "\n" + map, map.replace("a.test", "b.test"), map.replace("Core", "Mint")]) {
    assert.throws(() => checkSuites(stale, files), /Update the test map/)
  }
})

test("source comparison catches additions, removals and edits", () => {
  assert.deepEqual(differences({ a: "A", b: "B", c: "C" }, { b: "B", c: "D", d: "D" }), ["a", "c", "d"])
})
