const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first, addCollection } = require("./fixtures/collection")

const target = 2n * first
const cost = 713n

async function exchangeSale() {
  const s = await loadFixture(sale)
  const { minter, buyer, artist } = s
  await minter.airDropTokens([buyer, artist, buyer], ["A", "B", "C"], [1, 2, 3], 1, [3, 2, 3])
  await addCollection(s, 2, { supply: 2, cost, start: s.start, end: s.end })
  return s
}

async function setWindow(minter, end) {
  const start = end - 60
  await minter.setCollectionPhases(2, start, start, start, end, ethers.ZeroHash)
  await time.setNextBlockTimestamp(start)
}

describe("Exchange boundaries", function () {
  it("assigns each airdrop batch to its recipient through the last index", async function () {
    const { core, minter, buyer, artist } = await loadFixture(exchangeSale)
    for (const [i, data] of [..."AAABBCCC"].entries()) {
      const token = first + BigInt(i)
      expect(await core.ownerOf(token)).to.equal(data === "B" ? artist.address : buyer.address)
      expect(await core.tokenData(token)).to.equal(data)
    }
    await expect(minter.airDropTokens([buyer], ["D"], [4], 1, [1])).to.be.revertedWith("No supply")
    await expect(minter.airDropTokens([buyer], ["D"], [4], 3, [1])).to.be.revertedWith("Add data")
    expect(await core.viewCirSupply(1)).to.equal(8)
    expect(await core.retrieveTokensAirdroppedPerAddress(1, buyer)).to.equal(6)
    expect(await core.retrieveTokensAirdroppedPerAddress(1, artist)).to.equal(2)
    expect(await core.retrieveTokensMintedPublicPerAddress(1, buyer)).to.equal(0)
    expect(await minter.collectionTotalAmount(1)).to.equal(0)
  })

  it("burns both source endpoints and credits only the replacement price", async function () {
    const { core, minter, buyer, end } = await loadFixture(exchangeSale)
    const exchange = (id, value = cost) => minter.connect(buyer).burnToMint(1, id, 2, 0, { value })
    await expect(minter.initializeBurn(3, 2, true)).to.be.revertedWith("No data")
    await expect(minter.initializeBurn(1, 3, true)).to.be.revertedWith("No data")
    await minter.initializeBurn(1, 2, true)
    expect(await minter.burnToMintCollections(1, 2)).to.equal(true)
    for (const id of [first - 1n, first + 8n]) {
      await expect(exchange(id)).to.be.revertedWith("col/token id error")
    }
    await expect(exchange(first, cost - 1n)).to.be.revertedWith("Wrong ETH")
    await setWindow(minter, end)
    await exchange(first)
    await time.setNextBlockTimestamp(end)
    await expect(exchange(first + 7n, cost + 19n)).to.changeEtherBalances([buyer, minter], [-cost, cost])
    await expect(minter.connect(buyer).burnToMint.staticCall(1, first + 1n, 2, 0, { value: cost }))
      .to.be.revertedWith("No supply")
    expect(await core.ownerOf(first + 1n)).to.equal(buyer.address)
    expect(await core.tokenData(target)).to.equal("A")
    expect(await core.tokenData(target + 1n)).to.equal("C")
    expect(await core.burnAmount(1)).to.equal(2)
    expect(await core.viewCirSupply(1)).to.equal(8)
    expect(await core.totalSupplyOfCollection(1)).to.equal(6)
    expect(await core.totalSupply()).to.equal(8)
    expect(await core.retrieveTokensMintedPublicPerAddress(2, buyer)).to.equal(2)
    expect(await minter.collectionTotalAmount(1)).to.equal(0)
    expect(await minter.collectionTotalAmount(2)).to.equal(2n * cost)
  })

  it("enforces the configured swap range and restores custody on rejected orders", async function () {
    const { core, minter, buyer, artist, recipient, end } = await loadFixture(exchangeSale)
    const swap = (owner, id, value = cost) => minter.connect(owner)
      .burnOrSwapExternalToMint(core, 1, id, 2, "ignored", [], 0, { value })
    const enable = id => minter.initializeExternalBurnOrSwap(core, 1, id, first + 1n, first + 6n, recipient, true)
    await core.connect(buyer).setApprovalForAll(minter, true)
    await core.connect(artist).setApprovalForAll(minter, true)
    await expect(enable(3)).to.be.revertedWith("No data")
    await expect(swap(buyer, first + 1n)).to.be.revertedWith("init err")
    await enable(2)
    const key = ethers.solidityPackedKeccak256(["address", "uint256"], [core.target, 1])
    expect(await minter.burnExternalToMintCollections(key, 2)).to.equal(true)
    expect(await minter.burnOrSwapAddress(key)).to.equal(recipient.address)
    for (const id of [first, first + 7n]) {
      await expect(swap(buyer, id)).to.be.revertedWith("Token id does not match")
    }
    await expect(swap(artist, first + 3n, cost - 1n)).to.be.revertedWith("Wrong ETH")
    expect(await core.ownerOf(first + 3n)).to.equal(artist.address)
    await setWindow(minter, end)
    await expect(swap(buyer, first + 1n, cost + 11n)).to.changeEtherBalances([buyer, minter], [-cost, cost])
    await time.setNextBlockTimestamp(end)
    await swap(buyer, first + 6n)
    await expect(minter.connect(artist).burnOrSwapExternalToMint.staticCall(core, 1, first + 3n, 2, "ignored", [], 0, { value: cost }))
      .to.be.revertedWith("No supply")
    expect(await core.ownerOf(first + 3n)).to.equal(artist.address)
    expect(await core.balanceOf(recipient)).to.equal(2)
    expect(await core.ownerOf(target + 1n)).to.equal(buyer.address)
    expect(await core.tokenData(target)).to.equal('"public"')
    expect(await core.burnAmount(1)).to.equal(0)
    expect(await core.totalSupply()).to.equal(10)
    expect(await core.retrieveTokensMintedPublicPerAddress(2, buyer)).to.equal(2)
    expect(await core.retrieveTokensMintedPublicPerAddress(2, artist)).to.equal(0)
    expect(await minter.collectionTotalAmount(2)).to.equal(2n * cost)
  })

  it("leaves source tokens untouched outside the replacement sale window", async function () {
    const { core, minter, buyer, recipient, end } = await loadFixture(exchangeSale)
    const start = end - 60
    await minter.setCollectionPhases(2, start, start, start, end, ethers.ZeroHash)
    await minter.initializeBurn(1, 2, true)
    await minter.initializeExternalBurnOrSwap(core, 1, 2, first, first, recipient, true)
    await core.connect(buyer).approve(minter, first)
    const caller = minter.connect(buyer)
    for (const at of [start - 2, end + 1]) {
      await time.setNextBlockTimestamp(at)
      await expect(caller.burnToMint(1, first, 2, 0, { value: cost })).to.be.revertedWith("No minting")
      await time.setNextBlockTimestamp(at + 1)
      await expect(caller.burnOrSwapExternalToMint(core, 1, first, 2, "0", [], 0, { value: cost }))
        .to.be.revertedWith("No minting")
    }
    expect(await core.ownerOf(first)).to.equal(buyer.address)
    expect(await core.getApproved(first)).to.equal(minter.target)
    expect(await core.viewCirSupply(2)).to.equal(0)
    expect(await minter.collectionTotalAmount(2)).to.equal(0)
  })
})
