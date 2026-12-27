const assert = require("node:assert/strict")
const { Interface, getAddress, id, toQuantity, ZeroHash } = require("ethers")
const { block, reader, rpc } = require("./chain")
const { addresses } = require("./contracts")
const { catalogue } = require("../../../docs/mainnet.json")

const transfer = id("Transfer(address,address,uint256)")
const height = 19185336
const hash = "0x9ec5a74c5da269c23002c30773e93a2393a566de59baf75c6b30a765f0e51415"

// At sellout every issued Pebble was live. Keep a single ordered history,
// including transfers within a block. Reject discontinuities and missing IDs.
function replay(logs, first, count) {
  const owners = new Map()
  const mints = []
  let priorBlock = -1
  let priorIndex = -1
  for (const log of logs) {
    const [topic, from, to, token] = log.topics
    const number = Number(log.blockNumber)
    const index = Number(log.logIndex)
    assert(number > priorBlock || (number === priorBlock && index > priorIndex), "Out of order")
    priorBlock = number
    priorIndex = index
    assert.equal(topic, transfer)
    assert.notEqual(to, ZeroHash, "Unexpected burn before sellout")
    const n = BigInt(token)
    if (from === ZeroHash) {
      assert.equal(n, first + BigInt(mints.length), "Unexpected mint")
      mints.push(log)
    } else {
      assert.equal(owners.get(n), from, "Wrong previous owner")
    }
    owners.set(n, to)
  }
  assert.equal(mints.length, count)
  return {
    owners: Array.from(owners, ([token, word]) => [token, getAddress("0x" + word.slice(-40))]),
    digest: id(mints.map(log =>
      [log.blockHash, log.transactionHash, Number(log.logIndex), ...log.topics].join("|")).join("\n")),
  }
}

async function verify() {
  const { history, issued } = catalogue.collections[0]
  assert.equal(history.lastMint.block, height)
  assert.equal(Number(await rpc("eth_chainId")), 1)
  assert.equal((await block(height)).hash, hash)
  const logs = []
  for (let start = history.created.block; start <= height; start += 100) {
    const end = Math.min(height, start + 99)
    const batch = await rpc("eth_getLogs", {
      address: addresses.core, fromBlock: toQuantity(start), toBlock: toQuantity(end), topics: [transfer],
    })
    for (const log of batch) {
      assert.equal(getAddress(log.address), addresses.core)
      assert(!log.removed && Number(log.blockNumber) >= start && Number(log.blockNumber) <= end)
      logs.push(log)
    }
  }
  const { owners, digest } = replay(logs, BigInt(history.firstId), issued)
  assert.equal(digest, history.mintLogDigest)
  // Multicall3 batches read-only ownerOf calls at the same historical block.
  const aggregate = reader("0xca11bde05977b3631167028862be2a173976ca11",
    ["function aggregate((address,bytes)[]) returns (uint256,bytes[])"], height)
  const core = new Interface(["function ownerOf(uint256) view returns (address)"])
  for (let i = 0; i < owners.length; i += 50) {
    const batch = owners.slice(i, i + 50)
    const [at, data] = await aggregate("aggregate", batch.map(([token]) =>
      [addresses.core, core.encodeFunctionData("ownerOf", [token])]))
    assert.equal(at, BigInt(height))
    assert.equal(data.length, batch.length)
    batch.forEach(([token, owner], j) => {
      assert.equal(core.decodeFunctionResult("ownerOf", data[j])[0], owner, "Owner mismatch at " + token)
    })
  }
  assert.equal((await block(height)).hash, hash)
  console.log(logs.length, "Transfer logs,", owners.length, "owners checked at", height)
  const ownership = id(owners.map(pair => pair.join("|")).join("\n"))
  assert.equal(ownership, "0x79ea1f10f98d4aa6f5a6899c06382fbaa4a27bf670ec6c4aa4b8089fe181f8c7")
  console.log("Ordered token and owner digest", ownership)
}

if (require.main === module) verify().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
module.exports = { replay }
