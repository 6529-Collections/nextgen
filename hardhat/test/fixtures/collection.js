const { ethers, config } = require("hardhat")
const { time, loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const deploy = require("../../scripts/fixturesDeployment")
const path = require("node:path")

const rootTree = config.paths.sources === path.resolve(__dirname, "../../../smart-contracts")
const first = 10_000_000_000n
const dependency = ethers.id("drawing@1")
const price = 1000n

async function stack() {
  const { contracts, signers } = await deploy()
  const { hhAdmin: admin, hhCore: core, hhMinter: minter, hhRandomizer: randomizer,
    hhDependency: registry, hhDelegation: delegation, hhAuction: auction } = contracts
  const { owner, addr1: artist, addr2: buyer, addr3: recipient } = signers
  await core.updateContracts(2, minter)
  return { contracts, admin, core, minter, randomizer, registry, delegation, auction,
    owner, artist, buyer, recipient }
}

function create(core) {
  return core.createCollection("Study", "Artist", "Local edition", "", "CC0",
    "ipfs://study/", "lib.js", dependency, ["draw(", "tokenId);"])
}

async function addCollection({ core, artist, randomizer, minter }, id, {
  limit = 4, supply = 8, cost = price, floor = 100, rate = 0, period = 60, option = 1,
  start = 0, end = 0,
} = {}) {
  await create(core)
  await core.setCollectionData(id, artist, limit, supply, 120)
  await core.addRandomizer(id, randomizer)
  await minter.setCollectionCosts(id, cost, floor, rate, period, option, core)
  await minter.setCollectionPhases(id, start, start, start, end, ethers.ZeroHash)
}

async function sale() {
  const s = await loadFixture(stack)
  const start = (await time.latest()) - 600
  const end = start + 3600
  await addCollection(s, 1, { start, end })
  return { ...s, start, end }
}

function mint(s, { from = s.buyer, to = from, id = 1, count = 1, data = "ignored",
  allowance = 0, proof = [], delegator = ethers.ZeroAddress, value = price * BigInt(count) } = {}) {
  return s.minter.connect(from).mint(id, count, allowance, data, to, proof, delegator, 7, { value })
}

module.exports = { rootTree, first, dependency, price, stack, create, addCollection, sale, mint }
