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
      const accepted = bid(s, s.buyer, 1000)
      await expect(accepted).not.to.be.reverted
      await expect(accepted).to.emit(s.auction, "Participate").withArgs(s.buyer.address, first, 1000)
    })
  } else {
    it("Hardhat requires at least 600 seconds and accepts bids immediately", async function () {
      const s = await loadFixture(sale)
      const now = (await time.latest()) + 20
      await s.auction.setCollectionAuctionData(1, 1000, 5, 120, s.recipient, true)
      await time.setNextBlockTimestamp(now)
      await expect(s.minter.mintAndAuction(s.owner, "0", 1, 1, now + 599)).to.be.revertedWithoutReason()
      await time.setNextBlockTimestamp(now + 1)
      await expect(s.minter.mintAndAuction(s.owner, "0", 1, 1, now + 601)).not.to.be.reverted
      expect(await s.minter.getAuctionEndTime(first)).to.equal(now + 601)
      await expect(bid(s, s.buyer, 1000)).to.emit(s.auction, "Participate")
        .withArgs(s.buyer.address, first, 1000)
    })
  }

  it("accepts bids at the extension boundary and the deadline", async function () {
    const s = await loadFixture(listed)
    await time.setNextBlockTimestamp(s.closes - 120)
    await expect(bid(s, s.artist, 1000)).not.to.be.reverted
    const deadline = rootTree ? s.closes + 120 : s.closes
    expect(await s.minter.getAuctionEndTime(first)).to.equal(deadline)
    await time.setNextBlockTimestamp(deadline)
    await expect(bid(s, s.buyer, 1050)).not.to.be.reverted
    expect(await s.minter.getAuctionEndTime(first)).to.equal(deadline + 120)
  })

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

  it("tracks the leader, escrow and rounded minimum through repeated bids", async function () {
    const s = await loadFixture(listed)
    const { auction, buyer, artist, recipient, core, owner } = s
    const bidders = [buyer, artist]
    let high = 0n
    let leader = ethers.ZeroAddress
    const check = async () => {
      expect(await auction.auctionHighestBid(first)).to.equal(high)
      expect(await auction.auctionHighestBidder(first)).to.equal(leader)
      expect(await ethers.provider.getBalance(auction.target)).to.equal(high)
      expect(await core.ownerOf(first)).to.equal(owner.address)
      expect(await s.minter.getAuctionEndTime(first)).to.equal(s.closes)
    }
    await time.setNextBlockTimestamp(s.opens)
    for (const [i, extra] of [19n, 0n, 1n, 27n, 0n, 5n].entries()) {
      const bidder = bidders[i % 2]
      const threshold = high ? high * 105n / 100n : 1000n
      await expect(bid(s, bidder, threshold - 1n))
        .to.be.revertedWith(i ? "% more than highest bid" : "Equal or Higher than starting bid")
      await check()
      const offer = threshold + extra
      await expect(bid(s, bidder, offer)).to.changeEtherBalances(
        [bidder, bidders[1 - i % 2], auction], [-offer, high, offer - high])
      high = offer
      leader = bidder.address
      await check()
    }
    await time.increaseTo(s.closes)
    await expect(auction.claimAuction(first)).to.changeEtherBalances([auction, recipient], [-high, high])
    expect(await core.ownerOf(first)).to.equal(leader)
    expect(await ethers.provider.getBalance(auction.target)).to.equal(0)
  })

  it("honors a pause and a newly configured opening price", async function () {
    const s = await loadFixture(listed)
    const configure = active => s.auction.setCollectionAuctionData(1, 1234, 7, 5, s.recipient, active)
    await configure(false)
    await time.setNextBlockTimestamp(s.opens)
    await expect(bid(s, s.artist, 1234)).to.be.revertedWith("Set auction data")
    await configure(true)
    await expect(bid(s, s.artist, 1233)).to.be.revertedWith("Equal or Higher than starting bid")
    await bid(s, s.artist, 1234)
    expect(await s.auction.auctionHighestBid(first)).to.equal(1234)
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
