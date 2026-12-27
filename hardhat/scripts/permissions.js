const fs = require("node:fs")
const path = require("node:path")
const assert = require("node:assert/strict")
const { Interface } = require("ethers")

const modules = {
  NextGenAdmins: "NextGenAdmins",
  NextGenCore: "NextGenCore",
  NextGenMinterContract: "MinterContract",
  NextGenAuctions: "NextGenAuctions",
}
const grants = {
  onlyOwner: "Registry owner",
  AdminRequired: "Registry owner or global admin",
  FunctionAdminRequired: "Global or function admin",
  CollectionAdminRequired: "Global, function or collection admin",
  ArtistOrAdminRequired: "Artist, global admin or function admin",
}

function matrix(definition, abi) {
  const rows = []
  const iface = new Interface(abi)
  for (const fn of definition.nodes) {
    if (fn.nodeType !== "FunctionDefinition" || !fn.functionSelector) continue
    for (const modifier of fn.modifiers) {
      const guard = modifier.modifierName.name
      if (guard === "nonReentrant") continue
      assert(Object.hasOwn(grants, guard), "Review modifier " + guard)
      const selector = "0x" + fn.functionSelector
      const method = iface.getFunction(selector)
      assert.equal(method?.name, fn.name)
      if (["FunctionAdminRequired", "CollectionAdminRequired", "ArtistOrAdminRequired"].includes(guard)) {
        const arg = modifier.arguments.at(-1)
        assert.equal(arg.memberName, "selector")
        assert.equal(arg.expression.memberName, fn.name)
      }
      rows.push("| `" + method.format() + "` | `" + selector + "` | " + grants[guard] + " |")
    }
  }
  assert(rows.length, "No role declarations found")
  return rows.sort()
}

function fromBuild(folder, name, file) {
  const source = "smart-contracts/" + file + ".sol"
  const base = path.resolve(__dirname, "..", folder, source)
  const debug = require(path.join(base, name + ".dbg.json"))
  const { output } = require(path.resolve(base, debug.buildInfo))
  const definition = output.sources[source].ast.nodes.find(n => n.nodeType === "ContractDefinition" && n.name === name)
  return matrix(definition, output.contracts[source][name].abi)
}

function render() {
  const lines = [
    "# Administrative permissions", "",
    "The [generator](../hardhat/scripts/permissions.js) reads the compiler's syntax tree",
    "and ABI for both local variants. The tables cover functions declared directly",
    "on these four contracts with a role modifier. A function grant applies to",
    "its selector. A collection grant applies to the specified collection.", "",
    "These tables omit inherited functions, checks inside function bodies and",
    "current account assignments. See [roles](architecture.md#who-can-do-what) and",
    "[passing tests](spec/rules.md). The [mainnet Minter](mainnet.md#source-comparison)",
    "uses a different interface.",
  ]
  for (const [name, file] of Object.entries(modules)) {
    const rows = fromBuild("artifacts", name, file)
    assert.deepEqual(rows, fromBuild("artifacts-root", name, file), "Document separate grants for " + name)
    lines.push("", "## " + name, "", "| Method | Selector | Role |", "| --- | --- | --- |", ...rows)
  }
  return lines.join("\n") + "\n"
}

if (require.main === module) {
  const target = path.resolve(__dirname, "../../docs/permissions.md")
  const expected = render()
  if (process.argv.includes("--write")) fs.writeFileSync(target, expected)
  else {
    assert.equal(fs.readFileSync(target, "utf8").replaceAll("\r\n", "\n"), expected, "Review docs/permissions.md")
    console.log("Permission tables agree with both builds.")
  }
}
module.exports = { matrix }
