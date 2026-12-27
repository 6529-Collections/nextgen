const { expect } = require("chai")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { addCollection, first, mint, rootTree, stack } = require("./fixtures/collection")

describe("Mint timing", function () {
  it("increments the periodic price at the smallest positive percentage", async function () {
    const s = await loadFixture(stack)
    const start = (await time.latest()) + 40
    await addCollection(s, 1, { option: 3, cost: 199, rate: 1, period: 60, start, end: start + 3600 })
    await time.setNextBlockTimestamp(start)
    await mint(s, { value: 199n })
    expect(await s.minter.getPrice(1)).to.equal(200)
    await time.setNextBlockTimestamp(start + 60)
    await mint(s, { value: 200n })
    expect(await s.minter.getPrice(1)).to.equal(201)
  })

  it("applies the variant clock after excluded airdrops and stops at the final token", async function () {
    const s = await loadFixture(stack)
    const start = (await time.latest()) + 40
    await addCollection(s, 1, { supply: 4, period: 17, start, end: start + 3600 })
    await s.minter.airDropTokens([s.artist], ["0"], [1], 1, [2])
    await s.minter.excludeTokensOrResetLD(1, 1, 2)

    // Root takes a future auction start. Hardhat takes an absolute deadline.
    const auctionTime = start + 1000
    const issue = () => s.minter.mintAndAuction(s.owner, "0", 1, 1, auctionTime)
    for (const [offset, id] of [[0, first + 2n], [17, first + 3n]]) {
      const slot = start + offset
      await time.setNextBlockTimestamp(slot - 1)
      if (!rootTree) {
        await expect(issue()).to.be.revertedWith("1 mint/period")
        await time.setNextBlockTimestamp(slot)
      }
      await expect(issue()).not.to.be.reverted
      expect(await s.minter.lastMintDate(1)).to.equal(rootTree ? 0 : slot)
      expect(await s.core.ownerOf(id)).to.equal(s.owner.address)
      expect(await s.minter.getAuctionStatus(id)).to.equal(true)
      expect(await s.minter.getAuctionEndTime(id)).to.equal(rootTree ? auctionTime + 600 : auctionTime)
    }

    await time.setNextBlockTimestamp(start + 34)
    await expect(issue()).to.be.revertedWith("No supply")
    expect(await s.core.viewCirSupply(1)).to.equal(4)
    expect(await s.minter.getAuctionStatus(first + 4n)).to.equal(false)
  })
})
