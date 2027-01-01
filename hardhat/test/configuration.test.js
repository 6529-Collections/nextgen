const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, dependency, first, mint } = require("./fixtures/collection")

describe("Configuration readback", function () {
  it("models artist, price and limits across grant, signature, revocation and freeze", async function () {
    const s = await loadFixture(sale)
    const { admin, core, minter, buyer, artist, recipient, end } = s
    const update = (limit, next) => core.connect(buyer).setCollectionData(1, next, limit, 99, 15)
    const price = cost => minter.connect(buyer).setCollectionCosts(1, cost, 100, 0, 60, 1, core)
    let signed = false
    let holder = artist
    let cost = 1000
    let limit = 4
    const verify = async () => {
      expect(await core.retrieveArtistAddress(1)).to.equal(holder.address)
      expect(await core.artistSigned(1)).to.equal(signed)
      expect(await core.viewMaxAllowance(1)).to.equal(limit)
      expect(await minter.getPrice(1)).to.equal(cost)
      expect(await core.viewTokensIndexMax(1)).to.equal(first + 7n)
    }
    await expect(admin.registerCollectionAdmin(0, buyer, true)).to.be.revertedWith("Collection Id must be larger than 0")
    await admin.registerCollectionAdmin(1, buyer, true)
    for (const [next, value] of [[recipient, 1301], [artist, 1199], [buyer, 1051]]) {
      await update(++limit, next)
      if (!signed) holder = next
      await price(value)
      cost = value
      await verify()
      if (!signed) {
        await core.connect(holder).artistSignature(1, "Edition")
        signed = true
      }
    }
    await admin.registerCollectionAdmin(1, buyer, false)
    await expect(update(1, artist)).to.be.revertedWith("Not allowed")
    await expect(price(999)).to.be.revertedWith("Not allowed")
    await verify()
    await time.increaseTo(end)
    await core.freezeCollection(1)
    await expect(core.setCollectionData(1, artist, 1, 99, 0)).to.be.revertedWith("err/freezed")
    expect(await core.viewMaxAllowance(1)).to.equal(limit)
    expect(await core.collectionFreezeStatus(1)).to.equal(true)
  })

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
    const root = ethers.id("allowlist")
    await minter.setCollectionPhases(1, start, start + 1, start + 2, end, root)
    expect(await minter.retrieveCollectionPhases(1)).to.deep.equal([
      BigInt(start), BigInt(start + 1), root, BigInt(start + 2), BigInt(end),
    ])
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
    expect(await randomizer.gencoreContract()).to.equal(core.target)
    await randomizer.connect(artist).updateRandomsContract(s.contracts.hhRandoms)
    expect(await randomizer.randoms()).to.equal(s.contracts.hhRandoms.target)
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
