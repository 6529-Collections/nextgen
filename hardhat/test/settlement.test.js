const { expect } = require("chai")
const { ethers } = require("hardhat")
const { time, loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { first, sale, mint, rootTree } = require("./fixtures/collection")

async function listed() {
  const s = await loadFixture(sale)
  const { admin, minter, auction, core, owner, recipient } = s
  const opens = (await time.latest()) + 100
  const closes = opens + 600
  await admin.registerFunctionAdmin(auction, minter.interface.getFunction("updateAuctionEndTime").selector, true)
  await auction.setCollectionAuctionData(1, 1000, 5, 120, recipient, true)
  await minter.mintAndAuction(owner, "0", 1, 1, rootTree ? opens : closes)
  await core.approve(auction, first)
  return { ...s, opens, closes }
}

function bid(s, bidder, value) {
  return s.auction.connect(bidder).participateToAuction(first, { value })
}

describe("Auction", function () {
  if (rootTree) {
    it("root stores the start and opens bidding exactly then", async function () {
      const s = await loadFixture(listed)
      expect(await s.minter.getAuctionStartTime(first)).to.equal(s.opens)
      expect(await s.minter.getAuctionEndTime(first)).to.equal(s.closes)
      await time.setNextBlockTimestamp(s.opens - 1)
      await expect(bid(s, s.buyer, 1000)).to.be.revertedWith("No Active Auction")
      await time.setNextBlockTimestamp(s.opens)
      await expect(bid(s, s.buyer, 1000)).to.emit(s.auction, "Participate")
        .withArgs(s.buyer.address, first, 1000)
    })
  } else {
    it("Hardhat requires at least 600 seconds and accepts bids immediately", async function () {
      const s = await loadFixture(sale)
      const now = (await time.latest()) + 20
      await s.auction.setCollectionAuctionData(1, 1000, 5, 120, s.recipient, true)
      await time.setNextBlockTimestamp(now)
      await expect(s.minter.mintAndAuction(s.owner, "0", 1, 1, now + 599)).to.be.revertedWithoutReason()
      await time.setNextBlockTimestamp(now + 1)
      await s.minter.mintAndAuction(s.owner, "0", 1, 1, now + 601)
      expect(await s.minter.getAuctionEndTime(first)).to.equal(now + 601)
      await expect(bid(s, s.buyer, 1000)).to.emit(s.auction, "Participate")
        .withArgs(s.buyer.address, first, 1000)
    })
  }

  it("refunds the displaced bidder, extends the deadline and settles once", async function () {
    const s = await loadFixture(listed)
    await time.setNextBlockTimestamp(s.opens)
    await bid(s, s.artist, 1000)
    await expect(bid(s, s.buyer, 1049)).to.be.revertedWith("% more than highest bid")
    expect(await s.minter.getAuctionEndTime(first)).to.equal(s.closes)
    await time.setNextBlockTimestamp(s.closes - 30)
    await expect(bid(s, s.buyer, 1050)).to.changeEtherBalances(
      [s.artist, s.buyer, s.auction], [1000, -1050, 50])
    const extended = s.closes + (rootTree ? 120 : 90)
    expect(await s.minter.getAuctionEndTime(first)).to.equal(extended)
    await time.setNextBlockTimestamp(extended)
    await expect(s.auction.claimAuction(first)).to.be.revertedWith("err")
    await time.setNextBlockTimestamp(extended + 1)
    await expect(bid(s, s.artist, 2000)).to.be.revertedWith("No Active Auction")
    await expect(s.auction.connect(s.artist).claimAuction(first)).to.emit(s.auction, "ClaimAuction")
      .withArgs(first, 1050)
    expect(await s.core.ownerOf(first)).to.equal(s.buyer.address)
    expect(await ethers.provider.getBalance(s.auction.target)).to.equal(0)
    expect(await s.auction.auctionClaim(first)).to.equal(true)
    await expect(s.auction.claimAuction(first)).to.be.revertedWith("err")
  })

  it("leaves an unbid token with the seller", async function () {
    const s = await loadFixture(listed)
    await time.increaseTo(s.closes)
    await expect(s.auction.claimAuction(first)).to.be.revertedWith("No bids")
    expect(await s.core.ownerOf(first)).to.equal(s.owner.address)
  })
})

describe("Primary proceeds", function () {
  it("requires two proposals, approves the artist split and pays all five recipients once", async function () {
    const s = await loadFixture(sale)
    const { minter, artist, buyer, recipient } = s
    const [, , , , teamA, teamB] = await ethers.getSigners()
    await mint(s, { count: 3 })
    await expect(minter.setPrimaryAndSecondarySplits(1, 75, 26, 90, 10))
      .to.be.revertedWith("splits need to be 100%")
    await minter.setPrimaryAndSecondarySplits(1, 75, 25, 90, 10)
    const proposal = (pct) => minter.connect(artist)
      .proposePrimaryAddressesAndPercentages(1, artist, buyer, recipient, pct, 20, 5)
    await expect(proposal(49)).to.be.revertedWith("Check %")
    await proposal(50)
    await expect(minter.acceptAddressesAndPercentages(1, true, true)).to.be.revertedWith("Propose Addresses")
    await minter.connect(artist).proposeSecondaryAddressesAndPercentages(1, artist, buyer, recipient, 60, 20, 10)
    const pay = (last) => minter.payArtist(1, teamA, teamB, 15, last)
    await expect(pay(10)).to.be.revertedWith("Accept Royalties")
    await minter.acceptAddressesAndPercentages(1, true, true)
    await expect(proposal(50)).to.be.revertedWith("Already approved")
    await expect(pay(9)).to.be.revertedWith("Change percentages")
    await expect(pay(10)).to.changeEtherBalances(
      [minter, artist, buyer, recipient, teamA, teamB], [-3000, 1500, 600, 150, 450, 300])
    expect(await minter.collectionTotalAmount(1)).to.equal(0)
    await expect(pay(10)).to.be.revertedWith("Collection Balance must be grater than 0")
  })
})
