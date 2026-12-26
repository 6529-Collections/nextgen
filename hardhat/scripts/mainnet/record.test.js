const assert = require("node:assert/strict")
const { test } = require("node:test")
const { id, ZeroHash, toBeHex } = require("ethers")
const { reconcile } = require("./catalogue")
const { match } = require("./contracts")

test("only the recognized Solidity trailer can differ in a metadata match", () => {
  const code = (body, byte) => "0x" + body + "a2646970667358221220" + byte.repeat(32) + "64736f6c63430008130033"
  const original = code("6101", "01")
  assert.equal(match(original, original), "exact")
  assert.equal(match(original, code("6101", "02")), "metadata-only difference")
  assert.equal(match(original, code("6102", "01")), "different")
  assert.throws(() => match(original, original + "00"), /Unexpected Solidity metadata/)
})

const creation = { topics: [id("CollectionCreated(uint256)"), toBeHex(1, 32)] }
const transfer = id("Transfer(address,address,uint256)")
const token = toBeHex(10000000000n, 32)
const owner = toBeHex(42, 32)
const mint = { topics: [transfer, ZeroHash, owner, token] }
const burn = { topics: [transfer, owner, ZeroHash, token] }
const rows = [{ issued: 1, burned: 1, outstanding: 0, cap: 2 }]

test("reconciles an issued and burned ID without recycling it", () => {
  const logs = [creation, mint, burn]
  assert.equal(reconcile(logs, rows, 0)[0].burns.size, 1)
  assert.throws(() => reconcile([...logs, mint], rows, 0), /repeated token/)
  assert.throws(() => reconcile([...logs, burn], rows, 0), /Invalid burn/)
  assert.throws(() => reconcile(logs, rows, 1), /supply mismatch/)
})

test("incomplete or out-of-order history cannot pass a supply check", () => {
  assert.throws(() => reconcile([creation], rows, 0), /Incomplete mint/)
  assert.throws(() => reconcile([creation, mint], rows, 0), /Incomplete burn/)
  assert.throws(() => reconcile([mint, creation], rows, 0), /Missing creation/)
  assert.throws(() => reconcile([creation, burn, mint], rows, 0), /Invalid burn/)
})
