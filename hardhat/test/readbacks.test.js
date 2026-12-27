const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first } = require("./fixtures/collection")

describe("Delegation readbacks", function () {
  it("matches packed lookup keys and reports the first grant on both sides", async function () {
    const { delegation: d, core, buyer, recipient, end } = await loadFixture(sale)
    expect(await d.retrieveLocalHash(buyer, core, 2)).to.equal(ethers.solidityPackedKeccak256(
      ["address", "address", "uint256"], [buyer.address, core.target, 2]))
    expect(await d.retrieveGlobalHash(buyer, core, recipient, 2)).to.equal(ethers.solidityPackedKeccak256(
      ["address", "address", "address", "uint256"], [buyer.address, core.target, recipient.address, 2]))

    expect(await d.retrieveDelegatorStatusOfDelegation(buyer, core, 2)).to.equal(false)
    expect(await d.retrieveDelegationAddressStatusOfDelegation(recipient, core, 2)).to.equal(false)
    expect(await d.retrieveStatusOfActiveDelegator(buyer, core, recipient, end - 1, 2)).to.equal(false)
    await d.connect(buyer).registerDelegationAddress(core, recipient, end, 2, true, 0)
    expect(await d.retrieveDelegatorStatusOfDelegation(buyer, core, 2)).to.equal(true)
    expect(await d.retrieveDelegationAddressStatusOfDelegation(recipient, core, 2)).to.equal(true)
  })

  it("keeps repeated grants aligned by scope and filters at exact expiry", async function () {
    const { delegation: d, core, buyer, recipient, owner, end } = await loadFixture(sale)
    await d.connect(buyer).registerDelegationAddress(core, recipient, end, 2, true, 0)
    await d.connect(buyer).registerDelegationAddress(core, recipient, end + 1, 2, false, first)
    await d.connect(owner).registerDelegationAddress(core, recipient, end + 2, 2, false, first + 1n)

    expect(await d.retrieveTokenStatus(buyer, core, recipient, 2, 0)).to.equal(false)
    expect(await d.retrieveTokenStatus(buyer, core, recipient, 2, first)).to.equal(true)
    expect(await d.retrieveDelegationAddressesTokensIDsandExpiredDates(buyer, core, 2)).to.deep.equal([
      [recipient.address, recipient.address], [BigInt(end), BigInt(end + 1)], [true, false], [0n, first],
    ])
    expect(await d.retrieveDelegatorsTokensIDsandExpiredDates(recipient, core, 2)).to.deep.equal([
      [buyer.address, buyer.address, owner.address], [BigInt(end), BigInt(end + 1), BigInt(end + 2)],
      [true, false, false], [0n, first, first + 1n],
    ])
    expect(await d.retrieveActiveDelegations(buyer, core, end, 2))
      .to.deep.equal([recipient.address, ethers.ZeroAddress])
    expect(await d.retrieveActiveDelegators(recipient, core, end, 2))
      .to.deep.equal([buyer.address, owner.address, ethers.ZeroAddress])
    expect(await d.retrieveStatusOfActiveDelegator(owner, core, recipient, end, 2)).to.equal(true)
    expect(await d.retrieveStatusOfActiveDelegator(buyer, core, recipient, end + 1, 2)).to.equal(false)
  })

  it("finds the newest registration after revocation reorders both indexes", async function () {
    const { delegation: d, core, buyer, recipient, owner, artist, end } = await loadFixture(sale)
    const peers = [recipient, artist, owner, (await ethers.getSigners())[4], recipient]
    for (const peer of peers) {
      await d.connect(buyer).registerDelegationAddress(core, peer, end, 2, true, 0)
      await d.connect(peer).registerDelegationAddress(core, buyer, end, 2, true, 0)
    }
    expect(await d.retrieveMostRecentDelegation(buyer, core, 2)).to.equal(recipient.address)
    expect(await d.retrieveMostRecentDelegator(buyer, core, 2)).to.equal(recipient.address)
    // Swap the last recipient into the artist's slot ahead of two older grants.
    await d.connect(buyer).revokeDelegationAddress(core, artist, 2)
    await d.connect(artist).revokeDelegationAddress(core, buyer, 2)
    const expected = [recipient.address, recipient.address, owner.address, peers[3].address]
    expect(await d.retrieveDelegationAddresses(buyer, core, 2)).to.deep.equal(expected)
    expect(await d.retrieveDelegators(buyer, core, 2)).to.deep.equal(expected)
    expect(await d.retrieveMostRecentDelegation(buyer, core, 2)).to.equal(recipient.address)
    expect(await d.retrieveMostRecentDelegator(buyer, core, 2)).to.equal(recipient.address)
  })
})
