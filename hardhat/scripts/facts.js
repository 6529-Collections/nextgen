const assert = require("node:assert/strict")
const fmt = n => n.toLocaleString("en-US")
const date = iso => new Date(iso).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })
const classes = { exact: "Exact", "metadata-only difference": "Metadata only", different: "Different" }

// Check the facts readers see against the saved record. Archive verification
// remains a separate, manual command. Ignore line wrapping in prose.
function facts(readme, mainnet, data) {
  const { catalogue, contracts, block, updates } = data
  assert.equal(catalogue.collections.length, 1, "Review the collection summary")
  const [row] = catalogue.collections
  const { history } = row
  const contains = (text, value) => assert(text.replace(/\s+/g, " ").includes(value), "Expected " + value)
  const pin = "[block " + fmt(block.number) + "](https://etherscan.io/block/" + block.number + ") on " + date(block.utc)
  for (const text of [readme, mainnet]) {
    contains(text, pin)
    contains(text, row.name + " by " + row.artist)
  }
  contains(readme, "[" + catalogue.name + " (" + catalogue.symbol + ")](https://etherscan.io/address/" + contracts.core.address + ")")
  contains(readme, "Its Core address is `" + contracts.core.address + "`")
  contains(readme, "chain ID " + data.chainId + ".")
  contains(readme, "cap of " + fmt(row.cap) + " tokens on " + date(history.lastMint.utc))
  contains(readme, "Core held one collection,")
  contains(readme, "The artist had " + (row.artistSigned ? "" : "not ") +
    "signed the collection and the collection freeze flag was " + row.frozen + ".")
  contains(readme, "All " + fmt(row.outstanding) + " remained outstanding")
  contains(readme, "contract/1/" + contracts.minter.address + "?fields=sources")
  contains(mainnet, "The block hash is `" + block.hash + "`")
  contains(mainnet, "artist signature flag was " + row.artistSigned + ", the freeze flag was " + row.frozen)
  contains(mainnet, "https://etherscan.io/address/" + row.artistAddress + ")")
  contains(mainnet, fmt(row.issued) + " issued in " + fmt(history.mintTransactions) +
    " transactions − " + row.burned + " burned = " + fmt(row.outstanding) + " outstanding.")
  contains(mainnet, "The cap was " + fmt(row.cap) + ".")
  contains(mainnet, "entire Core's ERC-721 supply were " + fmt(catalogue.totalSupply) + ".")
  for (const [point, label] of [[history.created, "Collection created"],
    [history.firstMint, "First issuance, token " + history.firstId],
    [history.lastMint, "Last issuance, token " + history.lastId]]) {
    contains(mainnet, "| " + date(point.utc) + " UTC | Block |")
    contains(mainnet, "| " + point.utc.slice(11, 19) + " | " + fmt(point.block) +
      " | [" + label + "](https://etherscan.io/tx/" + point.transaction + ") |")
  }
  for (const [name, call] of [["Minter", updates.minter], ["NXT", updates.nxt]]) {
    contains(mainnet, "[" + name + " at " + fmt(call.block) + "](https://etherscan.io/tx/" + call.transaction + ")")
  }
  const labels = { core: "Core 10.31", minter: "Minter 1.10", admins: "Admins",
    registry: "Dependency registry", nxt: "NXT randomizer", pool: "Random pool",
    delegation: "Delegation registry", predecessor: "Predecessor Core 10.29" }
  const rows = Object.entries(contracts).map(([key, c]) => {
    assert.equal(c.creationMatch, c.runtimeMatch)
    assert.equal(c.localRuntime.hardhat, c.localRuntime.root)
    assert(labels[key] && classes[c.runtimeMatch] && classes[c.localRuntime.root])
    return "| [" + labels[key] + "](https://etherscan.io/address/" + c.address + "#code) | " +
      classes[c.runtimeMatch] + " | " + classes[c.localRuntime.root] + " |"
  })
  assert.deepEqual(mainnet.split(/\r?\n/).filter(line => line.includes("#code) |")), rows)
}

module.exports = { facts }
