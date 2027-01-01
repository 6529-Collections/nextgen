const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first, dependency, mint, addCollection } = require("./fixtures/collection")

function edit(core, index, chunks, base = "", id = 1) {
  return core.updateCollectionInfo(id, "Revised", "Painter", "New description", "", "CC0",
    base, "new.js", dependency, index, chunks)
}

describe("Rendering boundaries", function () {
  it("renders current dependency chunks after replacement, removal and registry changes", async function () {
    const s = await loadFixture(sale)
    const { registry, core, admin } = s
    await mint(s)
    const check = async (source, parts) => {
      expect(await source.getDependencyScriptCount(dependency)).to.equal(parts.length)
      for (const [i, part] of parts.entries()) {
        expect(await source.getDependencyScript(dependency, i)).to.equal(part)
      }
      expect(await core.retrieveGenerativeScript(first))
        .to.include("let dependencyScript='" + parts.join("") + "';draw(tokenId);")
    }
    await registry.addDependency(dependency, ["left", "old", "right"])
    await registry.addDependencyScriptIndex(dependency, 1, "middle")
    await check(registry, ["left", "middle", "right"])
    await registry.addDependency(dependency, ["single"])
    await check(registry, ["single"])
    await registry.addDependency(dependency, [])
    await check(registry, [])
    const next = await ethers.deployContract("DependencyRegistry", [admin])
    await next.addDependency(dependency, ["new"])
    await core.updateContracts(3, next)
    await check(next, ["new"])
  })

  it("edits one script chunk and clears the full script without changing the base URI", async function () {
    const s = await loadFixture(sale)
    const { core } = s
    await mint(s)
    await edit(core, 1, ["17);", "unused"])
    expect(await core.retrieveCollectionLibraryAndScript(1)).to.deep.equal(["lib.js", dependency, ["draw(", "17);"]])
    expect(await core.retrieveGenerativeScript(first)).to.include("let dependencyScript='';draw(17);")
    await edit(core, 1_000_000, [])
    expect(await core.retrieveCollectionLibraryAndScript(1)).to.deep.equal(["new.js", dependency, []])
    expect((await core.retrieveGenerativeScript(first)).endsWith("let dependencyScript='';")).to.equal(true)
    expect(await core.tokenURI(first)).to.equal("ipfs://study/" + first)
  })

  it("pairs images and attributes by token and rebuilds the complete metadata after an edit", async function () {
    const s = await loadFixture(sale)
    const { core } = s
    const second = first + 1n
    await mint(s, { count: 2 })
    await core.updateImagesAndAttributes([second, first], ["old", "other"], ["1", "2"])
    await expect(core.updateImagesAndAttributes([first], [], ["3"])).to.be.revertedWith("inv len")
    await expect(core.updateImagesAndAttributes([first], ["lost"], [])).to.be.revertedWith("inv len")
    await core.changeMetadataView(1, true)
    expect(await core.tokenURI(second)).to.include('"image":"old","attributes":[1]')
    await core.updateImagesAndAttributes([second], ["new"], ["3,4"])
    expect(await core.retrievetokenImageAndAttributes(first)).to.deep.equal(["other", "2"])
    await edit(core, 1_000_000, ["render();"])
    await core.changeTokenData(second, "17")
    const script = await core.retrieveGenerativeScript(second)
    expect(script).to.include("let tokenId=10000000001;let tokenData=[17];let dependencyScript='';render();")
    const html = '<html><head></head><body><script src="new.js"></script><script>' + script + '</script></body></html>'
    expect(await core.tokenURI(second)).to.equal("data:application/json;utf8," + JSON.stringify({
      name: "Revised #1", description: "New description", image: "new", attributes: [3, 4],
      animation_url: "data:text/html;base64," + Buffer.from(html).toString("base64"),
    }))
    await core.changeMetadataView(1, false)
    expect(await core.tokenURI(second)).to.equal("ipfs://study/" + second)
  })

  it("uses the replacement NXT pool and Core for the next mint", async function () {
    const s = await loadFixture(sale)
    const { admin, minter, randomizer, registry, start, end } = s
    const pool = await ethers.deployContract("FixedPool")
    const core = await ethers.deployContract("NextGenCore", ["Second", "TWO", admin, registry])
    expect(await randomizer.randoms()).to.equal(s.contracts.hhRandoms.target)
    expect(await randomizer.gencoreContract()).to.equal(s.core.target)
    await randomizer.updateRandomsContract(pool)
    await randomizer.updateCoreContract(core)
    expect(await randomizer.randoms()).to.equal(pool.target)
    expect(await randomizer.gencoreContract()).to.equal(core.target)
    expect(await s.contracts.hhRandoms.returnIndex(49)).to.equal("Kaffir Lime")
    expect(await s.contracts.hhRandoms.returnIndex(50)).to.equal("Kiwi")
    await minter.updateContracts(1, core)
    await core.updateContracts(2, minter)
    await addCollection({ ...s, core }, 1, { start, end })
    const receipt = await (await mint(s)).wait()
    const block = await ethers.provider.getBlock(receipt.blockNumber)
    expect(await core.retrieveTokenHash(first)).to.equal(ethers.solidityPackedKeccak256(
      ["uint256", "bytes32", "uint256", "string"], [first, block.parentHash, 1001n, "replacement"],
    ))
    expect(await core.tokenURI(first)).to.equal("ipfs://study/" + first)
    expect(await s.core.totalSupply()).to.equal(0)
  })

  for (const vrf of [true, false]) {
    it((vrf ? "VRF" : "ARRNG") + " keeps two collection requests separate through delivery", async function () {
      const s = await loadFixture(sale)
      const { admin, core, start, end } = s
      const provider = await ethers.deployContract("RandomnessProvider")
      const old = await ethers.deployContract("NextGenCore", ["Old", "OLD", admin, s.registry])
      const adapter = vrf
        ? await ethers.deployContract("NextGenRandomizerVRF", [1, provider, old, admin])
        : await ethers.deployContract("NextGenRandomizerRNG", [old, admin, provider])
      expect(await adapter.gencoreContract()).to.equal(old.target)
      await adapter.updateCoreContract(core)
      expect(await adapter.gencoreContract()).to.equal(core.target)
      if (vrf) {
        expect(await adapter.COORDINATOR()).to.equal(provider.target)
        expect(await adapter.callbackGasLimit()).to.equal(40000)
        expect(await adapter.requestConfirmations()).to.equal(3)
        expect(await adapter.numWords()).to.equal(1)
      } else {
        expect(await adapter.arrngController()).to.equal(provider.target)
      }
      await core.addRandomizer(1, adapter)
      await addCollection({ ...s, randomizer: adapter }, 2, { start, end })
      await edit(core, 999_999, [], "", 2)
      for (const id of [1, 2]) {
        await mint(s, { id })
        const token = first * BigInt(id)
        expect(await adapter.tokenIdToCollection(token)).to.equal(id)
        expect(await adapter.tokenToRequest(token)).to.equal(40 + id)
        expect(await adapter.requestToToken(40 + id)).to.equal(token)
      }
      const second = first * 2n
      expect(await core.tokenURI(second)).to.equal("")
      const deliver = vrf ? provider.deliverVRF : provider.deliverARRNG
      if (vrf) await expect(deliver(42, [7])).to.emit(adapter, "RequestFulfilled").withArgs(42, [7n])
      else await deliver(42, [7])
      expect(await core.tokenURI(first)).to.equal("ipfs://study/pending")
      expect(await core.tokenURI(second)).to.equal("")
      await edit(core, 999_999, [], "ipfs://second/", 2)
      expect(await core.tokenURI(second)).to.equal("ipfs://second/" + second)
      await deliver(41, [5])
      expect(await core.tokenURI(first)).to.equal("ipfs://study/" + first)
      expect(await adapter.requestToToken(42)).to.equal(second)
    })
  }
})
