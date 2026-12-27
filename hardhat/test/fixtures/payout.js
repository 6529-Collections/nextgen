const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { stack, addCollection, mint } = require("./collection")

async function payout(vector, build) {
  const s = { ...await loadFixture(stack) }
  if (build) {
    const factory = new ethers.ContractFactory(build.abi, build.evm.bytecode.object, s.owner)
    s.minter = await factory.deploy(s.core, s.delegation, s.admin)
    await s.core.updateContracts(2, s.minter)
  }
  const { minter, artist, buyer, recipient } = s
  const [, , , , teamA, teamB] = await ethers.getSigners()
  const accounts = [artist, buyer, recipient, teamA, teamB, minter]
  const start = await time.latest()
  await addCollection(s, 1, { start, end: start + 3600, cost: vector.amount })
  await mint(s, { value: vector.amount })
  const [a, b, c, d, e] = vector.shares
  await minter.setPrimaryAndSecondarySplits(1, a + b + c, d + e, 90, 10)
  await minter.proposePrimaryAddressesAndPercentages(1, artist, buyer, recipient, a, b, c)
  await minter.proposeSecondaryAddressesAndPercentages(1, artist, buyer, recipient, 60, 20, 10)
  await minter.acceptAddressesAndPercentages(1, true, true)
  const balances = () => Promise.all(accounts.map(account => ethers.provider.getBalance(account)))
  const before = await balances()
  // Only a payout failure can count as a detected mutation. Fixture or
  // compilation errors must fail the run. The payer of gas is not a payee.
  try {
    await (await minter.payArtist(1, teamA, teamB, d, e)).wait()
  } catch (error) {
    if (error.message.includes("reverted with reason string 'ETH failed'")) return "ETH failed"
    throw error
  }
  const changes = (await balances()).map((value, i) => value - before[i])
  return [...changes, await minter.collectionTotalAmount(1)]
}

function expected({ payouts }) {
  const paid = payouts.map(BigInt)
  return [...paid, -paid.reduce((a, b) => a + b), 0n]
}

module.exports = { expected, payout }
