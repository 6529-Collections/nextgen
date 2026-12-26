const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { stack, addCollection, first, mint, rootTree } = require("./fixtures/collection")

// The original five-collection walkthrough, with all steps in one scenario.
// No test in another suite has to run first.
describe("Five collections on one Core", function () {
  it("keeps balances, prices, artwork and auction settlement independent", async function () {
    const s = await loadFixture(stack)
    const { core, admin, minter, auction, owner, artist, buyer, recipient, contracts } = s
    for (const contract of Object.values(contracts)) {
      expect(await ethers.provider.getCode(contract.target)).not.to.equal("0x")
    }
    const eth = ethers.parseEther("1")
    const start = (await time.latest()) - 10_000
    const end = start + 20_000
    const models = [
      { cost: 0 },
      { option: 2, cost: eth, floor: eth / 10n, rate: eth / 10n },
      { option: 3, cost: eth, rate: 10 },
      { option: 2, cost: eth, floor: eth / 10n },
      { cost: 0 },
    ]
    for (const [index, model] of models.entries()) {
      await addCollection(s, index + 1, { ...model, start, end })
    }
    await mint(s, { count: 2, to: artist, value: 0 })
    await mint(s, { id: 2, to: artist, value: eth * 9n / 10n })
    await mint(s, { id: 3, to: artist, value: eth })
    await mint(s, { id: 3, from: owner, to: artist, value: eth * 11n / 10n })
    await minter.airDropTokens([artist, buyer], ['{"tdh":100}', '{"tdh":200}'], [1, 2], 1, [1, 2])
    expect(await core.balanceOf(artist)).to.equal(6)
    expect(await core.balanceOf(buyer)).to.equal(2)
    expect(await core.retrieveTokensAirdroppedPerAddress(1, buyer)).to.equal(2)
    expect(await core.tokenData(first + 2n)).to.equal('{"tdh":100}')
    expect(await core.tokenData(first)).to.equal('"public"')
    expect(await core.retrieveTokenHash(first)).not.to.equal(ethers.ZeroHash)
    expect(await core.tokenURI(first)).to.equal("ipfs://study/10000000000")
    expect(await core.retrieveGenerativeScript(first)).to.include("draw(tokenId);")
    expect(await core.viewColIDforTokenID(first)).to.equal(1)
    expect(await Promise.all([1, 2, 3, 4].map(id => minter.getPrice(id))))
      .to.deep.equal([0n, eth / 10n, eth * 12n / 10n, eth / 10n])

    const token = 5n * first
    const now = await time.latest()
    await admin.registerFunctionAdmin(auction, minter.interface.getFunction("updateAuctionEndTime").selector, true)
    await core.setApprovalForAll(auction, true)
    await auction.setCollectionAuctionData(5, eth, 5, 200, recipient, true)
    for (const offset of [30, 2000, 2000]) {
      await minter.mintAndAuction(owner, "", 1, 5, now + offset + (rootTree ? 0 : 600))
    }
    await time.increaseTo(now + 30)
    const bid = (id, signer, value) => auction.connect(signer).participateToAuction(id, { value })
    for (const low of [0n, eth / 2n]) {
      await expect(bid(token, buyer, low)).to.be.revertedWith("Equal or Higher than starting bid")
    }
    await bid(token, artist, eth)
    await time.increaseTo(now + 580)
    const winning = eth * 105n / 100n
    await bid(token, artist, winning)
    expect(await auction.auctionHighestBid(token)).to.equal(winning)
    expect(await auction.auctionHighestBidder(token)).to.equal(artist.address)
    await expect(auction.claimAuction(token)).to.be.revertedWith("err")
    await time.increaseTo(now + 1000)
    await expect(auction.claimAuction(token)).to.changeEtherBalance(recipient, winning)
    expect(await core.ownerOf(token)).to.equal(artist.address)

    // Preserve the original payout rollback and retry regression.
    await auction.setCollectionAuctionData(5, eth, 5, 200, contracts.hhReentrant, true)
    await time.increaseTo(now + 2000)
    await bid(token + 1n, buyer, eth)
    await bid(token + 2n, buyer, eth)
    await time.increaseTo(now + 3000)
    await expect(contracts.hhReentrant.connect(recipient).attack()).to.be.reverted
    expect(await auction.auctionClaim(token + 1n)).to.equal(false)
    await auction.setCollectionAuctionData(5, eth, 5, 200, recipient, true)
    await auction.claimAuction(token + 1n)
    await expect(auction.claimAuction(token + 1n)).to.be.revertedWith("err")
    expect(await core.ownerOf(token + 1n)).to.equal(buyer.address)
  })
})
