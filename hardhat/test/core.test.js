const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { stack, create, sale, addCollection, first, mint, dependency } = require("./fixtures/collection")

describe("Authority and collection state", function () {
  it("requires creation, data and costs in order", async function () {
    const { core, artist, minter } = await loadFixture(stack)
    const data = (cap) => core.setCollectionData(1, artist, 2, cap, 0)
    await expect(data(3)).to.be.revertedWith("err/freezed")
    await expect(create(core)).to.emit(core, "CollectionCreated").withArgs(1)
    await expect(minter.setCollectionCosts(1, 0, 0, 0, 0, 1, core)).to.be.revertedWith("Add data")
    await expect(data(first + 1n)).to.be.revertedWith("err/freezed")
    await data(first)
    expect(await core.viewTokensIndexMin(1)).to.equal(first)
    expect(await core.viewTokensIndexMax(1)).to.equal(first * 2n - 1n)
    await expect(minter.setCollectionPhases(1, 1, 2, 3, 4, ethers.ZeroHash)).to.be.revertedWith("Set Costs")
  })

  it("records the deployer and changes global grants independently", async function () {
    const [owner, artist] = await ethers.getSigners()
    const admin = await ethers.deployContract("NextGenAdmins")
    expect(await admin.retrieveGlobalAdmin(owner)).to.equal(true)
    expect(await admin.retrieveGlobalAdmin(artist)).to.equal(false)
    for (const granted of [true, false]) {
      await admin.registerAdmin(artist, granted)
      expect(await admin.retrieveGlobalAdmin(artist)).to.equal(granted)
      expect(await admin.retrieveGlobalAdmin(owner)).to.equal(true)
    }
  })

  it("separates owner, global admin and revocable collection grants", async function () {
    const { core, admin, buyer, artist } = await loadFixture(sale)
    await create(core)
    await admin.registerAdmin(artist, true)
    expect(await admin.retrieveGlobalAdmin(artist)).to.equal(true)
    await expect(admin.connect(artist).registerAdmin(buyer, true)).to.be.revertedWith("Ownable: caller is not the owner")
    await admin.connect(artist).registerCollectionAdmin(1, buyer, true)
    expect(await admin.retrieveCollectionAdmin(buyer, 1)).to.equal(true)
    const update = id => core.connect(buyer).setCollectionData(id, artist, 3, 10, 0)
    await update(1)
    expect(await core.viewMaxAllowance(1)).to.equal(3)
    await expect(update(2)).to.be.revertedWith("Not allowed")
    await expect(create(core.connect(buyer))).to.be.revertedWith("Not allowed")
    await admin.registerCollectionAdmin(1, buyer, false)
    await expect(update(1)).to.be.revertedWith("Not allowed")
    await admin.registerAdmin(artist, false)
    await expect(admin.connect(artist).registerCollectionAdmin(1, buyer, true)).to.be.revertedWith("Not allowed")
  })

  it("limits a batch of function grants to the named selectors and revokes them", async function () {
    const { core, admin, buyer } = await loadFixture(sale)
    const selectors = ["createCollection", "changeMetadataView"].map(name => core.interface.getFunction(name).selector)
    await admin.registerBatchFunctionAdmin(buyer, selectors, true)
    for (const selector of selectors) expect(await admin.retrieveFunctionAdmin(buyer, selector)).to.equal(true)
    const delegated = core.connect(buyer)
    await expect(create(delegated)).to.emit(core, "CollectionCreated").withArgs(2)
    await delegated.changeMetadataView(1, true)
    await expect(delegated.updateContracts(2, core)).to.be.revertedWith("Not allowed")
    await admin.registerBatchFunctionAdmin(buyer, selectors, false)
    await expect(create(delegated)).to.be.revertedWith("Not allowed")
    await expect(delegated.changeMetadataView(1, false)).to.be.revertedWith("Not allowed")
  })

  it("reserves Core minting for the minter even when the caller is an admin", async function () {
    const s = await loadFixture(sale)
    const { core, owner, buyer } = s
    await mint(s)
    for (const caller of [owner, buyer]) {
      await expect(core.connect(caller).burnToMint(first + 1n, 1, first, 1, 0, buyer))
        .to.be.revertedWith("Caller is not the Minter Contract")
    }
    await expect(core.mint(first, owner, owner, "0", 0, 1, 2)).to.be.revertedWith("Caller is not the Minter Contract")
    await expect(core.airDropTokens(first, owner, "0", 0, 1)).to.be.revertedWith("Caller is not the Minter Contract")
  })

  it("keeps the signed artist and original cap on later data edits", async function () {
    const { core, buyer, artist } = await loadFixture(sale)
    await expect(core.connect(buyer).artistSignature(1, "draft")).to.be.revertedWith("Not artist/Signed")
    await core.connect(artist).artistSignature(1, "edition")
    await expect(core.connect(artist).artistSignature(1, "again")).to.be.revertedWith("Not artist/Signed")
    await core.setCollectionData(1, buyer, 2, 99, 5)
    expect(await core.artistsSignatures(1)).to.equal("edition")
    expect(await core.retrieveArtistAddress(1)).to.equal(artist.address)
    expect(await core.viewMaxAllowance(1)).to.equal(2)
    expect(await core.viewTokensIndexMax(1)).to.equal(first + 7n)
  })

  it("freezes edits after close and finalizes only beyond the delay", async function () {
    const s = await loadFixture(sale)
    const { core, end } = s
    await mint(s, { count: 2 })
    await time.setNextBlockTimestamp(end)
    await expect(core.freezeCollection(1)).to.be.revertedWithoutReason()
    await time.setNextBlockTimestamp(end + 1)
    await core.freezeCollection(1)
    expect(await core.collectionFreezeStatus(1)).to.equal(true)
    for (const index of [1_000_000, 999_999, 0]) {
      await expect(core.updateCollectionInfo(1, "Changed", "", "", "", "", "ipfs://other/",
        "", ethers.ZeroHash, index, ["changed()"])).to.be.revertedWith("Not allowed")
    }
    await expect(core.changeTokenData(first, "0")).to.be.revertedWith("Data frozen")
    await expect(core.updateImagesAndAttributes([first], ["x"], ["y"])).to.be.revertedWith("Data frozen")
    await expect(core.changeMetadataView(1, true)).to.be.revertedWith("Not allowed")
    await expect(core.setCollectionData(1, s.artist, 1, 1, 1)).to.be.revertedWith("err/freezed")
    await time.setNextBlockTimestamp(end + 120)
    await expect(core.setFinalSupply(1)).to.be.revertedWith("Time has not passed")
    await time.setNextBlockTimestamp(end + 121)
    await core.setFinalSupply(1)
    expect(await core.viewTokensIndexMax(1)).to.equal(first + 1n)
    expect((await core.retrieveCollectionAdditionalData(1))[3]).to.equal(2)
    await expect(mint(s)).to.be.revertedWith("No minting")
  })
})

describe("Ownership and exchanges", function () {
  it("reports ERC standards and computes the default royalty in basis points", async function () {
    const { core } = await loadFixture(sale)
    for (const id of ["0x01ffc9a7", "0x80ac58cd", "0x5b5e139f", "0x780e9d63", "0x2a55205a"]) {
      expect(await core.supportsInterface(id), id).to.equal(true)
    }
    expect(await core.supportsInterface("0xffffffff")).to.equal(false)
    expect(await core.royaltyInfo(first, 10001)).to.deep.equal(["0xC8ed02aFEBD9aCB14c33B5330c803feacAF01377", 690n])
  })

  it("clears approval on transfer and never reuses a burned index", async function () {
    const s = await loadFixture(sale)
    const { core, artist, buyer, recipient } = s
    await expect(mint(s)).to.emit(core, "Transfer").withArgs(ethers.ZeroAddress, buyer.address, first)
    await core.connect(buyer).approve(artist, first)
    await core.connect(artist).transferFrom(buyer, recipient, first)
    expect(await core.getApproved(first)).to.equal(ethers.ZeroAddress)
    await expect(core.connect(buyer).burn(1, first)).to.be.revertedWith("ERC721: caller is not token owner or approved")
    await core.connect(recipient).burn(1, first)
    await expect(core.ownerOf(first)).to.be.revertedWith("ERC721: invalid token ID")
    await mint(s)
    expect(await core.tokenByIndex(0)).to.equal(first + 1n)
    expect(await core.totalSupplyOfCollection(1)).to.equal(1)
    expect(await core.viewCirSupply(1)).to.equal(2)
  })

  it("burns internally into a new collection with the same owner and data", async function () {
    const s = await loadFixture(sale)
    const { core, minter, buyer } = s
    await addCollection(s, 2, { start: s.start, end: s.end })
    await minter.airDropTokens([buyer], ["42"], [1], 1, [1])
    const exchange = () => minter.connect(buyer).burnToMint(1, first, 2, 0, { value: 1001 })
    await expect(exchange()).to.be.revertedWith("init err")
    await minter.initializeBurn(1, 2, true)
    await exchange()
    expect(await core.totalSupplyOfCollection(1)).to.equal(0)
    expect(await core.ownerOf(2n * first)).to.equal(buyer.address)
    expect(await core.tokenData(2n * first)).to.equal("42")
    expect(await minter.collectionTotalAmount(2)).to.equal(1000)
  })

  it("accepts internal exchanges at both public endpoints", async function () {
    const s = await loadFixture(sale)
    const { minter, buyer, core } = s
    const start = s.end - 100
    await addCollection(s, 2, { start, end: s.end })
    await minter.airDropTokens([buyer], ["42"], [1], 1, [2])
    await minter.initializeBurn(1, 2, true)
    for (const [offset, date] of [start, s.end].entries()) {
      await time.setNextBlockTimestamp(date)
      await expect(minter.connect(buyer).burnToMint(1, first + BigInt(offset), 2, 0, { value: 1000 }))
        .not.to.be.reverted
    }
    expect(await core.totalSupplyOfCollection(2)).to.equal(2)
    expect(await core.totalSupplyOfCollection(1)).to.equal(0)
  })

  it("changes external exchanges from allowlist to public at the exact boundary", async function () {
    const s = await loadFixture(sale)
    const { core, minter, buyer, recipient } = s
    const start = s.end - 200
    const boundary = start + 100
    const leaf = ethers.keccak256(ethers.solidityPackedKeccak256(["uint256", "string"], [first, "42"]))
    await addCollection(s, 2)
    await minter.setCollectionPhases(2, start, boundary, boundary, s.end, leaf)
    await mint(s, { count: 3 })
    await core.connect(buyer).setApprovalForAll(minter, true)
    await minter.initializeExternalBurnOrSwap(core, 1, 2, first, first + 2n, recipient, true)
    for (const [offset, date] of [start, boundary, s.end].entries()) {
      const index = BigInt(offset)
      await time.setNextBlockTimestamp(date)
      await expect(minter.connect(buyer).burnOrSwapExternalToMint(core, 1, first + index, 2, "42", [], 0,
        { value: 1000 })).not.to.be.reverted
      expect(await core.tokenData(2n * first + index)).to.equal(offset ? '"public"' : "42")
      expect(await core.ownerOf(first + index)).to.equal(recipient.address)
    }
  })

  it("swaps an approved ERC721 into custody and mints to its original owner", async function () {
    const s = await loadFixture(sale)
    const { core, minter, buyer, recipient } = s
    await addCollection(s, 2, { start: s.start, end: s.end })
    await mint(s)
    await core.connect(buyer).approve(minter, first)
    await minter.initializeExternalBurnOrSwap(core, 1, 2, first, first, recipient, true)
    await minter.connect(buyer).burnOrSwapExternalToMint(core, 1, first, 2, "0", [], 0, { value: 1000 })
    expect(await core.ownerOf(first)).to.equal(recipient.address)
    expect(await core.ownerOf(first * 2n)).to.equal(buyer.address)
    expect(await core.totalSupply()).to.equal(2)
  })
})

describe("Rendering and randomness", function () {
  it("returns the first and last pool words", async function () {
    const { contracts: { hhRandoms } } = await loadFixture(stack)
    expect(await hhRandoms.returnIndex(0)).to.equal("Acai")
    expect(await hhRandoms.returnIndex(99)).to.equal("Watermelon")
    await expect(hhRandoms.returnIndex(100)).to.be.revertedWithPanic(0x32)
  })

  it("assembles dependency chunks, metadata and the embedded HTML in order", async function () {
    const s = await loadFixture(sale)
    const { registry, core } = s
    await registry.addDependency(dependency, ["one", "old"])
    await registry.addDependencyScriptIndex(dependency, 1, "two")
    await mint(s)
    const hash = await core.retrieveTokenHash(first)
    expect(hash).not.to.equal(ethers.ZeroHash)
    await core.changeTokenData(first, "42")
    const script = "let hash='" + hash + "';let tokenId=10000000000;let tokenData=[42];" +
      "let dependencyScript='onetwo';draw(tokenId);"
    expect(await core.retrieveGenerativeScript(first)).to.equal(script)
    await core.updateImagesAndAttributes([first], ["ipfs://image"], ['{"value":42}'])
    await core.changeMetadataView(1, true)
    const uri = await core.tokenURI(first)
    expect(uri).to.match(/^data:application\/json;utf8,/)
    const payload = uri.slice(uri.indexOf(",") + 1)
    expect(() => JSON.parse(payload), "valid token metadata").not.to.throw()
    const json = JSON.parse(payload)
    expect(json.name).to.equal("Study #0")
    expect(json.image).to.equal("ipfs://image")
    expect(json.attributes).to.deep.equal([{ value: 42 }])
    expect(json.animation_url).to.match(/^data:text\/html;base64,/)
    const html = Buffer.from(json.animation_url.split(",")[1], "base64").toString()
    expect(html).to.include('<script src="lib.js"></script><script>' + script + '</script>')
  })

  for (const provider of ["VRF", "ARRNG"]) {
    it(provider + " resolves two pending tokens in reverse order exactly once", async function () {
      const s = await loadFixture(sale)
      const { core, admin } = s
      const router = await ethers.deployContract("RandomnessProvider")
      const vrf = provider === "VRF"
      const adapter = vrf
        ? await ethers.deployContract("NextGenRandomizerVRF", [1, router, core, admin])
        : await ethers.deployContract("NextGenRandomizerRNG", [core, admin, router])
      await core.addRandomizer(1, adapter)
      await mint(s, { count: 2 })
      expect(await core.tokenURI(first)).to.equal("ipfs://study/pending")
      const deliver = vrf ? router.deliverVRF : router.deliverARRNG
      for (const offset of [1n, 0n]) {
        const token = first + offset
        const request = 41n + offset
        expect(await adapter.tokenToRequest(token)).to.equal(request)
        expect(await adapter.requestToToken(request)).to.equal(token)
        expect(await core.retrieveTokenHash(token)).to.equal(ethers.ZeroHash)
        await deliver(request, [77])
        const expected = ethers.solidityPackedKeccak256(["uint256[]", "uint256"], [[77], token])
        expect(await core.retrieveTokenHash(token)).to.equal(expected)
        expect(await core.tokenURI(token)).to.equal("ipfs://study/" + token)
        await expect(deliver(request, [78])).to.be.revertedWithoutReason()
        expect(await core.retrieveTokenHash(token)).to.equal(expected)
      }
    })
  }
})
