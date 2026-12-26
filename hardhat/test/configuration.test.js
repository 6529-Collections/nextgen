const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, dependency, first, mint } = require("./fixtures/collection")

describe("Configuration readback", function () {
  it("round trips collection description, script edits and the base URI independently", async function () {
    const s = await loadFixture(sale)
    const { core } = s
    const edit = (index) => core.updateCollectionInfo(1, "Second", "Painter", "Ink", "site",
      "CC0", "ipfs://new/", "draw.js", dependency, index, ["render(", "tokenId);"])
    await edit(1_000_000)
    expect(await core.retrieveCollectionInfo(1)).to.deep.equal(["Second", "Painter", "Ink", "site", "CC0", "ipfs://study/"])
    await edit(0)
    expect(await core.retrieveCollectionLibraryAndScript(1)).to.deep.equal(["draw.js", dependency, ["render(", "tokenId);"]])
    await edit(999_999)
    await mint(s)
    expect(await core.tokenURI(first)).to.equal("ipfs://new/" + first)
    await core.updateImagesAndAttributes([first], ["img"], ["attrs"])
    expect(await core.retrievetokenImageAndAttributes(first)).to.deep.equal(["img", "attrs"])
  })

  it("reads back prices, phase order, auction terms and both split approvals", async function () {
    const { minter, core, start, end, artist, buyer, recipient, auction } = await loadFixture(sale)
    expect(await minter.retrieveCollectionMintingDetails(1)).to.deep.equal([1000n, 100n, 0n, 60n, 1n, core.target])
    expect(await minter.retrieveCollectionPhases(1)).to.deep.equal([BigInt(start), BigInt(start), ethers.ZeroHash, BigInt(start), BigInt(end)])
    await auction.setCollectionAuctionData(1, 900, 7, 100, buyer, true)
    expect(await auction.getCollectionAuctionData(1)).to.deep.equal([900n, 7n, 100n, buyer.address, true])
    await minter.setPrimaryAndSecondarySplits(1, 75, 25, 90, 10)
    expect(await minter.retrievePrimarySplits(1)).to.deep.equal([75n, 25n])
    expect(await minter.retrieveSecondarySplits(1)).to.deep.equal([90n, 10n])
    await minter.proposePrimaryAddressesAndPercentages(1, artist, buyer, recipient, 50, 20, 5)
    await minter.proposeSecondaryAddressesAndPercentages(1, buyer, recipient, artist, 20, 10, 60)
    await minter.acceptAddressesAndPercentages(1, true, false)
    expect(await minter.retrievePrimaryAddressesAndPercentages(1))
      .to.deep.equal([artist.address, buyer.address, recipient.address, 50n, 20n, 5n, true])
    expect(await minter.retrieveSecondaryAddressesAndPercentages(1))
      .to.deep.equal([buyer.address, recipient.address, artist.address, 20n, 10n, 60n, false])
    await expect(minter.acceptAddressesAndPercentages(1, true, true)).to.be.revertedWith("Propose Addresses")
  })

  it("rotates the admin registry across modules and verifies the new grants", async function () {
    const s = await loadFixture(sale)
    const { core, minter, registry, auction, randomizer, artist, buyer } = s
    const next = await ethers.deployContract("NextGenAdmins", [], artist)
    await core.updateContracts(1, next)
    await minter.updateContracts(2, next)
    for (const module of [registry, auction, randomizer]) await module.updateAdminContract(next)
    for (const action of [
      signer => core.connect(signer).updateContracts(3, registry),
      signer => minter.connect(signer).updateContracts(1, core),
      signer => registry.connect(signer).addDependency(dependency, ["ok"]),
      signer => auction.connect(signer).updateMinterContract(minter),
      signer => randomizer.connect(signer).updateCoreContract(core),
    ]) {
      await expect(action(s.owner)).to.be.revertedWith("Not allowed")
      await expect(action(buyer)).to.be.revertedWith("Not allowed")
      await action(artist)
    }
    await randomizer.connect(artist).updateRandomsContract(s.contracts.hhRandoms)
    await mint(s)
    expect(await core.retrieveTokenHash(first)).not.to.equal(ethers.ZeroHash)
  })

  it("configures provider parameters and funds an ARRNG request locally", async function () {
    const s = await loadFixture(sale)
    const { core, admin, buyer } = s
    const provider = await ethers.deployContract("RandomnessProvider")
    const vrf = await ethers.deployContract("NextGenRandomizerVRF", [1, provider, core, admin])
    const rng = await ethers.deployContract("NextGenRandomizerRNG", [core, admin, provider])
    for (const adapter of [vrf, rng]) {
      await expect(adapter.connect(buyer).updateAdminContract(admin)).to.be.revertedWith("Not allowed")
      await adapter.updateAdminContract(admin)
      await adapter.updateCoreContract(core)
      expect(await adapter.gencoreContract()).to.equal(core.target)
    }
    const key = ethers.id("local")
    await vrf.updatecallbackGasLimitAndkeyHash(50000, key)
    await vrf.updateAdditionalData(2, 3, 5)
    expect(await vrf.keyHash()).to.equal(key)
    expect(await vrf.callbackGasLimit()).to.equal(50000)
    expect(await vrf.numWords()).to.equal(3)
    expect(await vrf.requestConfirmations()).to.equal(5)
    await core.addRandomizer(1, rng)
    await rng.updateRNGCost(12)
    await buyer.sendTransaction({ to: rng.target, value: 20 })
    await expect(mint(s)).to.changeEtherBalances([rng, provider], [-12, 12])
    await expect(rng.emergencyWithdraw()).to.emit(rng, "Withdraw").withArgs(s.owner.address, true, 8)
  })
})
