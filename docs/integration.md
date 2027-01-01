# Integrating NextGen

Use the Core and Minter from the same deployment. Compare `core.minterContract()` and `minter.gencore()` with the addresses you intend to call.

The [local mint](../hardhat/scripts/example.js) runs on a temporary chain. The examples use the local builds, ethers v6, integer wei and Unix seconds. Check the [mainnet addresses and Minter differences](mainnet.md#source-comparison) before using mainnet. The deployed Minter lacks the setter that the local auction contracts use to extend a deadline.

## Quote a mint

Read these values at the same block if possible. Recheck them before submitting.

| Read | Return order |
| --- | --- |
| `core.retrieveCollectionAdditionalData(id)` | Artist address, public limit, issued count, cap, finalization delay, randomizer |
| `minter.retrieveCollectionPhases(id)` | Allowlist start, allowlist end, Merkle root, public start, public end |
| `minter.retrieveCollectionMintingDetails(id)` | Starting price, floor, rate, period, sale option, delegation collection address |
| `minter.getPrice(id)` | Current unit price in wei |

The allowlist includes its start and excludes its end. Public minting includes both endpoints. When intervals overlap, the allowlist branch runs first. A price alone does not establish eligibility. A closed sale can still quote a price.

| Sale option | How to interpret the quote |
| --- | --- |
| 1, fixed | Starting price per token. The fallback branch also returns this value. |
| 2, descending | From allowlist start through public end, the price falls toward the floor. A positive rate sets the discount in wei per complete period. |
| 3, periodic | One token per order. Each elapsed period adds capacity. Unused capacity carries forward. Price is the starting price plus an increment per issued token after exclusions. The increment is the starting price times rate divided by 100, rounded down. |

With a zero rate in option 2, the Minter interpolates between successive divisions of the starting price. It divides the price difference by the period length in seconds, rounds down, then multiplies by the seconds elapsed in the current period.

For example, take a 60-second period and a starting price of 1,000 wei. The first period targets 500 wei, so the discount rounds down to 8 wei per second. At 30 seconds, the quote is 760 wei if the floor is at or below that price. [Pricing tests](../hardhat/test/mint.test.js) cover these boundaries.

For a public-only timed sale, set both allowlist endpoints to the public start. Use a positive period for timed models.

## Submit an order

The [Minter](../hardhat/smart-contracts/MinterContract.sol) accepts `mint(collectionId, quantity, maxAllowance, tokenData, mintTo, proof, delegator, salt)`. Send at least `getPrice(id) * quantity`. Excess is returned to the caller. A contract caller must accept the refund call, including a zero-value call.

Public orders count against the sender even for a gift. Core stores the string `"public"` including the quotes. For an allowlist order, the leaf binds the principal address, the allowance and the exact data string. The following is the leaf calculation used by the [two-leaf fixture](../hardhat/test/mint.test.js).

```js
const packed = ethers.solidityPackedKeccak256(
  ["address", "uint256", "string"],
  [principal, allowance, tokenData]
)
const leaf = ethers.keccak256(packed)
```

Supply sibling hashes from the collection's tree. Each pair is sorted before hashing. A different space in a JSON string changes the leaf. For self-minting, use the caller as principal and `ethers.ZeroAddress` as delegator. For delegated minting, use the delegator as principal. The recipient still comes from `mintTo`. The allowlist counter belongs to the principal.

The Minter consults `retrieveGlobalStatusOfDelegation` for use cases 1 or 2 on the all-collections address or the configured collection. Date-filtered registry views are separate. When using `retrieveActiveDelegations`, filter zero addresses from the result. Expired registrations can leave padded slots. See the [registry tests](../hardhat/test/delegation.test.js).

## Read the result

Wait for the receipt and use the Core's ERC-721 `Transfer` logs from the zero address. A preflight read of the next ID can become stale. Collection `c` starts at `c × 10,000,000,000`. The first token in collection 1 is 10000000000, displayed as edition #0 by the on-chain metadata path.

| Question | Read |
| --- | --- |
| Who holds it now? | `ownerOf(tokenId)` reverts for nonexistent or burned tokens. |
| Which collection issued it? | `viewColIDforTokenID(tokenId)` |
| How many indices have been used? | `viewCirSupply(id)` counts issuance, including airdrops and burned tokens. Burns never recycle indices. |
| How many tokens remain live? | `totalSupplyOfCollection(id)` deducts burns. `totalSupply()` covers the whole Core. |
| Is the hash ready? | `retrieveTokenHash(tokenId)` is initially zero for a pending provider request. |
| What does the renderer receive? | `tokenData(tokenId)`, `retrieveGenerativeScript(tokenId)` and `tokenURI(tokenId)` |

With a nonempty base URI and off-chain metadata mode, the suffix is `pending` until the hash arrives, then the decimal token ID. With an empty base URI the result is empty. On-chain mode returns UTF-8 JSON with a base64 HTML animation. Treat token data and HTML as untrusted content. The [rendering tests](../hardhat/test/core.test.js) decode the payload without executing it.

## Auctions

Check [which clock the Minter uses](architecture.md#auction-variants) first.

In the Hardhat tree, `mintAndAuction` needs a positive period even for a fixed-price sale. Set the allowlist start timestamp to at least the period in seconds.

Periodic mints (sale option 3) and auction mints share `lastMintDate(collectionId)` in the Hardhat tree. If the value is zero, the first slot opens at the allowlist start. Otherwise, the next slot opens one period after the stored timestamp.

The [Minter](../hardhat/smart-contracts/MinterContract.sol) records the scheduled time of the slot. It adds one period to the allowlist start for each token issued before the mint, after [excluding any designated airdrops](../hardhat/test/mint-timing.test.js). Unused slots can accumulate.

For example, with a 60-second period, a first periodic mint 13 seconds after the allowlist start leaves 47 seconds until the next auction slot.

The root tree takes an auction start time and skips this period check.

The seller retains the token until settlement. The seller must approve Auctions for the transfer. An admin configures the minimum, percentage increment, extension seconds, payout address and enabled flag with `setCollectionAuctionData`. Grant Auctions the Minter's `updateAuctionEndTime` selector to process extensions.

- Read `getAuctionStatus`, `getAuctionEndTime`, `auctionClaim` and the collection terms. Check the start on the root variant. Status alone does not establish an open auction.
- Send the full bid to `participateToAuction(tokenId)`. The first bid must meet the minimum. Later bids must cover the previous bid plus its percentage increment, rounded down. The displaced bidder receives the previous bid back.
- Watch `Participate` and read the deadline again after a late bid. The end itself accepts bids. A successful `claimAuction` requires a later block and a nonzero bid.
- Check `ClaimAuction` and the Core transfer. Auction ETH goes to the configured payout address separately from Minter sales.

## Proceeds and royalties

The Minter credits the price after refunds to `collectionTotalAmount`. Set primary and secondary splits independently, each totaling 100. Propose three artist-side addresses per split. Their percentages must add up to the artist's share of the whole sale. Both proposals must exist for approval. Primary approval enables `payArtist` with two team addresses and their percentages.

`payArtist` requires the three approved artist percentages and the two team percentages to total 100. Changing the split later leaves an approved proposal in force. To pay a different share, clear the primary approval, set the split, propose again and approve. The [payout share tests](../hardhat/test/payout-shares.test.js) cover both cases. The [deployed Minter](mainnet.md) compares the team percentages with the current artist share instead. Before paying there, check that the approved percentages still add up to that share.

For example, on 3,000 wei the [settlement fixture](../hardhat/test/settlement.test.js) pays 1,500, 600 and 150 wei to three artist-side recipients and 450 and 300 wei to the team. Each amount uses integer division independently. Rounding can leave wei in the contract even after the collection ledger resets.

Core's ERC-2981 `royaltyInfo(tokenId, salePrice)` quotes a separate default of 690 basis points. Reading this value makes no payment. The Minter's secondary address records are separate from the Core quote.

## Related reading

- [NextGen overview](../README.md)
- [Architecture and roles](architecture.md)
- [Interfaces and storage](interfaces.md)
