const assert = require("node:assert/strict")

function classify(trial, expected, seen) {
  const { fingerprint, passed, failed } = trial
  assert(fingerprint && !seen.has(fingerprint), "Duplicate or missing executable")
  seen.add(fingerprint)
  assert.deepEqual([...passed, ...failed.map(item => item.title)].sort(), [...expected].sort())
  for (const failure of failed) {
    if (failure.name !== "AssertionError" || failure.type !== "test") {
      throw new Error(failure.name + ": " + failure.message)
    }
  }
  return failed.length ? "detected" : "survived"
}

function inventory(cases, floors) {
  const totals = {}
  assert.equal(new Set(cases.map(e => e.id)).size, cases.length, "Duplicate mutation ID")
  for (const { file } of cases) totals[file] = (totals[file] || 0) + 1
  assert.deepEqual(totals, Object.fromEntries(Object.entries(floors).map(([file, row]) => [file, row.cases])),
    "Review changes to the per-file inventory")
}

function verify(report, policy) {
  const { counts, results } = report
  assert(Object.values(results).every(row => ["detected", "survived"].includes(row.result)), "Invalid trial")
  for (const [file, row] of Object.entries(policy.floors)) {
    assert(counts[file].detected >= row.minimum, "Below detection floor for " + file)
  }
  const survivors = Object.entries(results).filter(([, row]) => row.result === "survived")
  assert.deepEqual(Object.fromEntries(survivors.map(([id, row]) => [id, row.expression])), policy.survivors,
    "Review changed survivors and update the baseline")
}

module.exports = { classify, inventory, verify }
