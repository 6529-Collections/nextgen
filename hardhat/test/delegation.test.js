const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first } = require("./fixtures/collection")

const all = "0x8888888888888888888888888888888888888888"

describe("Delegation registry", function () {
  it("indexes both parties, token scope and active dates", async function () {
    const { buyer, recipient, core, delegation, end } = await loadFixture(sale)
    const d = delegation.connect(buyer)
    await d.registerDelegationAddress(core, recipient, end, 2, false, first)
    expect(await d.retrieveTokenStatus(buyer, core, recipient, 2, first)).to.equal(true)
    expect(await d.retrieveTokenStatus(buyer, core, recipient, 2, first + 1n)).to.equal(false)
    expect(await d.retrieveDelegationAddressesTokensIDsandExpiredDates(buyer, core, 2))
      .to.deep.equal([[recipient.address], [BigInt(end)], [false], [first]])
    expect(await d.retrieveDelegatorsTokensIDsandExpiredDates(recipient, core, 2))
      .to.deep.equal([[buyer.address], [BigInt(end)], [false], [first]])
    expect(await d.retrieveMostRecentDelegation(buyer, core, 2)).to.equal(recipient.address)
    expect(await d.retrieveMostRecentDelegator(recipient, core, 2)).to.equal(buyer.address)
    expect(await d.retrieveStatusOfMostRecentDelegation(buyer, core, recipient, 2)).to.equal(true)
    expect(await d.retrieveActiveDelegations(buyer, core, end - 1, 2)).to.deep.equal([recipient.address])
    expect(await d.retrieveActiveDelegators(recipient, core, end - 1, 2)).to.deep.equal([buyer.address])
    // The array keeps one slot per registration, including expired entries.
    expect(await d.retrieveActiveDelegations(buyer, core, end, 2)).to.deep.equal([ethers.ZeroAddress])
    expect(await d.retrieveStatusOfActiveDelegator(buyer, core, recipient, end + 1, 2)).to.equal(false)
  })

  it("replaces a delegate and revokes both sides of a batch", async function () {
    const { buyer, recipient, artist, core, delegation, end } = await loadFixture(sale)
    const d = delegation.connect(buyer)
    await d.batchDelegations([core, all], [recipient, artist], [end, end], [2, 1], [true, true], [0, 0])
    await d.updateDelegationAddress(core, recipient, artist, end, 2, true, 0)
    expect(await d.retrieveDelegators(recipient, core, 2)).to.deep.equal([])
    expect(await d.retrieveDelegationAddresses(buyer, core, 2)).to.deep.equal([artist.address])
    expect(await d.retrieveDelegationAddressStatusOfDelegation(artist, all, 1)).to.equal(true)
    await d.batchRevocations([core, all], [artist, artist], [2, 1])
    expect(await d.retrieveDelegatorStatusOfDelegation(buyer, core, 2)).to.equal(false)
    expect(await d.retrieveDelegators(artist, all, 1)).to.deep.equal([])
  })

  it("honors a recipient's global, collection and use-case locks", async function () {
    const { buyer, recipient, core, delegation, end } = await loadFixture(sale)
    const d = delegation.connect(recipient)
    const grant = () => delegation.connect(buyer).registerDelegationAddress(core, recipient, end, 2, true, 0)
    await d.setGlobalLock(true)
    expect(await d.retrieveGlobalLockStatus(recipient)).to.equal(true)
    expect(await d.retrieveCollectionLockStatus(all, recipient)).to.equal(true)
    // Use case 1 reads only the requested scope. The grant still checks the global lock.
    expect(await d.retrieveCollectionUseCaseLockStatusOneCall(core, recipient, 1)).to.equal(false)
    expect(await d.retrieveCollectionUseCaseLockStatusOneCall(all, recipient, 1)).to.equal(true)
    await expect(grant()).to.be.revertedWithoutReason()
    await d.setGlobalLock(false)
    await d.setCollectionLock(core, true)
    expect(await d.retrieveCollectionLockStatus(core, recipient)).to.equal(true)
    await expect(grant()).to.be.revertedWithoutReason()
    await d.setCollectionLock(core, false)
    await d.setCollectionUsecaseLock(all, 2, true)
    expect(await d.retrieveCollectionUseCaseLockStatusOneCall(core, recipient, 2)).to.equal(true)
    await expect(grant()).to.be.revertedWithoutReason()
    await d.setCollectionUsecaseLock(all, 2, false)
    await grant()
    expect(await d.retrieveGlobalStatusOfDelegation(buyer, core, recipient, 2)).to.equal(true)
  })

  it("allows a designated manager to grant and revoke a collection delegation", async function () {
    const { buyer, artist, recipient, core, delegation, end } = await loadFixture(sale)
    const manager = delegation.connect(artist)
    expect(await manager.retrieveSubDelegationStatus(buyer, core, artist)).to.equal(false)
    await delegation.connect(buyer).registerDelegationAddress(core, artist, end, 998, true, 0)
    expect(await manager.retrieveSubDelegationStatus(buyer, core, artist)).to.equal(true)
    await manager.registerDelegationAddressUsingSubDelegation(buyer, core, recipient, end, 2, true, 0)
    expect(await manager.retrieveGlobalStatusOfDelegation(buyer, core, recipient, 2)).to.equal(true)
    await manager.revokeDelegationAddressUsingSubdelegation(buyer, core, recipient, 2)
    expect(await manager.retrieveGlobalStatusOfDelegation(buyer, core, recipient, 2)).to.equal(false)
  })

  it("replays expiry and revocation for multiple token grants in both indexes", async function () {
    const { delegation, core, buyer, recipient, end } = await loadFixture(sale)
    const d = delegation.connect(buyer)
    const grants = [end - 50, end, end + 100]
    for (const [i, expiry] of grants.entries()) {
      await d.registerDelegationAddress(core, recipient, expiry, 2, false, first + BigInt(i))
    }
    const ids = grants.map((_, i) => first + BigInt(i))
    const snapshot = address => [grants.map(() => address), grants.map(BigInt), grants.map(() => false), ids]
    expect(await d.retrieveDelegationAddressesTokensIDsandExpiredDates(buyer, core, 2))
      .to.deep.equal(snapshot(recipient.address))
    expect(await d.retrieveDelegatorsTokensIDsandExpiredDates(recipient, core, 2))
      .to.deep.equal(snapshot(buyer.address))
    for (const date of [end - 51, end - 50, end, end + 100]) {
      const count = grants.filter(expiry => expiry > date).length
      const active = values => values.filter(value => value !== ethers.ZeroAddress)
      expect(active(await d.retrieveActiveDelegations(buyer, core, date, 2)))
        .to.deep.equal(Array(count).fill(recipient.address))
      expect(active(await d.retrieveActiveDelegators(recipient, core, date, 2)))
        .to.deep.equal(Array(count).fill(buyer.address))
      expect(await d.retrieveStatusOfActiveDelegator(buyer, core, recipient, date, 2)).to.equal(count > 0)
    }
    await d.revokeDelegationAddress(core, recipient, 2)
    expect(await d.retrieveDelegationAddressesTokensIDsandExpiredDates(buyer, core, 2))
      .to.deep.equal([[], [], [], []])
    expect(await d.retrieveDelegatorsTokensIDsandExpiredDates(recipient, core, 2))
      .to.deep.equal([[], [], [], []])
    expect(await d.retrieveActiveDelegations(buyer, core, end - 51, 2)).to.deep.equal([])
    expect(await d.retrieveActiveDelegators(recipient, core, end - 51, 2)).to.deep.equal([])
    for (const token of ids) expect(await d.retrieveTokenStatus(buyer, core, recipient, 2, token)).to.equal(false)
  })

  it("applies use-case limits, collection locks and batch size limits", async function () {
    const { delegation, core, buyer, recipient, end } = await loadFixture(sale)
    const d = delegation.connect(buyer)
    const grant = code => d.registerDelegationAddress(core, recipient, end, code, true, 0)
    await expect(grant(0)).to.be.revertedWithoutReason()
    await expect(grant(1000)).to.be.revertedWithoutReason()
    await d.updateUseCaseCounter()
    await grant(1000)
    expect(await d.retrieveGlobalStatusOfDelegation(buyer, core, recipient, 1000)).to.equal(true)
    for (const code of [1, 2]) {
      await delegation.connect(recipient).setCollectionUsecaseLock(core, code, true)
      expect(await d.retrieveCollectionUseCaseLockStatus(core, recipient, code)).to.equal(true)
      expect(await d.retrieveCollectionUseCaseLockStatusOneCall(core, recipient, code)).to.equal(true)
      await expect(grant(code)).to.be.revertedWithoutReason()
      await delegation.connect(recipient).setCollectionUsecaseLock(core, code, false)
      await grant(code)
    }
    const six = x => Array(6).fill(x)
    await expect(d.batchDelegations(six(core), six(recipient), six(end), six(2), six(true), six(0)))
      .to.be.revertedWithoutReason()
    await expect(d.batchRevocations(six(core), six(recipient), six(2))).to.be.revertedWithoutReason()
    expect(await d.retrieveDelegationAddresses(buyer, core, 2)).to.deep.equal([recipient.address])
  })

  it("uses a global manager until the manager grant is revoked", async function () {
    const { delegation, buyer, artist, recipient, core, end } = await loadFixture(sale)
    const d = delegation.connect(buyer)
    const manager = delegation.connect(artist)
    const grant = () => manager.registerDelegationAddressUsingSubDelegation(buyer, core, recipient, end, 2, false, first)
    const revoke = () => manager.revokeDelegationAddressUsingSubdelegation(buyer, core, recipient, 2)
    await expect(grant()).to.be.revertedWithoutReason()
    await d.registerDelegationAddress(all, artist, end, 998, true, 0)
    await grant()
    expect(await d.retrieveTokenStatus(buyer, core, recipient, 2, first)).to.equal(true)
    await revoke()
    await d.revokeDelegationAddress(all, artist, 998)
    await expect(grant()).to.be.revertedWithoutReason()
    await expect(revoke()).to.be.revertedWithoutReason()
    expect(await d.retrieveGlobalStatusOfDelegation(buyer, core, recipient, 2)).to.equal(false)
  })

  it("tracks the most recent parties before and after removing a repeated grant", async function () {
    const { buyer, artist, recipient, core, delegation, end } = await loadFixture(sale)
    const latest = async (delegate, grantor) => {
      expect(await delegation.retrieveMostRecentDelegation(buyer, core, 2)).to.equal(delegate)
      expect(await delegation.retrieveMostRecentDelegator(recipient, core, 2)).to.equal(grantor)
    }
    await latest(ethers.ZeroAddress, ethers.ZeroAddress)
    const d = delegation.connect(buyer)
    await d.registerDelegationAddress(core, artist, end, 2, true, 0)
    await delegation.connect(artist).registerDelegationAddress(core, recipient, end, 2, true, 0)
    for (const token of [first, first + 1n]) {
      await d.registerDelegationAddress(core, recipient, end, 2, false, token)
    }
    await latest(recipient.address, buyer.address)
    await d.revokeDelegationAddress(core, recipient, 2)
    await latest(artist.address, artist.address)
    expect(await d.retrieveStatusOfActiveDelegator(buyer, core, recipient, end - 10, 2)).to.equal(false)
    expect(await d.retrieveStatusOfActiveDelegator(buyer, core, artist, end - 10, 2)).to.equal(true)
  })

  it("recognizes reciprocal links across all collection scopes and clears each pair", async function () {
    const { buyer, recipient, core, delegation, end } = await loadFixture(sale)
    for (const [left, right] of [[core, core], [all, core], [all, all]]) {
      await delegation.connect(buyer).registerDelegationAddress(left, recipient, end, 999, true, 0)
      await delegation.connect(recipient).registerDelegationAddress(right, buyer, end, 999, true, 0)
      expect(await delegation.checkConsolidationStatus(buyer, recipient, core)).to.equal(true)
      await delegation.connect(recipient).revokeDelegationAddress(right, buyer, 999)
      expect(await delegation.checkConsolidationStatus(buyer, recipient, core)).to.equal(false)
      await delegation.connect(buyer).revokeDelegationAddress(left, recipient, 999)
    }
  })

  it("requires reciprocal consolidation and accepts an all-collections counterpart", async function () {
    const { buyer, recipient, core, delegation, end } = await loadFixture(sale)
    await delegation.connect(buyer).registerDelegationAddress(core, recipient, end, 999, true, 0)
    expect(await delegation.checkConsolidationStatus(buyer, recipient, core)).to.equal(false)
    await delegation.connect(recipient).registerDelegationAddress(all, buyer, end, 999, true, 0)
    expect(await delegation.checkConsolidationStatus(buyer, recipient, core)).to.equal(true)
  })
})
