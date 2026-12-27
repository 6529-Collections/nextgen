// Recompute the inventory from build info and account for every trial exactly once.
const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")
const fs = require("node:fs")
const path = require("node:path")
const { cases, checkBaseline } = require("./wide")

const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex")

function inventory(edits) {
  // Byte offsets can differ between Windows and Linux. Keep the source line,
  // operation and ordinal, and normalize embedded newlines in statements.
  return digest(edits.map(({ id, line, from, to }) =>
    [id, line, from.replaceAll("\r\n", "\n"), to.replaceAll("\r\n", "\n")]))
}

function readReports(folders) {
  const entries = new Map()
  let tests
  for (const folder of folders) {
    const load = name => JSON.parse(fs.readFileSync(path.join(folder, name)))
    const baseline = load("baseline.json")
    assert(baseline.length && new Set(baseline).size === baseline.length)
    if (tests) assert.deepEqual(baseline, tests, "Inconsistent shard baselines")
    tests = baseline
    for (const file of fs.readdirSync(folder)) {
      if (file === "baseline.json") continue
      const row = load(file)
      assert.equal(file, row.edit.id + ".json")
      assert(!entries.has(row.edit.id), "Duplicate trial " + row.edit.id)
      entries.set(row.edit.id, row)
    }
  }
  return { entries, tests }
}

function summarize(edits, { entries, tests }) {
  assert.equal(entries.size, edits.length, "Incomplete or extra trials")
  const files = {}
  const seen = new Map()
  const excluded = {}
  const survivors = []
  for (const edit of edits) {
    const { id, file } = edit
    const trial = entries.get(id)
    assert(trial, "Missing " + id)
    assert.deepEqual(trial.edit, edit)
    const row = files[file] ||= { generated: 0, distinct: 0, assertion: 0, revert: 0, survived: 0, oversized: 0 }
    row.generated++
    const { result, fingerprint, runtimeBytes } = trial
    if (["out-of-bounds", "unchanged"].includes(result)) {
      excluded[id] = result
      continue
    }
    assert(["assertion", "revert", "survived"].includes(result), "Invalid trial " + id)
    assert(/^[0-9a-f]{64}$/.test(fingerprint) && Number.isInteger(runtimeBytes) && runtimeBytes > 0)
    if (result !== "survived") assert(tests.includes(trial.title) && trial.type === "test")
    if (seen.has(fingerprint)) {
      const first = seen.get(fingerprint)
      assert.equal(first.survived, result === "survived", "Inconsistent duplicate " + id)
      excluded[id] = first.id
      continue
    }
    seen.set(fingerprint, { id, survived: result === "survived" })
    row.distinct++
    row[result]++
    if (runtimeBytes > 24576) row.oversized++
    if (result === "survived") survivors.push(id)
  }
  const executables = digest([...seen.keys()])
  return { inventory: inventory(edits), executables, files, excluded, survivors }
}

function checkInventory(edits, expected) {
  assert.equal(inventory(edits), expected.inventory, "Changed mutation inventory")
  assert(/^[0-9a-f]{64}$/.test(expected.executables))
  const remaining = new Set(expected.survivors)
  const excluded = new Set(Object.keys(expected.excluded))
  const included = new Set()
  const counts = {}
  for (const { id, file } of edits) {
    const row = counts[file] ||= { generated: 0, distinct: 0, survived: 0 }
    row.generated++
    if (excluded.delete(id)) {
      const reason = expected.excluded[id]
      assert(["out-of-bounds", "unchanged"].includes(reason) || included.has(reason), "Unknown exclusion " + id)
      continue
    }
    included.add(id)
    row.distinct++
    if (remaining.delete(id)) row.survived++
  }
  assert.equal(excluded.size + remaining.size, 0, "Unmatched IDs")
  assert.equal(new Set(expected.survivors).size, expected.survivors.length)
  assert.deepEqual(Object.keys(counts), Object.keys(expected.files))
  for (const [file, { generated, distinct, survived, assertion, revert, oversized }] of Object.entries(expected.files)) {
    assert.deepEqual({ generated, distinct, survived }, counts[file])
    assert([assertion, revert, oversized].every(n => Number.isInteger(n) && n >= 0))
    assert(distinct && oversized <= distinct && assertion + revert + survived === distinct, file)
  }
}

function verify(actual, expected) {
  for (const field of ["inventory", "executables", "excluded", "survivors"]) {
    assert.deepEqual(actual[field], expected[field], "Review " + field + " drift")
  }
  assert.deepEqual(Object.keys(actual.files), Object.keys(expected.files))
  for (const [file, floor] of Object.entries(expected.files)) {
    const row = actual.files[file]
    assert.equal(row.distinct, floor.distinct)
    assert.equal(row.oversized, floor.oversized)
    // A different first failure may be a VM revert instead of an assertion.
    assert(row.assertion + row.revert >= floor.assertion + floor.revert, file + " lost detections")
  }
}

async function main() {
  const [tree, mode, ...folders] = process.argv.slice(2)
  assert(["hardhat", "root"].includes(tree))
  assert(["check", "record", "inventory"].includes(mode))
  const edits = await cases(tree)
  const file = path.join(__dirname, "baseline-" + tree + ".json")
  const expected = mode !== "record" && JSON.parse(fs.readFileSync(file))
  if (mode === "inventory") {
    checkInventory(edits, expected)
    require("./review")(tree, edits, expected)
    console.log(tree, edits.length, "source edits match the inventory")
    return
  }
  assert(folders.length, "Pass the directory for each shard")
  const trials = readReports(folders)
  checkBaseline(tree, trials.tests)
  const report = summarize(edits, trials)
  checkInventory(edits, report)
  if (expected) checkInventory(edits, expected)
  console.table(report.files)
  if (mode === "record") fs.writeFileSync(file, JSON.stringify(report, null, 2) + "\n")
  else verify(report, expected)
}

if (require.main === module) main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
module.exports = { inventory, readReports, summarize, verify, checkInventory }
