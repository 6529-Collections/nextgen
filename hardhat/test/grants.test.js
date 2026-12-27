const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")

const all = "0x8888888888888888888888888888888888888888"

async function grants() {
  const [owner, manager, target, collection, first, last, left, right] = await ethers.getSigners()
  const d = await ethers.deployContract("DelegationManagementContract")
  const end = BigInt(await time.latest()) + 600n
  const managed = d.connect(manager)
  for (const principal of [first, owner]) {
    await d.connect(principal).registerDelegationAddress(all, manager, end, 998, true, 0)
  }
  const grant = code => managed.registerDelegationAddressUsingSubDelegation(owner, collection, target, end, code, true, 0)
  return { d, owner, target, collection, first, last, left, right, end, managed, grant }
}

async function middleGrant() {
  const state = await grants()
  const { d, collection, target, first, last, left, right, end, grant } = state
  // The managed pair occupies index one in each three-entry list.
  const direct = (registry, delegate) => registry.registerDelegationAddress(collection, delegate, end, 1, true, 0)
  await direct(d, left)
  await direct(d.connect(first), target)
  await grant(1)
  await direct(d, right)
  await direct(d.connect(last), target)
  return state
}

async function checkIndexes(state, revoked) {
  const { d, collection, target, owner, first, last, left, right } = state
  expect(await d.retrieveDelegationAddresses(owner, collection, 1))
    .to.deep.equal((revoked ? [left, right] : [left, target, right]).map(wallet => wallet.address))
  expect(await d.retrieveDelegators(target, collection, 1))
    .to.deep.equal((revoked ? [first, last] : [first, owner, last]).map(wallet => wallet.address))
}

describe("Managed grants", function () {
  it("preserves both indexes when the owner revokes a middle entry", async function () {
    const state = await loadFixture(middleGrant)
    const { d, collection, target } = state
    await checkIndexes(state, false)
    await d.revokeDelegationAddress(collection, target, 1)
    await checkIndexes(state, true)
  })

  it("uses the second global principal for managed registration and revocation", async function () {
    const state = await loadFixture(middleGrant)
    const { managed, owner, collection, target } = state
    await checkIndexes(state, false)
    await managed.revokeDelegationAddressUsingSubdelegation(owner, collection, target, 1)
    await checkIndexes(state, true)
  })

  it("emits no revocation events for an empty forward list", async function () {
    const { d, managed, owner, collection, target } = await loadFixture(grants)
    await expect(d.revokeDelegationAddress(collection, target, 2)).not.to.emit(d, "RevokeDelegation")
    await expect(managed.revokeDelegationAddressUsingSubdelegation(owner, collection, target, 2))
      .not.to.emit(d, "RevokeDelegationUsingSubDelegation")
  })

  it("checks the use case range and each recipient lock before a managed grant", async function () {
    const { d, owner, collection, target, grant } = await loadFixture(grants)
    await expect(grant(0)).to.be.revertedWithoutReason()
    await expect(grant(1000)).to.be.revertedWithoutReason()
    const recipient = d.connect(target)
    // Use case one redirects to a collection lock. Two exercises the separate use case locks.
    for (const scope of [all, collection]) {
      await recipient.setCollectionLock(scope, true)
      await expect(grant(2)).to.be.revertedWithoutReason()
      await recipient.setCollectionLock(scope, false)
      await recipient.setCollectionUsecaseLock(scope, 2, true)
      await expect(grant(2)).to.be.revertedWithoutReason()
      await recipient.setCollectionUsecaseLock(scope, 2, false)
    }
    await grant(2)
    expect(await d.retrieveDelegators(target, collection, 2)).to.deep.equal([owner.address])
  })
})
