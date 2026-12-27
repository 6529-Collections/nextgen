// Prioritize the closest tests. Run to first failure or suite completion.
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const hre = require("hardhat")
const { instrument } = require("./trial")

function priority({ file, method }) {
  if (file === "NFTdelegation.sol") return ["delegation", "registry-boundaries"]
  if (file === "NextGenAuctions.sol") return ["settlement", "settlement-boundaries"]
  if (file === "MinterContract.sol") {
    if (/burn|swap|airdrop/i.test(method)) return ["exchange-boundaries", "core", "mint"]
    if (/auction/i.test(method)) return ["settlement", "settlement-boundaries"]
    if (/primary|royalt|payment|withdraw|payout/i.test(method)) return ["payout", "settlement-boundaries", "settlement"]
    return ["mint", "price-boundaries", "configuration"]
  }
  if (/Random/.test(file)) return ["providers", "render-boundaries", "configuration", "core"]
  if (file === "DependencyRegistry.sol") return ["render-boundaries", "configuration", "core"]
  return ["core", "collection-boundaries", "configuration"]
}

async function run(edit) {
  assert.equal(hre.network.name, "hardhat")
  let deployed
  if (edit) {
    assert(!require("./operators").counterStep(edit.from), "Refuse a loop step deletion")
    try {
      deployed = await instrument(edit)
    } catch (error) {
      if (error.code === "UNCHANGED") return { result: "unchanged" }
      if (error.code === "3383") return { result: "out-of-bounds" }
      throw error
    }
  }
  const favorites = edit ? priority(edit).map(name => name + ".test.js") : []
  // Preserve the original test order within each group, including the
  // supplemental tests added to distinguish the original survivors.
  const later = new Set(["metadata", "delegated-exchanges", "mint-timing", "one-wei", "providers", "grants", "readbacks", "survivors"]
    .map(name => name + ".test.js"))
  const files = fs.readdirSync(hre.config.paths.tests).filter(name => name.endsWith(".test.js")).sort()
    .sort((a, b) => Number(later.has(a)) - Number(later.has(b)))
  const order = [...new Set([...favorites, ...files])].map(name => path.join(hre.config.paths.tests, name))
  const passed = []
  const failed = []
  hre.config.mocha.reporter = class {
    constructor(runner) {
      runner.on("pass", test => passed.push(test.fullTitle()))
      runner.on("fail", (test, error) => {
        const revert = Array.isArray(error.stackTrace) && error.stackTrace.length > 0 &&
          /^(VM Exception while processing transaction: reverted|Transaction reverted)/.test(error.message)
        failed.push({ title: test.fullTitle(), type: test.type,
          result: error.name === "AssertionError" ? "assertion" : revert ? "revert" : "error",
          message: error.message.slice(0, 200) })
      })
    }
  }
  const failures = await hre.run("test", { noCompile: true, bail: true, testFiles: order })
  assert.equal(failures, failed.length)
  assert(failures <= 1)
  const build = deployed && deployed()
  process.exitCode = 0
  return { ...build, passed, failed }
}

run(JSON.parse(process.argv[2])).then(report => console.log(JSON.stringify(report))).catch(error => {
  console.error(error)
  process.exitCode = 1
})
