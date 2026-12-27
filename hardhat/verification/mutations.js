const assert = require("node:assert/strict")
const { isDeepStrictEqual } = require("node:util")
const { artifacts } = require("hardhat")
const solc = require("solc-0.8.19")
const { payout, expected } = require("../test/fixtures/payout")
const { mutations, vectors } = require("./payout.json")

// Independent controls in addition to the three proposed source edits.
const controls = [
  ["royalties * _teamperc1 / 100", "royalties / 100 * _teamperc1"],
  ["add3Percentage / 100;", "add3Percentage / 1000;"],
  ["_teamperc2 / 100;", "_teamperc2 / 101;"],
].map(([from, to]) => ({ from, to }))

const file = "smart-contracts/MinterContract.sol"
const name = "NextGenMinterContract"

async function compile(edit) {
  const info = await artifacts.getBuildInfo(file + ":" + name)
  const input = structuredClone(info.input)
  const source = input.sources[file]
  if (edit) {
    const parts = source.content.split(edit.from)
    assert.equal(parts.length, 2, "Expected one mutation location for " + edit.from)
    source.content = parts.join(edit.to)
  }
  input.settings.outputSelection = { [file]: { [name]: ["abi", "evm.bytecode.object"] } }
  const result = JSON.parse(solc.compile(JSON.stringify(input)))
  assert.deepEqual((result.errors || []).filter(e => e.severity === "error"), [])
  return result.contracts[file][name]
}

describe("Payout mutation controls", function () {
  this.timeout(180000)
  it("passes the original and distinguishes every edited build", async function () {
    const original = await compile()
    const artifact = await artifacts.readArtifact(name)
    assert.equal("0x" + original.evm.bytecode.object, artifact.bytecode)
    for (const vector of vectors) assert.deepEqual(await payout(vector, original), expected(vector))
    assert.equal(mutations.length, 3)
    const edits = [...mutations, ...controls]
    const seen = new Set([original.evm.bytecode.object])
    for (const edit of edits) {
      const build = await compile(edit)
      assert(!seen.has(build.evm.bytecode.object), "Duplicate mutation")
      seen.add(build.evm.bytecode.object)
      const detected = []
      for (const vector of vectors) {
        const actual = await payout(vector, build)
        if (!isDeepStrictEqual(actual, expected(vector))) detected.push(vector.amount)
      }
      assert(detected.length, "Surviving mutation " + edit.to)
      console.log("Detected", edit.to, "at", detected.join(", "))
    }
  })
})
