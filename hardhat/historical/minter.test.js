const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { stack, addCollection, mint, first } = require("../test/fixtures/collection")
const record = require("../../docs/mainnet.json").contracts.minter
const rebuild = require("./rebuild")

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

  it("enforces the public opening and closing timestamps", async function () {
    const s = await loadFixture(historicalSale)
    const start = (await time.latest()) + 20
    await s.minter.setCollectionPhases(1, start, start, start, start + 10, ethers.ZeroHash)
    await time.setNextBlockTimestamp(start - 1)
    await expect(mint(s)).to.be.revertedWith("No minting")
    await time.setNextBlockTimestamp(start)
    await mint(s)
    await time.setNextBlockTimestamp(start + 10)
    await mint(s)
    await time.setNextBlockTimestamp(start + 11)
    await expect(mint(s)).to.be.revertedWith("No minting")
    expect(await s.minter.collectionTotalAmount(1)).to.equal(2000)
  })

  it("applies a delegated allowlist credit once and separates the public count", async function () {
    const s = await loadFixture(historicalSale)
    const { artist, buyer, recipient, core, minter, delegation } = s
    const end = (await time.latest()) + 40
    const root = ethers.keccak256(ethers.solidityPackedKeccak256(
      ["address", "uint256", "string"], [buyer.address, 1, "42"]))
    await minter.setCollectionPhases(1, end - 60, end, end, end + 60, root)
    const order = () => mint(s, { from: artist, to: recipient, data: "42", allowance: 1, delegator: buyer })
    await expect(order()).to.be.revertedWith("No delegation")
    await delegation.connect(buyer).registerDelegationAddress(core, artist, end, 2, true, 0)
    await order()
    await expect(order()).to.be.revertedWith("AL limit")
    await time.setNextBlockTimestamp(end)
    await mint(s)
    expect(await core.ownerOf(first)).to.equal(recipient.address)
    expect(await core.retrieveTokensMintedALPerAddress(1, buyer)).to.equal(1)
    expect(await core.retrieveTokensMintedALPerAddress(1, artist)).to.equal(0)
    expect(await core.retrieveTokensMintedPublicPerAddress(1, buyer)).to.equal(1)
  })

  it("charges the declining price and clamps the final discount", async function () {
    const s = await loadFixture(historicalSale)
    const start = (await time.latest()) + 10
    await s.minter.setCollectionCosts(1, 1000, 225, 300, 10, 2, s.core)
    await s.minter.setCollectionPhases(1, start, start, start, start + 30, ethers.ZeroHash)
    await time.increaseTo(start + 9)
    expect(await s.minter.getPrice(1)).to.equal(1000)
    await time.setNextBlockTimestamp(start + 10)
    await mint(s, { value: 700n })
    await time.setNextBlockTimestamp(start + 30)
    await mint(s, { value: 225n })
    expect(await s.minter.collectionTotalAmount(1)).to.equal(925)
    expect(await ethers.provider.getBalance(s.minter)).to.equal(925)
  })

  it("excludes an airdrop from periodic pricing and mint timing", async function () {
    const s = await loadFixture(historicalSale)
    const { minter, core, artist } = s
    const start = (await time.latest()) + 20
    await minter.setCollectionCosts(1, 1000, 100, 15, 60, 3, core)
    await minter.setCollectionPhases(1, start, start, start, start + 600, ethers.ZeroHash)
    await minter.airDropTokens([artist], ["0"], [7], 1, [1])
    expect(await minter.getPrice(1)).to.equal(1150)
    await minter.excludeTokensOrResetLD(1, 1, 1)
    await time.setNextBlockTimestamp(start)
    await mint(s)
    expect(await minter.lastMintDate(1)).to.equal(start)
    expect(await minter.getPrice(1)).to.equal(1150)
    expect(await core.ownerOf(first)).to.equal(artist.address)
    expect(await core.viewCirSupply(1)).to.equal(2)
  })

  it("preserves the purchase count and credits the replacement after a burn", async function () {
    const s = await loadFixture(historicalSale)
    const { minter, buyer, core } = s
    const start = await time.latest()
    await addCollection(s, 2, { start, end: start + 500 })
    await mint(s)
    const swap = () => minter.connect(buyer).burnToMint(1, first, 2, 0, { value: 1000 })
    await expect(swap()).to.be.revertedWith("init err")
    await minter.initializeBurn(1, 2, true)
    await swap()
    await expect(core.ownerOf(first)).to.be.revertedWith("ERC721: invalid token ID")
    expect(await core.ownerOf(first * 2n)).to.equal(buyer.address)
    expect(await core.totalSupplyOfCollection(1)).to.equal(0)
    expect(await core.retrieveTokensMintedPublicPerAddress(1, buyer)).to.equal(1)
    expect(await core.retrieveTokensMintedPublicPerAddress(2, buyer)).to.equal(1)
    expect(await minter.collectionTotalAmount(2)).to.equal(1000)
  })

  it("requires approval and settles the primary proceeds once", async function () {
    const s = await loadFixture(historicalSale)
    const { minter, artist, buyer, recipient } = s
    const [, , , , a, b] = await ethers.getSigners()
    await mint(s)
    await minter.setPrimaryAndSecondarySplits(1, 80, 20, 80, 20)
    await minter.proposePrimaryAddressesAndPercentages(1, artist, buyer, recipient, 50, 20, 10)
    await minter.proposeSecondaryAddressesAndPercentages(1, artist, buyer, recipient, 50, 20, 10)
    const pay = () => minter.payArtist(1, a, b, 15, 5)
    await expect(pay()).to.be.revertedWith("Accept Royalties")
    await minter.acceptAddressesAndPercentages(1, true, true)
    await expect(pay()).to.changeEtherBalances([minter, artist, buyer, recipient, a, b], [-1000, 500, 200, 100, 150, 50])
    expect(await minter.collectionTotalAmount(1)).to.equal(0)
    await expect(pay()).to.be.revertedWith("Collection Balance must be grater than 0")
  })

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
