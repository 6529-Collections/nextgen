const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, addCollection, first, mint } = require("./fixtures/collection")

describe("Metadata lifecycle", function () {
  it("updates the license and dependency for an existing token without replacing its base URI", async function () {
    const s = await loadFixture(sale)
    const { core, registry } = s
    await mint(s)
    const revised = ethers.id("drawing@2")
    await registry.addDependency(revised, ["version", "2"])
    const update = id => core.updateCollectionInfo(id, "Study", "Artist", "Local edition", "",
      "CC-BY-4.0", "unused", "lib.js", revised, 1_000_000, ["render();"])
    await expect(update(2)).to.be.revertedWith("Not allowed")
    await update(1)
    expect((await core.retrieveCollectionInfo(1))[4]).to.equal("CC-BY-4.0")
    expect(await core.retrieveGenerativeScript(first)).to.include("let dependencyScript='version2';render();")
    expect(await core.tokenURI(first)).to.equal("ipfs://study/" + first)
  })

  it("rejects unminted token reads and edits and rolls back the preceding image row", async function () {
    const s = await loadFixture(sale)
    const { core } = s
    await mint(s)
    const next = first + 1n
    const invalid = "ERC721: invalid token ID"
    await expect(core.tokenURI(next)).to.be.revertedWith(invalid)
    await expect(core.retrieveGenerativeScript(next)).to.be.revertedWith(invalid)
    await expect(core.changeTokenData(next, "17")).to.be.revertedWith(invalid)
    await core.updateImagesAndAttributes([first], ["original"], ["1"])
    await expect(core.updateImagesAndAttributes([first, next], ["new", "extra"], ["2", "3"]))
      .to.be.revertedWith(invalid)
    expect(await core.retrievetokenImageAndAttributes(first)).to.deep.equal(["original", "1"])
  })

  it("requires a closing time to freeze and checks each collection in an image batch", async function () {
    const s = await loadFixture(sale)
    const { core, minter, start, end } = s
    await mint(s)
    await addCollection(s, 2)
    await expect(core.freezeCollection(2)).to.be.revertedWithoutReason()
    await minter.setCollectionPhases(2, start, start, start, end, ethers.ZeroHash)
    await mint(s, { id: 2 })
    await time.setNextBlockTimestamp(end + 1)
    await core.freezeCollection(2)
    await expect(core.updateImagesAndAttributes([first, first * 2n], ["a", "b"], ["1", "2"]))
      .to.be.revertedWith("Data frozen")
    expect(await core.retrievetokenImageAndAttributes(first)).to.deep.equal(["", ""])
  })

  it("renders pending onchain metadata and honors a one-character base URI before and after delivery", async function () {
    const s = await loadFixture(sale)
    const { core, admin } = s
    const provider = await ethers.deployContract("RandomnessProvider")
    const adapter = await ethers.deployContract("NextGenRandomizerVRF", [1, provider, core, admin])
    await core.addRandomizer(1, adapter)
    await core.updateCollectionInfo(1, "", "", "", "", "", "/", "", ethers.ZeroHash, 999_999, [])
    await mint(s)
    expect(await core.tokenURI(first)).to.equal("/pending")
    await core.changeMetadataView(1, true)
    expect(await core.tokenURI(first)).to.include('data:application/json;utf8,{"name":"Study #0"')
    await core.changeMetadataView(1, false)
    await provider.deliverVRF(41, [7])
    expect(await core.tokenURI(first)).to.equal("/" + first)
  })
})
