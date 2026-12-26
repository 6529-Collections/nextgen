const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { block, rpc } = require("./chain")
const { addresses, localMatches, verifyContracts, updates } = require("./contracts")
const { catalogue } = require("./catalogue")

const record = path.resolve(__dirname, "../../../docs/mainnet.json")
const pin = { number: 26710761, hash: "0x3812bde5c39a51b315922f914cc4cc074c019760d4ea38b25a76b007b9a8e68b" }

function check(data) {
  assert.equal(data.chainId, 1)
  assert.equal(data.block.hash, pin.hash)
  assert.equal(data.block.number, pin.number)
  for (const [key, address] of Object.entries(addresses)) {
    const contract = data.contracts[key]
    assert.equal(contract.address, address)
    assert(contract.block <= pin.number)
    assert.deepEqual(localMatches(key, contract), contract.localRuntime)
  }
  let live = 0
  for (const [index, row] of data.catalogue.collections.entries()) {
    assert.equal(row.index, index + 1)
    assert.equal(row.issued - row.burned, row.outstanding)
    assert(row.issued <= row.cap && row.burned >= 0 && row.outstanding >= 0)
    if (row.issued) {
      const { firstId, lastId, firstMint, lastMint, created, mintTransactions } = row.history
      assert.equal(BigInt(firstId), BigInt(row.index) * 10_000_000_000n)
      assert.equal(BigInt(lastId) - BigInt(firstId) + 1n, BigInt(row.issued))
      assert(mintTransactions > 0 && mintTransactions <= row.issued)
      assert(created.block <= firstMint.block && firstMint.block <= lastMint.block && lastMint.block <= pin.number)
    }
    live += row.outstanding
  }
  assert.equal(live, data.catalogue.totalSupply)
}

async function collect() {
  assert.equal(Number(await rpc("eth_chainId")), 1)
  const header = await block(pin.number)
  assert.equal(header.hash, pin.hash)
  const contracts = await verifyContracts(pin.number)
  const links = await updates(pin.number)
  const data = await catalogue(pin.number)
  assert.deepEqual(await block(pin.number), header)
  return { chainId: 1, block: header, contracts, updates: links, catalogue: data }
}

async function main(mode) {
  assert([undefined, "--verify", "--write"].includes(mode))
  if (mode === "--write") {
    const fresh = await collect()
    check(fresh)
    fs.writeFileSync(record, JSON.stringify(fresh, null, 2) + "\n")
    return
  }
  const saved = JSON.parse(fs.readFileSync(record, "utf8"))
  check(saved)
  if (mode === "--verify") assert.deepEqual(await collect(), saved)
  console.log(mode ? "Mainnet reads and rebuilds agree with the record." : "Offline supply and checkout comparisons passed.")
}

main(process.argv[2]).catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
