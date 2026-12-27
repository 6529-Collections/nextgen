// Original survivor cohort at 61992a0. The eight Minter detections and
// four equivalent Minter edits occur in both builds. Count shared code once.
const assert = require("node:assert/strict")

const groups = {
  initialSupply: [
    "NextGenCore.setCollectionData.statement.7",
  ],
  salt: [
    "MinterContract.airDropTokens.index.3",
  ],
  purchase: [
    "MinterContract.mint.statement.0",
    "MinterContract.mint.number.1",
  ],
  clock: [
    "MinterContract.mint.number.5",
    "MinterContract.mint.statement.13",
  ],
  exchange: [
    "MinterContract.burnOrSwapExternalToMint.statement.3",
    "MinterContract.burnOrSwapExternalToMint.number.2",
  ],
  approval: [
    "MinterContract.proposePrimaryAddressesAndPercentages.statement.7",
    "MinterContract.proposeSecondaryAddressesAndPercentages.statement.7",
  ],
  floor: [
    "MinterContract.getPrice.statement.1",
    "MinterContract.getPrice.comparison.7",
  ],
  quote: [
    "MinterContract.getPrice.comparison.9",
  ],
  dependency: [
    "DependencyRegistry.addDependency.statement.0",
  ],
  emptyLoop: [
    "NFTdelegation.registerDelegationAddressUsingSubDelegation.comparison.0",
    "NFTdelegation.registerDelegationAddressUsingSubDelegation.comparison.3",
    "NFTdelegation.revokeDelegationAddress.comparison.4",
    "NFTdelegation.revokeDelegationAddress.comparison.8",
    "NFTdelegation.revokeDelegationAddressUsingSubdelegation.comparison.0",
    "NFTdelegation.revokeDelegationAddressUsingSubdelegation.comparison.3",
    "NFTdelegation.revokeDelegationAddressUsingSubdelegation.comparison.12",
    "NFTdelegation.revokeDelegationAddressUsingSubdelegation.comparison.16",
    "NFTdelegation.retrieveTokenStatus.comparison.0",
    "NFTdelegation.retrieveSubDelegationStatus.comparison.0",
    "NFTdelegation.retrieveStatusOfActiveDelegator.comparison.0",
    "NFTdelegation.retrieveDelegationAddressesTokensIDsandExpiredDates.comparison.3",
    "NFTdelegation.retrieveActiveDelegations.comparison.3",
    "NFTdelegation.retrieveMostRecentDelegation.comparison.3",
    "NFTdelegation.retrieveDelegatorsTokensIDsandExpiredDates.comparison.3",
    "NFTdelegation.retrieveActiveDelegators.comparison.3",
    "NFTdelegation.retrieveMostRecentDelegator.comparison.3",
  ],
  initialValue: [
    "NFTdelegation.revokeDelegationAddress.statement.3",
    "NFTdelegation.retrieveTokenStatus.statement.1",
    "NFTdelegation.retrieveStatusOfActiveDelegator.statement.0",
  ],
  pairedAddress: [
    "NFTdelegation.retrieveDelegationAddressesTokensIDsandExpiredDates.index.8",
    "NFTdelegation.retrieveActiveDelegations.index.8",
    "NFTdelegation.retrieveMostRecentDelegation.index.8",
    "NFTdelegation.retrieveDelegatorsTokensIDsandExpiredDates.index.8",
    "NFTdelegation.retrieveActiveDelegators.index.8",
    "NFTdelegation.retrieveMostRecentDelegator.index.8",
  ],
}

const witnesses = {
  salt: "Mint integration forwards a distinct salt for each airdrop row",
  purchase: "Mint integration sends phase two to Core for a public purchase",
  exchange: "Mint integration sends phase two and the token owner to Core for a public exchange",
  clock: "Mint integration waits for the first periodic slot even when public access opens earlier",
  quote: "Mint integration quotes a zero rate before the excluded supply arrives",
  dependency: "Mint integration stores the dependency name alongside its script",
}

function review(tree, edits, baseline) {
  const expected = new Map()
  for (const [group, ids] of Object.entries(groups)) {
    for (const id of ids) {
      if (tree === "root" && !id.startsWith("MinterContract.")) continue
      assert(!expected.has(id), "Duplicate review ID " + id)
      expected.set(id, witnesses[group] || null)
    }
  }
  const selected = edits.filter(e => expected.has(e.id))
  assert.equal(selected.length, tree === "root" ? 12 : 40)
  assert.equal(selected.length, expected.size)
  const survivors = selected.filter(e => !expected.get(e.id)).map(e => e.id)
  assert.deepEqual(survivors, baseline.survivors, "Review changed equivalence groups")
  return {
    selected,
    check(id, outcome) {
      assert(expected.has(id))
      const title = expected.get(id)
      assert.equal(outcome.result, title ? "assertion" : "survived", id)
      if (title) assert.equal(outcome.title, title, id)
    },
  }
}

module.exports = review
