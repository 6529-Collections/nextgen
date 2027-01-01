const { test } = require("node:test")
const assert = require("node:assert/strict")
const { checkLinks, checkSuites, differences } = require("./docs")
const { parseRules, compare } = require("./rules")
const { matrix } = require("./permissions")
const { facts } = require("./facts")
const fs = require("node:fs")

test("rule checks use passing cases, preserve target differences and flag stale or duplicate rows", () => {
  const text = [
    "| ONE-01 | First | Both | `A test` |",
    "| TWO-02 | Second | Root | `B test` |",
    "| HIS-01 | Past | Historical | `C test` |",
    "| GAP-01 | Deferred | [Evidence](README.md) |",
  ].join("\n")
  const rules = parseRules(text)
  compare(rules, "Hardhat", ["A test"])
  compare(rules, "Root", ["B test", "A test"])
  compare(rules, "Historical", ["C test"])
  assert.throws(() => compare(rules, "Root", ["A test"]), /rule index/)
  assert.throws(() => compare(rules, "Hardhat", ["A test", "B test"]), /rule index/)
  assert.throws(() => parseRules(text.replace("TWO-02", "ONE-01")), /repeated rule/)
  assert.throws(() => parseRules(text.replace("`A test`", "")), /Missing test/)
})

test("role checks reject unknown modifiers and selectors absent from the ABI", () => {
  const fn = { nodeType: "FunctionDefinition", name: "owner", functionSelector: "8da5cb5b",
    modifiers: [{ modifierName: { name: "onlyOwner" } }] }
  const generate = () => matrix({ nodes: [fn] }, ["function owner() view returns (address)"])
  assert.match(generate()[0], /Registry owner/)
  fn.functionSelector = "aaaaaaaa"
  assert.throws(generate)
  fn.modifiers[0].modifierName.name = "NewGuard"
  assert.throws(generate, /Review modifier/)
})

test("pin, mint totals and match classes cannot drift from the catalogue", () => {
  const read = name => fs.readFileSync(require.resolve("../../" + name), "utf8")
  const intro = read("README.md")
  const mainnet = read("docs/mainnet.md")
  const data = require("../../docs/mainnet.json")
  facts(intro, mainnet, data)
  assert.throws(() => facts(intro.replace("/block/", "/blocks/"), mainnet, data))
  assert.throws(() => facts(intro, mainnet.replace(" issued in ", " minted in "), data))
  assert.throws(() => facts(intro, mainnet.replace("| Exact |", "| Different |"), data))
})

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

test("README collection count, artist signature and freeze flag match the catalogue", () => {
  const read = name => fs.readFileSync(require.resolve("../../" + name), "utf8").replaceAll("\r\n", "\n")
  const intro = read("README.md")
  const mainnet = read("docs/mainnet.md")
  const data = require("../../docs/mainnet.json")
  facts(intro, mainnet, data)
  for (const [before, after] of [
    ["held one collection", "held two collections"],
    ["artist had signed", "artist had not signed"],
    ["collection freeze flag was false", "collection freeze flag was true"],
  ]) {
    const changed = intro.replace(/\s+/g, " ")
    assert(changed.includes(before), "Missing README text: " + before)
    assert.throws(() => facts(changed.replace(before, after), mainnet, data), /Expected /)
  }
})
