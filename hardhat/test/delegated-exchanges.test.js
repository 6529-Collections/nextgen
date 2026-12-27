const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first, price, addCollection, mint } = require("./fixtures/collection")

async function exchange() {
  const s = await loadFixture(sale)
  const { core, minter, buyer, artist, recipient, delegation, start, end } = s
  await addCollection(s, 2, { start, end })
  await mint(s, { count: 4 })
  await minter.initializeExternalBurnOrSwap(core, 1, 2, first, first + 3n, recipient, true)
  const swap = id => minter.connect(artist)
    .burnOrSwapExternalToMint(core, 1, id, 2, "42", [], 0, { value: price })
  return { ...s, swap, grants: delegation.connect(buyer) }
}

describe("Delegated exchanges", function () {
  it("accepts either use case independently at global and collection scope", async function () {
    const { core, minter, buyer, artist, recipient, grants, end, swap } = await loadFixture(exchange)
    const all = "0x8888888888888888888888888888888888888888"
    await core.connect(buyer).setApprovalForAll(minter, true)
    const cases = [[all, 1], [all, 2], [core, 1], [core, 2]]
    for (const [index, [scope, code]] of cases.entries()) {
      const id = first + BigInt(index)
      await expect(swap(id)).to.be.revertedWith("No delegation")
      await grants.registerDelegationAddress(scope, artist, end, code, true, 0)
      await expect(swap(id)).not.to.be.reverted
      expect(await core.ownerOf(id)).to.equal(recipient.address)
      expect(await core.ownerOf(first + id)).to.equal(buyer.address)
      await grants.revokeDelegationAddress(scope, artist, code)
    }
    expect(await core.retrieveTokensMintedPublicPerAddress(2, buyer)).to.equal(4)
    expect(await core.retrieveTokensMintedPublicPerAddress(2, artist)).to.equal(0)
    expect(await core.retrieveTokensMintedALPerAddress(2, buyer)).to.equal(0)
  })

  it("requires separate token approval and credits the owner's allowlist count", async function () {
    const { core, minter, buyer, artist, grants, end, swap } = await loadFixture(exchange)
    const leaf = ethers.keccak256(ethers.solidityPackedKeccak256(["uint256", "string"], [first, "42"]))
    await minter.setCollectionPhases(2, end - 200, end - 100, end - 100, end, leaf)
    await grants.registerDelegationAddress(core, artist, end, 2, true, 0)
    await time.setNextBlockTimestamp(end - 200)
    await expect(swap(first)).to.be.revertedWith("ERC721: caller is not token owner or approved")
    await core.connect(buyer).approve(minter, first)
    await expect(swap(first)).to.changeEtherBalances([artist, buyer, minter], [-price, 0, price])
    expect(await core.getApproved(first)).to.equal(ethers.ZeroAddress)
    expect(await core.ownerOf(first * 2n)).to.equal(buyer.address)
    expect(await core.retrieveTokensMintedALPerAddress(2, buyer)).to.equal(1)
    expect(await core.retrieveTokensMintedALPerAddress(2, artist)).to.equal(0)
    expect(await core.retrieveTokensMintedPublicPerAddress(2, buyer)).to.equal(0)
  })
})
