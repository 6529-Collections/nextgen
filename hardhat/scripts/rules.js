const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")

function parseRules(text) {
  const rules = []
  const seen = new Set()
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("| ") || /^\| (Rule |Gap |--- )/.test(line)) continue
    const [id, description, scope, cases, ...extra] = line.slice(2, -2).split(" | ")
    assert(/^[A-Z]{3}-\d{2}$/.test(id) && !seen.has(id), "Invalid or repeated rule " + id)
    seen.add(id)
    assert(description && scope && !extra.length, "Incomplete row " + id)
    if (id.startsWith("GAP-")) {
      assert(!cases && scope.includes("]("), "Give an evidence link for " + id)
      continue
    }
    assert(["Both", "Hardhat", "Root", "Historical"].includes(scope), "Invalid target for " + id)
    assert(/^`[^`]+`(?:<br>`[^`]+`)*$/.test(cases), "Missing test for " + id)
    rules.push({ id, scope, titles: cases.split("<br>").map(item => item.slice(1, -1)) })
  }
  assert(rules.length && seen.size > rules.length, "Keep rules and open questions explicit")
  return rules
}

function compare(rules, target, passed, deep) {
  const titles = []
  for (const { scope, titles: tests, id } of rules) {
    if (scope !== target && !(scope === "Both" && target !== "Historical")) continue
    titles.push(...tests)
    if (id === "LED-01" && deep) {
      for (let seed = 6532; seed <= 6544; seed++) {
        titles.push("Ledger invariants matches the independent model for seed " + seed)
      }
    }
  }
  assert(titles.length > 0 && new Set(titles).size === titles.length, "Missing or duplicate " + target + " cases")
  assert.deepEqual([...passed].sort(), titles.sort(), "Update the rule index in docs/spec/rules.md for " + target)
}

// Only full validation enforces the index. Collect results separately
// from the reporter, which the optional gas plugin can replace.
async function runRules({ historical }, hre) {
  const rules = parseRules(fs.readFileSync(path.resolve(__dirname, "../../docs/spec/rules.md"), "utf8"))
  const root = hre.config.paths.sources === path.resolve(__dirname, "../../smart-contracts")
  const target = historical ? "Historical" : root ? "Root" : "Hardhat"
  const passed = []
  const hooks = hre.config.mocha.rootHooks || {}
  hre.config.mocha.rootHooks = {
    ...hooks,
    afterEach: [].concat(hooks.afterEach || [], function recordResult() {
      const test = this.currentTest
      if (test.state === "passed") passed.push(test.fullTitle())
    }),
  }
  const testFiles = historical ? ["historical/minter.test.js"] : []
  const failures = await hre.run("test", { testFiles })
  assert.equal(failures, 0, "Fix failing tests before comparing the rule index")
  compare(rules, target, passed, process.env.NEXTGEN_DEEP === "true")
  if (historical) {
    const ids = new Set(rules.filter(r => r.scope === "Historical").map(r => r.id))
    for (let n = 1; n <= 9; n++) assert(ids.has("HIS-0" + n), "Missing historical rule " + n)
    assert(passed.length >= 9, "Historical behavior floor")
  }
  console.log(target, passed.length, "passing cases match the rule index.")
}

module.exports = { compare, parseRules, runRules }
