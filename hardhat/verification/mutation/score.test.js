const assert = require("node:assert/strict")
const test = require("node:test")
const { classify, inventory, verify } = require("./score")
const clockCases = require("./clock")

const failure = { title: "a", name: "AssertionError", type: "test" }
const trial = { fingerprint: "one", passed: [], failed: [failure] }
const floors = { "A.sol": { cases: 2, minimum: 1 } }

test("only an assertion in the selected test counts", () => {
  const seen = new Set()
  assert.equal(classify(trial, ["a"], seen), "detected")
  assert.throws(() => classify(trial, ["a"], seen), /Duplicate/)
  assert.throws(() => classify(trial, ["b"], new Set()))
  assert.throws(() => classify({ ...trial, failed: [] }, ["a"], new Set()))
  for (const change of [{ name: "Error" }, { type: "hook" }]) {
    assert.throws(() => classify({ ...trial, failed: [{ ...failure, ...change }] }, ["a"], new Set()))
  }
  assert.equal(classify({ ...trial, passed: ["a"], failed: [] }, ["a"], new Set()), "survived")
})

test("enforce file counts and unique IDs", () => {
  const a = { file: "A.sol", id: "a" }
  inventory([a, { ...a, id: "b" }], floors)
  assert.throws(() => inventory([a], floors))
  assert.throws(() => inventory([a, a], floors))
  assert.throws(() => inventory([a, { file: "B.sol", id: "b" }], floors))
})

test("a new survivor cannot replace an old one at the same score", () => {
  const policy = { floors, survivors: { b: "b" } }
  const counts = { "A.sol": { detected: 1 } }
  const a = { result: "detected" }
  const b = { result: "survived", expression: "b" }
  verify({ counts, results: { a, b } }, policy)
  assert.throws(() => verify({ counts, results: { a: b, b: a } }, policy))
  assert.throws(() => verify({ counts, results: { a: { result: "invalid" }, b } }, policy))
  counts["A.sol"].detected = 0
  assert.throws(() => verify({ counts, results: { a, b } }, policy))
})

test("clock edits use byte offsets from solc", () => {
  const prefix = "// π\r\n"
  const start = Buffer.byteLength(prefix)
  const text = "block.timestamp < end"
  const ast = { nodeType: "FunctionDefinition", name: "mint", body: {
    nodeType: "BinaryOperation", operator: "<", src: start + ":21:0",
    leftExpression: { src: start + ":15:0" }, rightExpression: { src: (start + 18) + ":3:0" },
  } }
  const edits = clockCases("A.sol", ast, prefix + text)
  assert.equal(edits.length, 1)
  assert.equal(edits[0].offset, start + 16)
  assert.equal(edits[0].to, "<=")
})
