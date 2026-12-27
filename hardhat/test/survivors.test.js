const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { first, mint, price, sale } = require("./fixtures/collection")

async function recordCalls(minter) {
  const recorder = await ethers.deployContract("MintRecorder")
  await minter.updateContracts(1, recorder)
  return recorder
}

describe("Mint integration", function () {
  it("sends phase two to Core for a public purchase", async function () {
    const s = await loadFixture(sale)
    const recorder = await recordCalls(s.minter)
    await expect(mint(s, { to: s.recipient })).to.emit(recorder, "Minted")
      .withArgs(1, s.recipient.address, 2)
  })

  it("sends phase two and the token owner to Core for a public exchange", async function () {
    const s = await loadFixture(sale)
    const { core, minter, buyer, recipient, artist, delegation, end } = s
    await mint(s)
    await minter.initializeExternalBurnOrSwap(core, 1, 1, first, first, recipient, true)
    await core.connect(buyer).approve(minter, first)
    await delegation.connect(buyer).registerDelegationAddress(core, artist, end, 2, true, 0)
    const recorder = await recordCalls(minter)
    await expect(minter.connect(artist).burnOrSwapExternalToMint(core, 1, first, 1, "0", [], 7, { value: price }))
      .to.emit(recorder, "Minted").withArgs(1, buyer.address, 2)
    expect(await core.ownerOf(first)).to.equal(recipient.address)
  })

  it("forwards a distinct salt for each airdrop row", async function () {
    const { minter, artist, recipient } = await loadFixture(sale)
    const recorder = await recordCalls(minter)
    await expect(minter.airDropTokens([artist, recipient], ["0", "1"], [7, 19], 1, [1, 1]))
      .to.emit(recorder, "Dropped").withArgs(first, artist.address, 7)
      .and.to.emit(recorder, "Dropped").withArgs(first + 1n, recipient.address, 19)
  })

  it("rolls back the whole airdrop when the second salt is missing", async function () {
    const { minter, core, artist, recipient } = await loadFixture(sale)
    await expect(minter.airDropTokens([artist, recipient], ["0", "1"], [7], 1, [1, 1]))
      .to.be.revertedWithPanic(0x32)
    expect(await core.viewCirSupply(1)).to.equal(0)
    expect(await core.balanceOf(artist)).to.equal(0)
  })

  it("waits for the first periodic slot even when public access opens earlier", async function () {
    const s = await loadFixture(sale)
    const { minter, core } = s
    const start = (await time.latest()) + 60
    await minter.setCollectionCosts(1, price, 100, 0, 60, 3, core)
    // Empty allowlist window. Its start still determines the periodic clock.
    await minter.setCollectionPhases(1, start, start, start - 30, start + 600, ethers.ZeroHash)
    await time.setNextBlockTimestamp(start - 1)
    await expect(mint(s)).to.be.revertedWith("1 mint/period")
    expect(await minter.lastMintDate(1)).to.equal(0)
    expect(await core.viewCirSupply(1)).to.equal(0)
    await time.setNextBlockTimestamp(start)
    await expect(mint(s)).not.to.be.reverted
    expect(await minter.lastMintDate(1)).to.equal(start)
  })

  it("quotes a zero rate before the excluded supply arrives", async function () {
    const { core, minter } = await loadFixture(sale)
    await minter.setCollectionCosts(1, price, 100, 0, 60, 3, core)
    await minter.excludeTokensOrResetLD(1, 1, 1)
    expect(await core.viewCirSupply(1)).to.equal(0)
    expect(await minter.excludeTokensCounter(1)).to.equal(1)
    await expect(minter.getPrice(1)).not.to.be.reverted
    expect(await minter.getPrice(1)).to.equal(price)
  })

  it("stores the dependency name alongside its script", async function () {
    const { registry } = await loadFixture(sale)
    const key = ethers.id("study@2")
    // docs/interfaces.md places dependencyInfo in slot 0 and the name at member offset 0.
    const slot = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["bytes32", "uint256"], [key, 0]))
    expect(await ethers.provider.getStorage(registry, slot)).to.equal(ethers.ZeroHash)
    await registry.addDependency(key, ["draw()"])
    expect(await ethers.provider.getStorage(registry, slot)).to.equal(key)
    expect(await registry.getDependencyScript(key, 0)).to.equal("draw()")
  })
})
