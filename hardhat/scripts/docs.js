const fs = require("node:fs")
const path = require("node:path")
const assert = require("node:assert/strict")

const root = path.resolve(__dirname, "../..")
const read = file => fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n")

function checkLinks(file, text) {
  const prose = text.replace(/^```[^\n]*\n[\s\S]*?^```/gm, "")
  for (const [, url] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:)/.test(url)) continue
    const [relative, anchor] = decodeURIComponent(url).split("#")
    const target = relative ? path.resolve(path.dirname(file), relative) : file
    assert(fs.existsSync(target), file + " has a broken link to " + url)
    if (anchor) {
      const headings = [...read(target).matchAll(/^#+ (.+)$/gm)]
        .map(m => m[1].toLowerCase().replace(/[^\w -]/g, "").replaceAll(" ", "-"))
      assert(headings.includes(anchor), file + " has a missing heading at " + url)
    }
  }
}

function checkSuites(map, files) {
  const documented = [...map.matchAll(/^\| \[([^\]]+)\]\(\.\.\/hardhat\/test\/([\w.-]+)\) \|/gm)]
    .map(([, title, file]) => file + " / " + title)
  const suites = []
  for (const [name, text] of Object.entries(files)) {
    const names = [...text.matchAll(/^describe\("([^"]+)"/gm)]
    assert(names.length, name + " needs a named top-level suite")
    for (const [, title] of names) suites.push(name + " / " + title)
  }
  assert(suites.length > 0, "No suites discovered")
  assert.deepEqual(documented.sort(), suites.sort(), "Update the test map in docs/testing.md")
}

function differences(left, right) {
  const files = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...files].filter(file => left[file] !== right[file]).sort()
}

function sources(directory, extension) {
  return Object.fromEntries(fs.readdirSync(directory).filter(file => file.endsWith(extension))
    .map(file => [file, read(path.join(directory, file))]))
}

if (require.main === module) {
  const docs = path.join(root, "docs")
  const files = [path.join(root, "README.md"), path.join(root, "CONTRIBUTING.md"),
    ...fs.readdirSync(docs, { recursive: true }).filter(file => file.endsWith(".md")).map(file => path.join(docs, file))]
  for (const file of files) {
    const text = read(file)
    checkLinks(file, text)
    for (const [, script] of text.matchAll(/\bnpm run ([\w:-]+)/g)) {
      assert(Object.hasOwn(require("../package.json").scripts, script), "Unknown script " + script)
    }
  }
  require("./facts").facts(read(path.join(root, "README.md")), read(path.join(docs, "mainnet.md")),
    require("../../docs/mainnet.json"))
  require("./rules").parseRules(read(path.join(docs, "spec/rules.md")))
  checkSuites(read(path.join(docs, "testing.md")), sources(path.join(root, "hardhat/test"), ".test.js"))
  const delta = differences(sources(path.join(root, "smart-contracts"), ".sol"),
    sources(path.join(root, "hardhat/smart-contracts"), ".sol"))
  assert.deepEqual(delta, ["IMinterContract.sol", "MinterContract.sol", "NextGenAuctions.sol"],
    "Review the source tree differences and update docs/architecture.md")
  console.log("Checked local links, npm commands, suite map and source tree differences.")
}

module.exports = { checkLinks, checkSuites, differences }
