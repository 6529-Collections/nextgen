const assert = require("node:assert/strict")
const { id, getAddress, toQuantity, ZeroAddress, ZeroHash } = require("ethers")
const { block, rpc, reader } = require("./chain")
const { addresses } = require("./contracts")

const stride = 10_000_000_000n
const transfer = id("Transfer(address,address,uint256)")
const created = id("CollectionCreated(uint256)")
// Bounded discovery windows. Completeness comes from the independently read
// next collection index, issued counts, burn counts and ERC-721 supply below.
const windows = [[19180531, 19185336]]

async function events(number) {
  const logs = []
  for (const [start, end] of windows) {
    assert(end <= number)
    for (let from = start; from <= end; from += 2000) {
      const to = Math.min(from + 1999, end)
      const batch = await rpc("eth_getLogs", {
        address: addresses.core, fromBlock: toQuantity(from), toBlock: toQuantity(to),
        topics: [[created, transfer]],
      })
      for (const log of batch) {
        assert.equal(getAddress(log.address), addresses.core)
        assert(!log.removed && Number(log.blockNumber) >= from && Number(log.blockNumber) <= to)
        if (log.topics[0] === created || log.topics[1] === ZeroHash || log.topics[2] === ZeroHash) logs.push(log)
      }
    }
  }
  return logs.sort((a, b) => Number(a.blockNumber) - Number(b.blockNumber) || Number(a.logIndex) - Number(b.logIndex))
}

function reconcile(logs, rows, total) {
  const state = rows.map(() => ({ mints: [], burns: new Set() }))
  for (const log of logs) {
    const [topic, a, b, token] = log.topics
    if (topic === created) {
      const row = state[Number(a) - 1]
      assert(row && !row.creation, "Unexpected collection creation")
      row.creation = log
      continue
    }
    assert.equal(topic, transfer)
    const n = BigInt(token)
    const row = state[Number(n / stride) - 1]
    assert(row?.creation, "Missing creation before Transfer")
    if (a === ZeroHash) {
      assert.notEqual(b, ZeroHash)
      assert.equal(n % stride, BigInt(row.mints.length), "Skipped or repeated token ID")
      row.mints.push(log)
    } else {
      assert.equal(b, ZeroHash)
      assert(n % stride < BigInt(row.mints.length) && !row.burns.has(n), "Invalid burn")
      row.burns.add(n)
    }
  }
  let live = 0
  rows.forEach((row, index) => {
    const history = state[index]
    assert(history.creation)
    assert.equal(history.mints.length, row.issued, "Incomplete mint history")
    assert.equal(history.burns.size, row.burned, "Incomplete burn history")
    assert.equal(row.issued - row.burned, row.outstanding)
    assert(row.issued <= row.cap)
    live += row.outstanding
  })
  assert.equal(live, total, "ERC-721 supply mismatch")
  return state
}

async function timeline(history) {
  async function point(log) {
    const header = await block(Number(log.blockNumber))
    assert.equal(header.hash, log.blockHash)
    return { block: header.number, utc: header.utc, transaction: log.transactionHash }
  }
  const { mints, creation } = history
  const result = { created: await point(creation), mintTransactions: new Set(mints.map(log => log.transactionHash)).size }
  if (mints.length) {
    result.firstMint = await point(mints[0])
    result.lastMint = await point(mints.at(-1))
    result.firstId = BigInt(mints[0].topics[3]).toString()
    result.lastId = BigInt(mints.at(-1).topics[3]).toString()
    result.mintLogDigest = id(mints.map(log =>
      [log.blockHash, log.transactionHash, Number(log.logIndex), ...log.topics].join("|")).join("\n"))
  }
  return result
}

async function catalogue(number) {
  const { core, predecessor, minter, nxt, admins, registry, delegation, pool } = addresses
  const abi = require("../../artifacts/smart-contracts/NextGenCore.sol/NextGenCore.json").abi
  const read = reader(core, abi, number)
  const old = reader(predecessor, abi, number)
  const sale = reader(minter, require("../../artifacts/smart-contracts/MinterContract.sol/NextGenMinterContract.json").abi, number)
  const random = reader(nxt, require("../../artifacts/smart-contracts/RandomizerNXT.sol/NextGenRandomizerNXT.json").abi, number)
  assert.equal(await old("totalSupply"), 0n)
  assert.equal(await old("newCollectionIndex"), 1n)
  assert.equal(await old("minterContract"), ZeroAddress)
  assert.equal(await read("minterContract"), minter)
  assert.equal(await sale("gencore"), core)
  assert.equal(await sale("dmc"), delegation)
  assert.equal(await random("gencoreContract"), core)
  assert.equal(await random("randoms"), pool)
  // Address slots from the deployed builds, not the root Minter layout.
  for (const [address, slot, expected] of [[core, 30, admins], [core, 31, registry], [minter, 17, admins], [nxt, 1, admins]]) {
    const value = await rpc("eth_getStorageAt", address, toQuantity(slot), toQuantity(number))
    assert.equal(getAddress("0x" + value.slice(-40)), expected)
  }

  const totalSupply = Number(await read("totalSupply"))
  const next = Number(await read("newCollectionIndex"))
  const collections = []
  for (let index = 1; index < next; index++) {
    const [name, artist, , website, license, baseURI] = await read("retrieveCollectionInfo", index)
    const [artistAddress, , issued, cap, , randomizer] = await read("retrieveCollectionAdditionalData", index)
    assert.equal(randomizer, nxt, "Review new randomizer before publishing")
    assert.equal(await read("viewCirSupply", index), issued)
    const [allowStart, allowEnd, , publicStart, publicEnd] = await sale("retrieveCollectionPhases", index)
    collections.push({
      index, name, artist, website, license, artistAddress, randomizer, baseURI,
      artistSigned: await read("artistSigned", index), frozen: await read("collectionFreezeStatus", index),
      onchainMetadata: await read("onchainMetadata", index),
      cap: Number(cap), issued: Number(issued), burned: Number(await read("burnAmount", index)),
      outstanding: Number(await read("totalSupplyOfCollection", index)),
      phaseSeconds: [allowStart, allowEnd, publicStart, publicEnd].map(Number),
    })
  }
  const history = reconcile(await events(number), collections, totalSupply)
  for (const row of collections) row.history = await timeline(history[row.index - 1])
  return { name: await read("name"), symbol: await read("symbol"), totalSupply, collections }
}

module.exports = { catalogue, reconcile }
