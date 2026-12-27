const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, mint, first } = require("./fixtures/collection")

describe("Provider configuration", function () {
  it("matches the NXT word and number to the block that issued each token", async function () {
    const s = await loadFixture(sale)
    const pool = s.contracts.hhRandoms
    for (let i = 0n; i < 3n; i++) {
      const receipt = await (await mint(s)).wait()
      const block = await ethers.provider.send("eth_getBlockByNumber", [ethers.toQuantity(receipt.blockNumber), false])
      const value = BigInt(ethers.solidityPackedKeccak256(
        ["uint256", "bytes32", "uint256"], [block.mixHash, block.parentHash, block.timestamp]))
      const number = value % 1000n
      const word = await pool.returnIndex(value % 100n)
      const at = { blockTag: receipt.blockNumber }
      expect(await pool.randomNumber(at)).to.equal(number)
      expect(await pool.randomWord(at)).to.equal(word)
      const expected = ethers.solidityPackedKeccak256(["uint256", "bytes32", "uint256", "string"],
        [first + i, block.parentHash, number, word])
      expect(await s.core.retrieveTokenHash(first + i)).to.equal(expected)
    }
  })

  it("moves VRF and ARRNG configuration to the replacement admin registry", async function () {
    const { admin, artist, core, registry } = await loadFixture(sale)
    const provider = await ethers.deployContract("RandomnessProvider")
    const next = await ethers.deployContract("NextGenAdmins", [], artist)
    const replacement = await ethers.deployContract("NextGenCore", ["Next", "NXT", next, registry])
    const vrf = await ethers.deployContract("NextGenRandomizerVRF", [1, provider, core, admin])
    const rng = await ethers.deployContract("NextGenRandomizerRNG", [core, admin, provider])
    for (const adapter of [vrf, rng]) {
      await adapter.updateAdminContract(next)
      await expect(adapter.updateCoreContract(replacement)).to.be.revertedWith("Not allowed")
      await adapter.connect(artist).updateCoreContract(replacement)
      expect(await adapter.gencoreContract()).to.equal(replacement.target)
    }
  })

  it("sends the current subscription ID with each VRF request", async function () {
    const s = await loadFixture(sale)
    const provider = await ethers.deployContract("RandomnessProvider")
    const vrf = await ethers.deployContract("NextGenRandomizerVRF", [17, provider, s.core, s.admin])
    await s.core.addRandomizer(1, vrf)
    await mint(s)
    expect(await provider.lastSubscriptionId()).to.equal(17)
    const next = 2n ** 53n + 1n
    await vrf.updateAdditionalData(next, 1, 5)
    await mint(s)
    expect(await provider.lastSubscriptionId()).to.equal(next)
  })
})
