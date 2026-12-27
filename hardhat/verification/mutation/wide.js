const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { promisify } = require("node:util")
const exec = promisify(require("node:child_process").execFile)

async function trial(tree, edit) {
  const env = { ...process.env, HARDHAT_NETWORK: "hardhat", NEXTGEN_DEEP: "false", REPORT_GAS: "false",
    HARDHAT_CONFIG: path.resolve(tree === "root" ? "hardhat.root.config.js" : "hardhat.config.js") }
  const { stdout } = await exec(process.execPath, [require.resolve("./wide-trial"), JSON.stringify(edit)],
    { env, timeout: 240000 })
  return JSON.parse(stdout.trim().split("\n").at(-1))
}

async function cases(tree) {
  process.env.HARDHAT_CONFIG = path.resolve(tree === "root" ? "hardhat.root.config.js" : "hardhat.config.js")
  const all = await require("./trial").boundaries(require("./operators"))
  const different = new Set()
  for (const file of new Set(all.map(e => e.file))) {
    const read = prefix => fs.readFileSync(path.join(prefix, "smart-contracts", file), "utf8").replaceAll("\r\n", "\n")
    if (read(".") !== read("..")) different.add(file)
  }
  const selected = all.filter(e => tree === "hardhat" || different.has(e.file))
  assert.equal(selected.length, new Set(selected.map(e => e.id)).size)
  return selected
}

function classify(data, original) {
  if (["unchanged", "out-of-bounds"].includes(data.result)) return data
  const { passed, failed, fingerprint, runtimeBytes } = data
  assert(fingerprint && runtimeBytes > 0)
  assert(passed.every(title => original.includes(title)))
  if (failed.length === 0) {
    assert.deepEqual([...passed].sort(), [...original].sort())
    return { fingerprint, runtimeBytes, result: "survived" }
  }
  const [failure] = failed
  assert(failed.length === 1 && original.includes(failure.title) && failure.type === "test")
  assert(["revert", "assertion"].includes(failure.result), failure.message)
  return { fingerprint, runtimeBytes, ...failure }
}

function checkBaseline(tree, titles) {
  const { parseRules, compare } = require("../../scripts/rules")
  const rules = parseRules(fs.readFileSync(path.resolve(__dirname, "../../../docs/spec/rules.md"), "utf8"))
  compare(rules, tree === "root" ? "Root" : "Hardhat", titles, false)
}

async function main() {
  const [tree, output, shard = "0", size = "1"] = process.argv.slice(2)
  assert(["hardhat", "root"].includes(tree))
  const workers = Number(process.env.MUTATION_WORKERS || 2)
  assert(Number.isInteger(workers) && workers >= 1 && workers <= 40)
  const all = await cases(tree)
  const review = shard === "review" && require("./review")(tree, all, require("./baseline-" + tree + ".json"))
  if (review) assert.equal(process.argv.length, 5, "Run the review without sharding")
  else assert(Number.isInteger(+size) && Number.isInteger(+shard) && +shard >= 0 && +shard < +size)
  const queue = review ? review.selected : all.filter((_, i) => i % +size === +shard)
  assert(queue.length > 0)
  fs.mkdirSync(output, { recursive: true })
  const save = (id, record) => fs.writeFileSync(path.join(output, id + ".json"), JSON.stringify(record) + "\n", { flag: "wx" })
  const baseline = await trial(tree, null)
  assert.deepEqual(baseline.failed, [])
  checkBaseline(tree, baseline.passed)
  save("baseline", baseline.passed)
  console.log(tree, queue.length, "edits,", baseline.passed.length, "baseline checks")
  let invalid = 0
  async function worker() {
    while (queue.length && !(review && invalid)) {
      const edit = queue.shift()
      let outcome
      try {
        outcome = classify(await trial(tree, edit), baseline.passed)
        if (review) review.check(edit.id, outcome)
      } catch (e) {
        invalid++
        console.error(edit.id, e.message.slice(0, 1200))
        outcome = { result: "invalid" }
      }
      save(edit.id, { edit, ...outcome })
      console.log(edit.id, outcome.result)
    }
  }
  await Promise.all(Array.from({ length: workers }, worker))
  assert.equal(invalid, 0, "Review invalid trials")
}

if (require.main === module) main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
module.exports = { classify, cases, trial, checkBaseline }
