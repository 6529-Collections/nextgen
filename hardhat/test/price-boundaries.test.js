const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first, mint } = require("./fixtures/collection")

async function pricedSale(cost, floor, rate, option) {
  const s = await loadFixture(sale)
  const start = (await time.latest()) + 30
  await s.minter.setCollectionCosts(1, cost, floor, rate, 17, option, s.core)
  await s.minter.setCollectionPhases(1, start, start, start, start + 51, ethers.ZeroHash)
  return { ...s, start }
}

describe("Price boundaries", function () {
  it("charges the discounted batch price and clamps the last partial discount", async function () {
    const s = await pricedSale(1003, 104, 300, 2)
    await time.increaseTo(s.start + 16)
    expect(await s.minter.getPrice(1)).to.equal(1003)
    await time.setNextBlockTimestamp(s.start + 17)
    await expect(mint(s, { count: 3, value: 2108 })).to.be.revertedWith("Wrong ETH")
    expect(await s.minter.collectionTotalAmount(1)).to.equal(0)
    await time.setNextBlockTimestamp(s.start + 33)
    await expect(mint(s, { count: 3, value: 2146 })).not.to.be.reverted
    expect(await s.minter.collectionTotalAmount(1)).to.equal(2109)
    expect(await ethers.provider.getBalance(s.minter)).to.equal(2109)
    for (const offset of [34, 50]) {
      await time.increaseTo(s.start + offset)
      expect(await s.minter.getPrice(1)).to.equal(403)
    }
    // The remaining 299 wei cannot cover a full 300 wei discount.
    await time.setNextBlockTimestamp(s.start + 51)
    await expect(mint(s, { value: 104 })).not.to.be.reverted
    expect(await s.minter.collectionTotalAmount(1)).to.equal(2213)
    expect(await s.core.viewCirSupply(1)).to.equal(4)
    await time.increaseTo(s.start + 52)
    expect(await s.minter.getPrice(1)).to.equal(1003)
  })

  it("rounds each interpolation step before reaching the floor midperiod", async function () {
    const s = await pricedSale(1001, 320, 0, 2)
    // The three periods drop by 29, 9 and 4 wei per second respectively.
    for (const [offset, quote] of [
      [1, 972], [16, 537], [17, 500], [33, 356], [34, 333],
      [36, 325], [37, 321], [38, 320], [39, 320], [50, 320],
    ]) {
      await time.increaseTo(s.start + offset)
      expect(await s.minter.getPrice(1), "second " + offset).to.equal(quote)
    }
  })

  it("excludes airdrops from both the periodic clock and the rounded price", async function () {
    const s = await pricedSale(1003, 100, 17, 3)
    await s.minter.airDropTokens([s.artist], ["0"], [0], 1, [2])
    expect(await s.minter.getPrice(1)).to.equal(1343)
    await s.minter.excludeTokensOrResetLD(1, 1, 2)
    expect(await s.minter.getPrice(1)).to.equal(1003)
    for (const [i, value] of [1003, 1173, 1343].entries()) {
      const slot = s.start + i * 17
      if (i > 0) {
        await time.setNextBlockTimestamp(slot - 1)
        await expect(mint(s, { value })).to.be.revertedWith("1 mint/period")
        expect(await s.minter.lastMintDate(1)).to.equal(slot - 17)
      }
      await time.setNextBlockTimestamp(slot)
      await expect(mint(s, { value })).not.to.be.reverted
      expect(await s.minter.lastMintDate(1)).to.equal(slot)
      expect(await s.minter.getPrice(1)).to.equal(value + 170)
    }
    expect(await s.minter.collectionTotalAmount(1)).to.equal(3519)
    expect(await s.core.viewCirSupply(1)).to.equal(5)
    await s.minter.excludeTokensOrResetLD(2, 1, 0)
    expect(await s.minter.lastMintDate(1)).to.equal(0)
    expect(await s.minter.getPrice(1)).to.equal(1513)
  })

  it("applies allowlist priority during overlap and refuses a batch past the final index", async function () {
    const s = await loadFixture(sale)
    const start = (await time.latest()) + 30
    await s.minter.setCollectionPhases(1, start, start + 10, start + 5, s.end, ethers.ZeroHash)
    await time.setNextBlockTimestamp(start + 5)
    await expect(mint(s)).to.be.revertedWith("AL limit")
    await time.setNextBlockTimestamp(start + 10)
    await expect(mint(s, { count: 4 })).not.to.be.reverted
    await expect(mint(s, { from: s.artist, count: 3 })).not.to.be.reverted
    await expect(mint(s, { from: s.recipient, count: 2 })).to.be.revertedWith("No supply")
    expect(await s.core.viewCirSupply(1)).to.equal(7)
    expect(await s.core.retrieveTokensMintedPublicPerAddress(1, s.recipient)).to.equal(0)
    expect(await s.minter.collectionTotalAmount(1)).to.equal(7000)
    await expect(mint(s, { from: s.recipient })).not.to.be.reverted
    expect(await s.core.ownerOf(first + 7n)).to.equal(s.recipient.address)
    expect(await s.core.viewCirSupply(1)).to.equal(8)
  })
})
