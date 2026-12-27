const { expect } = require("chai")
const { ethers } = require("hardhat")
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers")
const { sale, first, price, mint, addCollection } = require("./fixtures/collection")

describe("Public sale", function () {
  it("charges the sender for a gift and refunds every excess wei", async function () {
    const s = await loadFixture(sale)
    const { buyer, recipient, core, minter } = s
    await expect(mint(s, { count: 2, to: recipient, value: 2007n }))
      .to.changeEtherBalances([buyer, minter], [-2000n, 2000n])
    expect(await minter.collectionTotalAmount(1)).to.equal(2000n)
    expect(await core.retrieveTokensMintedPublicPerAddress(1, buyer)).to.equal(2)
    expect(await core.retrieveTokensMintedPublicPerAddress(1, recipient)).to.equal(0)
    for (const id of [first, first + 1n]) {
      expect(await core.ownerOf(id)).to.equal(recipient.address)
      expect(await core.tokenData(id)).to.equal('"public"')
      expect(await core.viewColIDforTokenID(id)).to.equal(1)
    }
  })

  for (const [label, args, reason] of [
    ["zero quantity", { count: 0 }, "err"],
    ["oversized order", { count: 5 }, "Change no of tokens"],
    ["one wei short", { count: 2, value: 1999n }, "Wrong ETH"],
  ]) {
    it("rejects " + label + " without changing supply or proceeds", async function () {
      const s = await loadFixture(sale)
      await expect(mint(s, args)).to.be.revertedWith(reason)
      expect(await s.core.viewCirSupply(1)).to.equal(0)
      expect(await s.minter.collectionTotalAmount(1)).to.equal(0)
    })
  }

  it("accumulates orders per sender and stops at the last available token", async function () {
    const s = await loadFixture(sale)
    await mint(s, { count: 3 })
    await expect(mint(s, { count: 2 })).to.be.revertedWith("Max")
    await mint(s)
    await mint(s, { from: s.artist, count: 4 })
    expect(await s.core.ownerOf(first + 7n)).to.equal(s.artist.address)
    await expect(mint(s, { from: s.recipient })).to.be.revertedWith("No supply")
    expect(await s.minter.collectionTotalAmount(1)).to.equal(8n * price)
  })

  it("opens and closes on inclusive public timestamps", async function () {
    const s = await loadFixture(sale)
    const start = s.end - 100
    await s.minter.setCollectionPhases(1, start, start, start, s.end, ethers.ZeroHash)
    await time.setNextBlockTimestamp(start - 1)
    await expect(mint(s)).to.be.revertedWith("No minting")
    await time.setNextBlockTimestamp(start)
    await expect(mint(s)).not.to.be.reverted
    await time.setNextBlockTimestamp(s.end)
    await expect(mint(s)).not.to.be.reverted
    await time.setNextBlockTimestamp(s.end + 1)
    await expect(mint(s)).to.be.revertedWith("No minting")
    expect(await s.core.viewCirSupply(1)).to.equal(2)
  })

  it("rolls back a multi-recipient airdrop when the final batch exceeds supply", async function () {
    const s = await loadFixture(sale)
    await expect(s.minter.airDropTokens([s.artist, s.buyer], ["1", "2"], [1, 2], 1, [4, 5]))
      .to.be.revertedWith("No supply")
    expect(await s.core.totalSupply()).to.equal(0)
    expect(await s.core.retrieveTokensAirdroppedPerAddress(1, s.artist)).to.equal(0)
  })
})

function leaf(account, allowance, data) {
  return ethers.keccak256(ethers.solidityPackedKeccak256(
    ["address", "uint256", "string"], [account.address, allowance, data]))
}

async function allowlist() {
  const s = await loadFixture(sale)
  const data = '{"level":7}'
  const proof = [leaf(s.artist, 1, "0")]
  const root = ethers.keccak256(ethers.concat([leaf(s.buyer, 2, data), ...proof].sort()))
  const opens = (await time.latest()) + 100
  const closes = opens + 200
  await s.minter.setCollectionPhases(1, opens, closes, closes, s.end, root)
  return { ...s, opens, closes, args: { data, allowance: 2, proof } }
}

describe("Allowlist and delegation", function () {
  it("preserves proven data, charges the allowance, then changes phase at the exact end", async function () {
    const s = await loadFixture(allowlist)
    await time.setNextBlockTimestamp(s.opens)
    await expect(mint(s, { ...s.args, count: 2 })).not.to.be.reverted
    expect(await s.core.tokenData(first)).to.equal(s.args.data)
    await time.setNextBlockTimestamp(s.closes - 1)
    await expect(mint(s, s.args)).to.be.revertedWith("AL limit")
    await time.setNextBlockTimestamp(s.closes)
    await expect(mint(s)).not.to.be.reverted
    expect(await s.core.tokenData(first + 2n)).to.equal('"public"')
    expect(await s.core.retrieveTokensMintedALPerAddress(1, s.buyer)).to.equal(2)
  })

  it("binds account, allowance, data and sibling to the root", async function () {
    const s = await loadFixture(allowlist)
    await time.increaseTo(s.opens)
    for (const change of [{ from: s.recipient }, { allowance: 3 }, { data: "0" }, { proof: [] }]) {
      await expect(mint(s, { ...s.args, ...change })).to.be.revertedWith("invalid proof")
    }
    expect(await s.core.viewCirSupply(1)).to.equal(0)
  })

  it("shares the principal allowance across global and collection grants", async function () {
    const s = await loadFixture(allowlist)
    await time.increaseTo(s.opens)
    const all = "0x8888888888888888888888888888888888888888"
    const order = { ...s.args, from: s.recipient, delegator: s.buyer }
    const d = s.delegation.connect(s.buyer)
    for (const [scope, code] of [[all, 1], [all, 2], [s.core, 1]]) {
      await d.registerDelegationAddress(scope, s.recipient, s.end, code, true, 0)
      if (scope === all) await mint(s, order)
      else await expect(mint(s, order)).to.be.revertedWith("AL limit")
      await d.revokeDelegationAddress(scope, s.recipient, code)
    }
    expect(await s.core.retrieveTokensMintedALPerAddress(1, s.buyer)).to.equal(2)
    expect(await s.core.balanceOf(s.recipient)).to.equal(2)
    expect(await s.minter.collectionTotalAmount(1)).to.equal(2n * price)
  })

  it("applies collection delegation to the principal and respects revocation", async function () {
    const s = await loadFixture(allowlist)
    await time.increaseTo(s.opens)
    const order = { ...s.args, from: s.recipient, delegator: s.buyer }
    await expect(mint(s, order)).to.be.revertedWith("No delegation")
    const registry = s.delegation.connect(s.buyer)
    await registry.registerDelegationAddress(s.core, s.recipient, s.end, 2, true, 0)
    await mint(s, order)
    expect(await s.core.ownerOf(first)).to.equal(s.recipient.address)
    expect(await s.core.retrieveTokensMintedALPerAddress(1, s.buyer)).to.equal(1)
    expect(await s.core.retrieveTokensMintedALPerAddress(1, s.recipient)).to.equal(0)
    await registry.revokeDelegationAddress(s.core, s.recipient, 2)
    await expect(mint(s, order)).to.be.revertedWith("No delegation")
  })
})

describe("Pricing", function () {
  it("keeps a zero-rate periodic price flat across a paid mint", async function () {
    const s = await loadFixture(sale)
    await s.minter.setCollectionCosts(1, 1234, 100, 0, 60, 3, s.core)
    expect(await s.minter.getPrice(1)).to.equal(1234)
    await mint(s, { value: 1234n })
    expect(await s.minter.getPrice(1)).to.equal(1234)
  })

  for (const [model, rate, points] of [
    ["linear", 300, [[0, 1000], [59, 1000], [60, 700], [179, 400], [180, 100], [240, 100]]],
    ["interpolated", 0, [[0, 1000], [30, 760], [60, 500], [90, 440], [120, 333], [600, 100]]],
  ]) {
    it("quotes " + model + " steps, the floor and the post-sale fallback", async function () {
      const s = await loadFixture(sale)
      const start = (await time.latest()) + 30
      await addCollection(s, 2, { option: 2, rate, start, end: start + 600 })
      for (const [offset, expected] of [...points, [601, 1000]]) {
        await time.increaseTo(start + offset)
        expect(await s.minter.getPrice(2), "offset " + offset).to.equal(expected)
      }
    })
  }

  it("limits periodic orders and carries unused periods forward", async function () {
    const s = await loadFixture(sale)
    const start = (await time.latest()) + 20
    await addCollection(s, 2, { option: 3, rate: 10, start, end: s.end })
    await time.setNextBlockTimestamp(start)
    await mint(s, { id: 2 })
    await expect(mint(s, { id: 2, value: 1100 })).to.be.revertedWith("1 mint/period")
    await time.setNextBlockTimestamp(start + 120)
    await expect(mint(s, { id: 2, count: 2, value: 2200 })).to.be.revertedWith("1 mint/period")
    await mint(s, { id: 2, value: 1100 })
    await mint(s, { id: 2, value: 1200 })
    expect(await s.minter.getPrice(2)).to.equal(1300)
    expect(await s.minter.collectionTotalAmount(2)).to.equal(3300)
    expect(await s.minter.lastMintDate(2)).to.equal(start + 120)
    await s.minter.excludeTokensOrResetLD(1, 2, 1)
    expect(await s.minter.getPrice(2)).to.equal(1200)
  })
})
