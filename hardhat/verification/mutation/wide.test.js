const test = require("node:test")
const assert = require("node:assert/strict")
const generate = require("./operators")
const { classify } = require("./wide")
const { inventory, summarize, verify, checkInventory } = require("./report")

test("edits respect solc byte offsets and compact return syntax", () => {
  const source = "// π\r\nreturn(x > 1);"
  const start = Buffer.byteLength("// π\r\nreturn")
  const expression = {
    nodeType: "BinaryOperation", operator: ">", src: start + ":7:0",
    typeDescriptions: { typeString: "bool" },
    leftExpression: { src: (start + 1) + ":1:0" },
    rightExpression: { nodeType: "Literal", kind: "number", value: "1", src: (start + 5) + ":1:0" },
  }
  const edits = generate("A.sol", {
    nodeType: "FunctionDefinition", name: "read", body: { nodeType: "Return", expression },
  }, source)
  assert.deepEqual(edits.map(e => e.to), [" false", ">=", "<=", "2", "0"])
  for (const e of edits) {
    assert.equal(e.line, 2)
    assert.equal(Buffer.from(source).subarray(e.offset, e.offset + Buffer.byteLength(e.from)).toString(), e.from)
  }
  assert.equal(inventory(edits), inventory(edits.map(e => ({ ...e, offset: e.offset - 1 }))))
  assert.notEqual(inventory(edits), inventory(edits.slice(1)))
})

test("leave loop increments intact even inside unchecked blocks", () => {
  for (const code of ["++i;", "j--;", "-- j ;", "i ++;"]) {
    const body = { nodeType: "ExpressionStatement", src: "0:" + (code.length - 1) + ":0",
      expression: { nodeType: "UnaryOperation" } }
    assert.deepEqual(generate("A.sol", { nodeType: "FunctionDefinition", name: "f",
      body: { nodeType: "ForStatement", body: { nodeType: "UncheckedBlock", statements: [body] } } }, code), [])
  }
})

const tests = ["first", "second"]
const built = { fingerprint: "a".repeat(64), runtimeBytes: 123 }
const failure = { type: "test", result: "assertion", title: "second" }
test("only a recognized failure or a complete passing suite scores", () => {
  const run = (failed, passed = ["first"]) => classify({ ...built, passed, failed }, tests)
  assert.equal(run([failure]).result, "assertion")
  assert.equal(run([{ ...failure, result: "revert" }]).result, "revert")
  assert.equal(run([], Object.freeze([...tests].reverse())).result, "survived")
  assert.throws(() => run([]))
  assert.throws(() => run([{ ...failure, result: "error" }]))
  assert.throws(() => run([{ ...failure, type: "hook" }]))
  assert.throws(() => run([{ ...failure, title: "unknown" }]))
  assert.throws(() => run([failure, failure]))
  assert.throws(() => classify({ passed: tests, failed: [] }, tests))
})

function sample() {
  const edits = ["a", "b", "c", "d", "e"].map(id => ({ id, file: "A.sol", line: 1, from: "1", to: "2" }))
  const rows = [{ ...built, ...failure }, { ...built, ...failure },
    { result: "unchanged" }, { result: "out-of-bounds" },
    { result: "survived", fingerprint: "b".repeat(64), runtimeBytes: 24577 }]
  const entries = new Map(edits.map((edit, i) => [edit.id, { edit, ...rows[i] }]))
  return { entries, edits, report: () => summarize(edits, { entries, tests }) }
}

test("deduplicate by executable and reconcile every generated site", () => {
  const { edits, entries, report } = sample()
  const expected = report()
  checkInventory(edits, expected)
  assert.deepEqual(expected.excluded, { b: "a", c: "unchanged", d: "out-of-bounds" })
  assert.deepEqual(expected.files["A.sol"],
    { generated: 5, distinct: 2, assertion: 1, revert: 0, survived: 1, oversized: 1 })
  verify(report(), expected)
  assert.throws(() => checkInventory(edits, { ...expected, survivors: ["b"] }))
  assert.throws(() => checkInventory(edits.slice(1), expected))
  entries.get("b").result = "survived"
  assert.throws(report, /Inconsistent duplicate/)
  entries.get("b").result = "invalid"
  assert.throws(report, /Invalid trial/)
  entries.delete("b")
  assert.throws(report, /Incomplete/)
})

test("a new survivor fails even if the detection count stays constant", () => {
  const { report } = sample()
  const actual = report()
  actual.survivors = ["a"]
  assert.throws(() => verify(actual, report()), /survivors/)
})

test("the review requires the named assertion and preserves the equivalent set", () => {
  const review = require("./review")
  const baseline = require("./baseline-root.json")
  const ids = [...baseline.survivors,
    "MinterContract.airDropTokens.index.3", "MinterContract.getPrice.comparison.9",
    "MinterContract.mint.statement.0", "MinterContract.mint.number.1",
    "MinterContract.mint.number.5", "MinterContract.mint.statement.13",
    "MinterContract.burnOrSwapExternalToMint.statement.3", "MinterContract.burnOrSwapExternalToMint.number.2"]
  const edits = ids.map(id => ({ id }))
  const { check } = review("root", edits, baseline)
  check(ids[0], { result: "survived" })
  assert.throws(() => check(ids[0], { result: "assertion" }))
  const id = "MinterContract.getPrice.comparison.9"
  check(id, { result: "assertion", title: "Mint integration quotes a zero rate before the excluded supply arrives" })
  for (const result of ["survived", "assertion", "revert", "invalid"]) {
    assert.throws(() => check(id, { result, title: "other case" }))
  }
  assert.throws(() => review("root", edits.slice(1), baseline))
  assert.throws(() => review("root", edits, { survivors: [] }))
})
