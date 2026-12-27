const { expect } = require("chai")
const { ethers, network } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")

async function registry() {
  const [owner, manager, other, collection, ...wallets] = await ethers.getSigners()
  const d = await ethers.deployContract("DelegationManagementContract")
  const end = BigInt(await time.latest()) + 600n
  return { d, owner, manager, other, collection: collection.address, end,
    delegates: wallets.slice(0, 5).map(wallet => wallet.address) }
}

describe("Registry boundaries", function () {
  it("indexes and revokes five grants with tied dates and mixed token scopes", async function () {
    const { d, owner, collection, delegates, end } = await loadFixture(registry)
    const collections = Array(5).fill(collection)
    const codes = Array(5).fill(2)
    const expiry = [end, end + 1n, end - 1n, end + 2n, end]
    const allTokens = [false, true, false, false, false]
    const ids = [0n, 17n, 2n, 3n, ethers.MaxUint256]
    const tx = await d.batchDelegations(collections, delegates, expiry, codes, allTokens, ids)
    // The event preserves the input. A grant covering all tokens stores zero.
    await expect(tx).to.emit(d, "RegisterDelegation").withArgs(owner.address, collection, delegates[1], 2, true, 17)
    expect(await d.retrieveDelegationAddressesTokensIDsandExpiredDates(owner, collection, 2))
      .to.deep.equal([delegates, expiry, allTokens, [0n, 0n, 2n, 3n, ethers.MaxUint256]])
    expect(await d.retrieveTokenStatus(owner, collection, delegates[0], 2, 0)).to.equal(true)
    expect(await d.retrieveTokenStatus(owner, collection, delegates[1], 2, 0)).to.equal(false)
    expect(await d.retrieveMostRecentDelegation(owner, collection, 2)).to.equal(delegates[4])
    expect(await d.retrieveActiveDelegations(owner, collection, end, 2))
      .to.deep.equal([delegates[1], delegates[3], ...Array(3).fill(ethers.ZeroAddress)])
    await d.batchRevocations(collections, delegates, codes)
    expect(await d.retrieveDelegationAddresses(owner, collection, 2)).to.deep.equal([])
    for (const delegate of delegates) {
      expect(await d.retrieveDelegators(delegate, collection, 2)).to.deep.equal([])
    }
  })

  it("picks the last indexed principal on a tie and filters by expiry separately", async function () {
    const { d, owner, other, collection, delegates: [target], end } = await loadFixture(registry)
    // Mine both registrations in one local block, then read actual index order.
    await network.provider.send("evm_setAutomine", [false])
    try {
      await d.registerDelegationAddress(collection, target, end, 2, true, 0, { gasLimit: 1500000 })
      await d.connect(other).registerDelegationAddress(collection, target, end + 1n, 2, true, 0, { gasLimit: 1500000 })
      await network.provider.send("evm_mine")
    } finally {
      await network.provider.send("evm_setAutomine", [true])
    }
    const principals = await d.retrieveDelegators(target, collection, 2)
    expect([...principals]).to.have.members([owner.address, other.address])
    expect(await d.retrieveMostRecentDelegator(target, collection, 2)).to.equal(principals[1])
    expect(await d.retrieveActiveDelegators(target, collection, end, 2))
      .to.deep.equal([other.address, ethers.ZeroAddress])
  })

  it("removes repeated managed grants while preserving neighboring index entries", async function () {
    const { d, owner, manager, other, collection, delegates: [target, neighbor], end } = await loadFixture(registry)
    await d.connect(other).registerDelegationAddress(collection, manager, end, 998, true, 0)
    await d.registerDelegationAddress(collection, manager, end, 998, true, 0)
    expect(await d.retrieveSubDelegationStatus(owner, collection, manager)).to.equal(true)
    const managed = d.connect(manager)
    const grant = id => managed.registerDelegationAddressUsingSubDelegation(owner, collection, target, end, 999, false, id)
    await expect(grant(7)).to.emit(d, "RegisterDelegationUsingSubDelegation")
      .withArgs(owner.address, manager.address, collection, target, 999, false, 7)
    await d.registerDelegationAddress(collection, neighbor, end, 999, true, 0)
    await d.connect(other).registerDelegationAddress(collection, target, end, 999, true, 0)
    await grant(8)
    expect(await d.retrieveTokenStatus(owner, collection, target, 999, 8)).to.equal(true)
    await expect(managed.revokeDelegationAddressUsingSubdelegation(owner, collection, target, 999))
      .to.emit(d, "RevokeDelegationUsingSubDelegation").withArgs(owner.address, manager.address, collection, target, 999)
    expect(await d.retrieveGlobalStatusOfDelegation(owner, collection, target, 999)).to.equal(false)
    expect(await d.retrieveDelegationAddresses(owner, collection, 999)).to.deep.equal([neighbor])
    expect(await d.retrieveDelegators(target, collection, 999)).to.deep.equal([other.address])
  })

  it("reports replacement in order and changes the use case ceiling only on request", async function () {
    const { d, owner, collection, delegates: [old, next], end } = await loadFixture(registry)
    await d.registerDelegationAddress(collection, old, end, 1, true, 0)
    const tx = await d.updateDelegationAddress(collection, old, next, end + 1n, 1, false, 21)
    const { logs } = await tx.wait()
    expect(logs.map(log => log.fragment.name)).to.deep.equal(["RevokeDelegation", "RegisterDelegation", "UpdateDelegation"])
    expect([...logs[2].args]).to.deep.equal([owner.address, collection, old, next, 1n, false, 21n])
    expect(await d.retrieveDelegatorsTokensIDsandExpiredDates(next, collection, 1))
      .to.deep.equal([[owner.address], [end + 1n], [false], [21n]])
    expect(await d.useCaseCounter()).to.equal(999)
    await d.updateUseCaseCounter()
    expect(await d.useCaseCounter()).to.equal(1000)
  })
})
