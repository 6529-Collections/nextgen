const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, addCollection, mint } = require("./fixtures/collection")

async function twoSales() {
  const s = await loadFixture(sale)
  await addCollection(s, 2, { start: s.start, end: s.end })
  await mint(s)
  await mint(s, { id: 2 })
  const [, , , , teamA, teamB] = await ethers.getSigners()
  await s.minter.setPrimaryAndSecondarySplits(1, 75, 25, 90, 10)
  const propose = (a, b, c) => s.minter.proposePrimaryAddressesAndPercentages(
    1, s.artist, s.buyer, s.recipient, a, b, c)
  await propose(50, 20, 5)
  await s.minter.proposeSecondaryAddressesAndPercentages(1, s.artist, s.buyer, s.recipient, 60, 20, 10)
  return { ...s, teamA, teamB, propose }
}

async function expectRefused(s, share) {
  await expect(s.minter.payArtist(1, s.teamA, s.teamB, 100 - share, 0)).to.be.revertedWith("Change percentages")
  expect(await s.minter.collectionTotalAmount(1)).to.equal(1000)
  expect(await s.minter.collectionTotalAmount(2)).to.equal(1000)
  expect(await ethers.provider.getBalance(s.minter)).to.equal(2000)
  // The approved 50, 20 and 5 percent still settle with the remaining 25.
  await expect(s.minter.payArtist(1, s.teamA, s.teamB, 15, 10)).to.changeEtherBalances(
    [s.minter, s.artist, s.buyer, s.recipient, s.teamA, s.teamB], [-1000, 500, 200, 50, 150, 100])
  expect(await s.minter.collectionTotalAmount(2)).to.equal(1000)
}

describe("Payout shares", function () {
  for (const share of [50, 90]) {
    it(`refuses an approved proposal after the artist share changes from 75 to ${share}`, async function () {
      const s = await loadFixture(twoSales)
      await s.minter.acceptAddressesAndPercentages(1, true, true)
      await s.minter.setPrimaryAndSecondarySplits(1, share, 100 - share, 90, 10)
      await expectRefused(s, share)
    })
  }

  it("refuses a proposal approved after the artist share changed", async function () {
    const s = await loadFixture(twoSales)
    await s.minter.setPrimaryAndSecondarySplits(1, 50, 50, 90, 10)
    await s.minter.acceptAddressesAndPercentages(1, true, true)
    await expectRefused(s, 50)
  })

  it("pays a fresh proposal for the changed share from its own collection only", async function () {
    const s = await loadFixture(twoSales)
    await s.minter.acceptAddressesAndPercentages(1, true, true)
    await s.minter.setPrimaryAndSecondarySplits(1, 50, 50, 90, 10)
    await s.minter.acceptAddressesAndPercentages(1, false, true)
    await s.propose(30, 15, 5)
    await s.minter.acceptAddressesAndPercentages(1, true, true)
    await expect(s.minter.payArtist(1, s.teamA, s.teamB, 30, 20)).to.changeEtherBalances(
      [s.minter, s.artist, s.buyer, s.recipient, s.teamA, s.teamB], [-1000, 300, 150, 50, 300, 200])
    expect(await s.minter.collectionTotalAmount(2)).to.equal(1000)
  })
})
