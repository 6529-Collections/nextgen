const fs = require("node:fs")
const path = require("node:path")
const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { stack, addCollection, mint, first } = require("../test/fixtures/collection")
const record = require("../../docs/mainnet.json").contracts.minter
const solc = require("solc-0.8.19")

// Sourcify standard input, flat source names and original CRLF bytes. The six
// imported interfaces/libraries already exist in this checkout. Fail on drift.
function rebuild() {
  expect(solc.version()).to.equal(record.compiler + ".Emscripten.clang")
  const sources = { "MinterContract.sol": { content: require("./minter-1.10.json").join("\r\n") } }
  for (const name of ["IERC165", "IERC721", "MerkleProof", "INextGenCore", "INextGenAdmins", "IDelegationManagementContract"]) {
    const file = name + ".sol"
    const raw = fs.readFileSync(path.join(__dirname, "../smart-contracts", file), "utf8")
    sources[file] = { content: raw.replace(/\r?\n/g, "\r\n") }
  }
  const settings = {
    optimizer: { enabled: true, runs: record.runs }, evmVersion: "paris", metadata: { bytecodeHash: "ipfs" },
    outputSelection: { "MinterContract.sol": { [record.name]: ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  }
  const result = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources, settings })))
  expect((result.errors || []).filter(e => e.severity === "error")).to.deep.equal([])
  const build = result.contracts["MinterContract.sol"][record.name]
  expect(ethers.keccak256("0x" + build.evm.deployedBytecode.object)).to.equal(record.runtimeKeccak256)
  return build
}

async function historicalSale() {
  const s = await loadFixture(stack)
  const { abi, evm } = rebuild()
  const factory = new ethers.ContractFactory(abi, evm.bytecode.object, s.owner)
  const minter = await factory.deploy(s.core, s.delegation, s.admin)
  await minter.waitForDeployment()
  expect(ethers.keccak256(await ethers.provider.getCode(minter.target))).to.equal(record.runtimeKeccak256)
  await s.core.updateContracts(2, minter)
  const start = (await time.latest()) - 60
  const local = { ...s, minter }
  await addCollection(local, 1, { start, end: start + 3600, supply: 2 })
  return local
}

describe("Minter 1.10", function () {
  this.timeout(90000)

  it("charges for gifts, refunds excess and stops at the cap", async function () {
    const s = await loadFixture(historicalSale)
    await expect(mint(s, { value: 999n })).to.be.revertedWith("Wrong ETH")
    await expect(mint(s, { to: s.recipient, count: 2, value: 2013n }))
      .to.changeEtherBalances([s.buyer, s.minter], [-2000, 2000])
    await expect(mint(s, { from: s.artist })).to.be.revertedWith("No supply")
    expect(await s.core.ownerOf(first + 1n)).to.equal(s.recipient.address)
    expect(await s.core.viewCirSupply(1)).to.equal(2)
    expect(await s.core.retrieveTokensMintedPublicPerAddress(1, s.buyer)).to.equal(2)
    expect(await s.minter.collectionTotalAmount(1)).to.equal(2000)
  })

  it("takes an absolute deadline at least 600 seconds ahead without an extension method", async function () {
    const { minter, owner, core } = await loadFixture(historicalSale)
    expect(minter.interface.hasFunction("updateAuctionEndTime")).to.equal(false)
    const now = (await time.latest()) + 10
    await time.setNextBlockTimestamp(now)
    await expect(minter.mintAndAuction(owner, "0", 1, 1, now + 599)).to.be.revertedWithoutReason()
    expect(await core.viewCirSupply(1)).to.equal(0)
    await time.setNextBlockTimestamp(now + 1)
    await minter.mintAndAuction(owner, "0", 1, 1, now + 601)
    expect(await minter.getAuctionEndTime(first)).to.equal(now + 601)
    expect(await minter.getAuctionStatus(first)).to.equal(true)
    expect(await core.ownerOf(first)).to.equal(owner.address)
  })

  it("rotates the Core and admin registry through separate setters", async function () {
    const { minter, core, admin, registry, artist } = await loadFixture(historicalSale)
    const next = await ethers.deployContract("NextGenCore", ["Second", "TWO", admin, registry])
    await expect(minter.connect(artist).updateCoreContract(next)).to.be.revertedWith("Not allowed")
    expect(await minter.gencore()).to.equal(core.target)
    await minter.updateCoreContract(next)
    expect(await minter.gencore()).to.equal(next.target)
    const admins = await ethers.deployContract("NextGenAdmins", [], artist)
    await minter.updateAdminContract(admins)
    await expect(minter.updateCoreContract(core)).to.be.revertedWith("Not allowed")
    await minter.connect(artist).updateCoreContract(core)
    expect(await minter.gencore()).to.equal(core.target)
  })
})
