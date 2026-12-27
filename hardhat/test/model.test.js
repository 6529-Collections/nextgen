const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { stack, addCollection, mint, first, price } = require("./fixtures/collection")

// A fixed seed in the title makes a failing sequence replayable with --grep.
function generator(seed) {
  let state = seed
  return (size) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * size)
  }
}

async function modelSale() {
  const s = await loadFixture(stack)
  const start = await time.latest()
  await addCollection(s, 1, { start, end: start + 86400, limit: 128, supply: 128 })
  return s
}

async function checkState(s, model, accounts) {
  const { core, minter } = s
  expect(await core.viewCirSupply(1)).to.equal(model.issued)
  expect(await core.totalSupplyOfCollection(1)).to.equal(model.live.size)
  expect(await core.totalSupply()).to.equal(model.live.size)
  expect(await minter.collectionTotalAmount(1)).to.equal(model.sales)
  expect(await ethers.provider.getBalance(minter.target)).to.equal(model.sales)
  for (const account of accounts) {
    const owned = [...model.live.values()].filter(owner => owner === account).length
    expect(await core.balanceOf(account)).to.equal(owned)
    expect(await core.retrieveTokensMintedPublicPerAddress(1, account)).to.equal(model.paid.get(account))
  }
}

async function step(s, model, accounts, pick) {
  const action = model.live.size ? pick(4) : pick(2)
  const to = accounts[pick(accounts.length)]
  if (action < 2) {
    const token = first + BigInt(model.issued)
    if (action === 0) {
      const from = accounts[pick(accounts.length)]
      await mint(s, { from, to, value: price + BigInt(pick(100)) })
      model.sales += price
      model.paid.set(from, model.paid.get(from) + 1)
    } else {
      await s.minter.airDropTokens([to], ["0"], [0], 1, [1])
    }
    model.live.set(token, to)
    model.issued++
    expect(await s.core.ownerOf(token)).to.equal(to.address)
    return
  }

  const [token, from] = [...model.live][pick(model.live.size)]
  if (action === 2) {
    await s.core.connect(from).transferFrom(from, to, token)
    model.live.set(token, to)
    expect(await s.core.ownerOf(token)).to.equal(to.address)
  } else {
    await s.core.connect(from).burn(1, token)
    model.live.delete(token)
    await expect(s.core.ownerOf(token)).to.be.revertedWith("ERC721: invalid token ID")
  }
}

const deep = process.env.NEXTGEN_DEEP === "true"

describe("Generated price quotes", function () {
  it("matches linear discounts and the floor for large wei amounts, seed 2917", async function () {
    this.timeout(180000)
    const s = await loadFixture(modelSale)
    const pick = generator(2917)
    const { minter, core } = s
    for (let i = 0; i < (deep ? 256 : 24); i++) {
      // Keep the full quote and every intermediate calculation in integer wei.
      const cost = ethers.parseEther(String(1 + pick(100))) + BigInt(pick(10000))
      const floor = cost / BigInt(2 + pick(10))
      const rate = (cost - floor) / BigInt(1 + pick(12)) + 1n
      const period = 10 + pick(300)
      const start = (await time.latest()) + 10
      const elapsed = period * pick(16) + pick(period)
      await minter.setCollectionCosts(1, cost, floor, rate, period, 2, core)
      await minter.setCollectionPhases(1, start, start, start, start + 16 * period, ethers.ZeroHash)
      await time.increaseTo(start + elapsed)
      // Walk complete periods instead of using the contract's division shortcut.
      let expected = cost
      for (let remaining = elapsed; remaining >= period; remaining -= period) {
        expected = expected - rate < floor ? floor : expected - rate
      }
      expect(await minter.getPrice(1), "generated case " + i).to.equal(expected)
    }
  })
})

describe("Ledger invariants", function () {
  for (let i = 0; i < (deep ? 16 : 3); i++) {
    const seed = 6529 + i
    it("matches the independent model for seed " + seed, async function () {
      this.timeout(180000)
      const s = await loadFixture(modelSale)
      const accounts = [s.buyer, s.artist, s.recipient]
      const model = { issued: 0, live: new Map(), sales: 0n, paid: new Map(accounts.map(a => [a, 0])) }
      const pick = generator(seed)
      for (let n = 0; n < (deep ? 64 : 12); n++) {
        try {
          // At most one issuance per step, with at most 64 steps against
          // limits of 128. Payment stays the first failing check on every seed.
          if (n % 5 === 0) {
            await expect(mint(s, { from: accounts[n % accounts.length], value: price - 1n }))
              .to.be.revertedWith("Wrong ETH")
            await checkState(s, model, accounts)
          }
          await step(s, model, accounts, pick)
          await checkState(s, model, accounts)
        } catch (error) {
          error.message = "step " + (n + 1) + " of seed " + seed + " — " + error.message
          throw error
        }
      }
    })
  }
})
