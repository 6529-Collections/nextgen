const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { promisify } = require("node:util")
const exec = promisify(require("node:child_process").execFile)
const edits = require("./cases.json")
const tree = process.argv[2]
assert(["root", "hardhat"].includes(tree))
const { classify, inventory, verify } = require("./score")
const policy = require("./floors.json")[tree]
const workers = Number(process.env.MUTATION_WORKERS || 2)
assert(Number.isInteger(workers) && workers >= 1 && workers <= 8)

async function child(id) {
  const env = { ...process.env, HARDHAT_NETWORK: "hardhat", NEXTGEN_DEEP: "false", REPORT_GAS: "false",
    HARDHAT_CONFIG: path.resolve(tree === "root" ? "hardhat.root.config.js" : "hardhat.config.js") }
  const { stdout } = await exec(process.execPath, [require.resolve("./trial"), id], { env, timeout: 120000 })
  return JSON.parse(stdout.trim().split("\n").at(-1))
}

async function campaign() {
  const original = await child("original")
  assert.deepEqual(original.failed, [])
  assert(original.passed.length)
  const cases = edits.filter(edit => !edit.tree || edit.tree === tree).concat(original.generated)
  inventory(cases, policy.floors)
  const queue = [...cases]
  const seen = new Set()
  const results = {}
  async function worker() {
    while (queue.length) {
      const edit = queue.shift()
      const { id, file, grep } = edit
      try {
        const matches = original.passed.filter(title => title.includes(grep))
        assert.equal(matches.length, 1, "Expected one baseline case")
        const trial = await child(JSON.stringify(edit))
        const { fingerprint, runtimeBytes } = trial
        const result = classify(trial, matches, seen)
        if (result === "survived") {
          const full = await child(JSON.stringify({ ...edit, full: true }))
          assert.equal(full.fingerprint, fingerprint)
          assert.equal(classify(full, original.passed, new Set()), "survived",
            "The full suite detected this edit. Select the detecting test.")
        }
        results[id] = { file, title: matches[0], fingerprint, runtimeBytes, result,
          expression: edit.expression ?? edit.from, assertion: trial.failed[0]?.message }
        console.log(id, result, runtimeBytes)
      } catch (error) {
        results[id] = { file, result: "invalid" }
        console.error(id, "invalid:", error.message.slice(0, 460))
      }
    }
  }
  await Promise.all(Array.from({ length: workers }, worker))
  const counts = {}
  for (const { id, file } of cases) {
    const row = counts[file] ||= { cases: 0, detected: 0 }
    row.cases++
    if (results[id].result === "detected") row.detected++
  }
  console.table(counts)
  const report = { tree, baseline: original.passed.length, counts,
    results: Object.fromEntries(cases.map(({ id }) => [id, results[id]])) }
  fs.writeFileSync("mutation-" + tree + ".json", JSON.stringify(report, null, 2) + "\n")
  verify(report, policy)
}

campaign().catch(error => {
  console.error(error)
  process.exitCode = 1
})
