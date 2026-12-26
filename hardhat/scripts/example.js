const assert = require("node:assert/strict")
const { ethers, network } = require("hardhat")
const { time } = require("@nomicfoundation/hardhat-network-helpers")
const deploy = require("./fixturesDeployment")

async function main() {
  if (network.name !== "hardhat") throw new Error("This example requires the in-memory Hardhat network")
  const { contracts, signers } = await deploy()
  const { hhCore: core, hhMinter: minter, hhRandomizer: randomizer } = contracts
  const { addr1: artist, addr2: collector } = signers

  await core.updateContracts(2, minter)
  await core.createCollection("First light", "Artist", "Example", "", "CC0",
    "ipfs://example/", "", ethers.ZeroHash, ["console.log(tokenId);"])
  await core.setCollectionData(1, artist, 1, 10, 60)
  await core.addRandomizer(1, randomizer)
  await minter.setCollectionCosts(1, 1000, 0, 0, 0, 1, core)
  const start = await time.latest()
  await minter.setCollectionPhases(1, start, start, start, start + 600, ethers.ZeroHash)

  const token = await core.viewTokensIndexMin(1)
  const value = await minter.getPrice(1)
  const tx = await minter.connect(collector).mint(1, 1, 0, "", collector, [], ethers.ZeroAddress, 0, { value })
  await tx.wait()
  assert.equal(await core.ownerOf(token), collector.address)
  assert.notEqual(await core.retrieveTokenHash(token), ethers.ZeroHash)
  assert.equal(await minter.collectionTotalAmount(1), 1000n)
  console.log("Token", token.toString(), "cost", value.toString(), "wei")
  console.log(await core.tokenURI(token))
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
