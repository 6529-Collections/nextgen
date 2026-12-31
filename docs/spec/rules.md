# NextGen behavior and test index

Use this index to find a rule and the exact Mocha cases that exercise it.
[The test map](../testing.md#test-map) links each suite to its implementation.
Rules describe both checkout variants unless a row names a narrower target.
The historical rows use [Minter 1.10 with local dependencies](../mainnet.md#local-historical-tests).

From `hardhat/`, run `npm run check`. The [checker](../../hardhat/scripts/rules.js)
compares each target's passing cases with this index in both directions.
The extended run adds ledger seeds 6532 through 6544 to LED-01.
A match confirms that a case ran. Review the assertions to see how much
of the rule it covers.

## Authority and configuration

| Rule | Expected behavior | Target | Passing cases |
| --- | --- | --- | --- |
| ADM-01 | The owner controls global grants. Collection grants stop at the collection boundary and end on revocation. | Both | `Authority and collection state separates owner, global admin and revocable collection grants`<br>`Authority and collection state records the deployer and changes global grants independently` |
| ADM-02 | A batch gives a caller only the selected functions. Revoking the batch removes those permissions. | Both | `Authority and collection state limits a batch of function grants to the named selectors and revokes them` |
| ADM-03 | Modules follow their new registry after a change. The old grant alone no longer suffices. | Both | `Configuration readback rotates the admin registry across modules and verifies the new grants` |
| ADM-04 | Only the configured Minter can use the Core mint entry points. | Both | `Authority and collection state reserves Core minting for the minter even when the caller is an admin` |
| ADM-05 | A new registry owner can manage grants without a global grant. Existing grants stay independent. | Both | `Collection boundaries preserves independent grants when registry ownership changes` |
| COL-01 | Create the collection before setting its data. Set data before costs and costs before phases. | Both | `Authority and collection state requires creation, data and costs in order` |
| COL-02 | Edits can change the artist before signing. After signing, the artist stays fixed. A collection admin can still adjust limits and prices until the grant ends. | Both | `Configuration readback models artist, price and limits across grant, signature, revocation and freeze` |
| COL-03 | The initial token range survives later data edits. The recorded artist signs once. | Both | `Authority and collection state keeps the signed artist and original cap on later data edits` |
| COL-04 | Freeze requires a closed sale. Final supply can take the issued count only after the configured delay. | Both | `Authority and collection state freezes edits after close and finalizes only beyond the delay` |
| COL-05 | Changes to the description, script and base URI remain independently readable. | Both | `Configuration readback round trips collection description, script edits and the base URI independently` |
| COL-06 | The collection reports the configured prices, phase bounds, auction terms and separate split approvals. | Both | `Configuration readback reads back prices, phase order, auction terms and both split approvals` |
| COL-07 | Five collections on one Core keep their sale balances, quotes, artwork and auction results separate. | Both | `Five collections on one Core keeps balances, prices, artwork and auction settlement independent` |
| COL-08 | A zero cap reserves an empty range. A later data edit can assign its first token without changing another collection. | Both | `Collection boundaries keeps adjacent collection records separate and reserves an empty range at zero` |
| COL-09 | The latest delay sets the finalization threshold. The final cap includes burned indices. | Both | `Collection boundaries applies the latest delay and includes burned indices in final supply` |

## Tokens and metadata

| Rule | Expected behavior | Target | Passing cases |
| --- | --- | --- | --- |
| NFT-01 | The supported ERC interfaces and royalty quote agree with the configured basis points. | Both | `Ownership and exchanges reports ERC standards and computes the default royalty in basis points` |
| NFT-02 | Transfer clears approval. Burning reduces live supply and leaves the issued index consumed. | Both | `Ownership and exchanges clears approval on transfer and never reuses a burned index` |
| NFT-03 | An internal exchange burns the original and preserves its owner and data on the replacement. | Both | `Ownership and exchanges burns internally into a new collection with the same owner and data` |
| NFT-04 | An external exchange takes custody of the approved token and issues to its former owner. | Both | `Ownership and exchanges swaps an approved ERC721 into custody and mints to its original owner` |
| NFT-05 | Internal exchanges include both public endpoints. External exchanges switch to public data at the allowlist end. | Both | `Ownership and exchanges accepts internal exchanges at both public endpoints`<br>`Ownership and exchanges changes external exchanges from allowlist to public at the exact boundary` |
| NFT-06 | Both endpoints belong to the burn range. Owned tokens outside it remain untouched. | Both | `Collection boundaries burns both range endpoints and rejects owned tokens from adjacent collections` |
| NFT-07 | An approved operator can exchange a token. The original owner receives the replacement and its public mint count. | Both | `Collection boundaries credits a replacement to the original owner when an approved operator exchanges it` |
| EXC-01 | Airdrops fill consecutive indices through the last slot. Each recipient's count includes every batch sent to that address. | Both | `Exchange boundaries assigns each airdrop batch to its recipient through the last index` |
| EXC-02 | Burns include both endpoints of the source range and public sale window. The replacement inherits the data and its collection receives the price after refunds. | Both | `Exchange boundaries burns both source endpoints and credits only the replacement price` |
| EXC-03 | External swaps include both endpoints of the configured range and public sale window. A price or supply rejection leaves the original token with its owner. | Both | `Exchange boundaries enforces the configured swap range and restores custody on rejected orders` |
| EXC-04 | Before and after the public sale, both exchanges leave the source token and approval intact. | Both | `Exchange boundaries leaves source tokens untouched outside the replacement sale window` |
| EXC-05 | Either use case (1 or 2) permits a delegate to swap at global or collection scope. The original owner receives the replacement and the public mint credit. | Both | `Delegated exchanges accepts either use case independently at global and collection scope` |
| EXC-06 | The owner must also approve the minter to transfer the token. The delegate pays and the owner's allowlist count increases. | Both | `Delegated exchanges requires separate token approval and credits the owner's allowlist count` |
| EXC-07 | Public exchanges pass phase 2 and the original owner to Core. | Both | `Mint integration sends phase two and the token owner to Core for a public exchange` |
| EXC-08 | Each airdrop row sends its own salt to Core. | Both | `Mint integration forwards a distinct salt for each airdrop row` |
| EXC-09 | A missing salt on the second row cancels the entire airdrop. | Both | `Mint integration rolls back the whole airdrop when the second salt is missing` |
| ART-01 | The renderer assembles dependencies, token data and scripts in order. | Both | `Rendering and randomness assembles dependency chunks, metadata and the embedded HTML in order` |
| ART-02 | The local ARRNG provider records configuration and request funding. | Both | `Configuration readback configures provider parameters and funds an ARRNG request locally` |
| ART-03 | Each pending token receives its own callback result even when responses arrive in reverse order. | Both | `Rendering and randomness VRF resolves two pending tokens in reverse order exactly once`<br>`Rendering and randomness ARRNG resolves two pending tokens in reverse order exactly once` |
| ART-04 | The word pool spans indexes 0 through 99. | Both | `Rendering and randomness returns the first and last pool words` |
| ART-05 | The renderer follows dependency edits, removals and registry changes for a minted token. | Both | `Rendering boundaries renders current dependency chunks after replacement, removal and registry changes` |
| ART-06 | Editing one script chunk or clearing the full script preserves the base URI. | Both | `Rendering boundaries edits one script chunk and clears the full script without changing the base URI` |
| ART-07 | Metadata pairs images and attributes by token and embeds the current script and token data. | Both | `Rendering boundaries pairs images and attributes by token and rebuilds the complete metadata after an edit` |
| ART-08 | NXT records the new pool and delivers the next result to the replacement Core. | Both | `Rendering boundaries uses the replacement NXT pool and Core for the next mint` |
| ART-09 | Each request maps to its own token and collection. An empty base URI stays empty through delivery. | Both | `Rendering boundaries VRF keeps two collection requests separate through delivery`<br>`Rendering boundaries ARRNG keeps two collection requests separate through delivery` |
| ART-10 | A full collection edit changes the license and rendered dependency but preserves the base URI. | Both | `Metadata lifecycle updates the license and dependency for an existing token without replacing its base URI` |
| ART-11 | URI reads, script reads and token data edits require a minted token. An unminted token cancels the entire image batch. | Both | `Metadata lifecycle rejects unminted token reads and edits and rolls back the preceding image row` |
| ART-12 | A freeze requires a closing time. A frozen collection cancels the entire image batch. | Both | `Metadata lifecycle requires a closing time to freeze and checks each collection in an image batch` |
| ART-13 | Onchain metadata renders during a pending request. A single slash works as a base URI before and after delivery. | Both | `Metadata lifecycle renders pending onchain metadata and honors a one-character base URI before and after delivery` |
| ART-14 | VRF and ARRNG take configuration changes from the replacement admin registry. | Both | `Provider configuration moves VRF and ARRNG configuration to the replacement admin registry` |
| ART-15 | VRF sends the configured subscription ID to the provider on the next request. | Both | `Provider configuration sends the current subscription ID with each VRF request` |
| ART-16 | Each NXT word and number uses the inputs from its own issuance block. | Both | `Provider configuration matches the NXT word and number to the block that issued each token` |
| ART-17 | The registry stores the dependency key in the first word of the script record. | Both | `Mint integration stores the dependency name alongside its script` |

## Delegation registry

| Rule | Expected behavior | Target | Passing cases |
| --- | --- | --- | --- |
| DEL-01 | The two indexes agree on the parties, token scope and expiry. | Both | `Delegation registry indexes both parties, token scope and active dates` |
| DEL-02 | Replacement removes the earlier delegate. Batch revocation updates both directions. | Both | `Delegation registry replaces a delegate and revokes both sides of a batch` |
| DEL-03 | Recipient locks block new grants at the selected scope. | Both | `Delegation registry honors a recipient's global, collection and use-case locks`<br>`Delegation registry applies use-case limits, collection locks and batch size limits` |
| DEL-04 | A designated manager can grant and revoke within the collection. A global manager loses that authority on revocation. | Both | `Delegation registry allows a designated manager to grant and revoke a collection delegation`<br>`Delegation registry uses a global manager until the manager grant is revoked` |
| DEL-05 | Dated reads exclude grants at their expiry. Revoking the pair removes repeated grants from both indexes. | Both | `Delegation registry replays expiry and revocation for multiple token grants in both indexes`<br>`Delegation registry tracks the most recent parties before and after removing a repeated grant` |
| DEL-06 | Consolidation requires two directions. Either direction can use the all-collections address. | Both | `Delegation registry recognizes reciprocal links across all collection scopes and clears each pair`<br>`Delegation registry requires reciprocal consolidation and accepts an all-collections counterpart` |
| DEL-07 | A five-entry batch shares a registration time. The latest read uses the last tied entry. Dated reads keep active delegates first and pad the remaining slots with zero addresses. | Both | `Registry boundaries indexes and revokes five grants with tied dates and mixed token scopes` |
| DEL-08 | When two principals register in one block, the last indexed principal wins the tie. The expiry filter runs independently. | Both | `Registry boundaries picks the last indexed principal on a tie and filters by expiry separately` |
| DEL-09 | Revoking a managed pair clears all its token grants for that use case and preserves unrelated entries in both indexes. | Both | `Registry boundaries removes repeated managed grants while preserving neighboring index entries` |
| DEL-10 | Replacement emits revocation, registration and update events in order. Only an explicit counter update raises the use case ceiling. | Both | `Registry boundaries reports replacement in order and changes the use case ceiling only on request` |
| DEL-11 | The owner can remove a managed grant in the middle of both lists while preserving the other delegates and principals. | Both | `Managed grants preserves both indexes when the owner revokes a middle entry` |
| DEL-12 | A manager can register and revoke a use case 1 grant for the second principal in the all-collections list. Both lists retain their other entries. | Both | `Managed grants uses the second global principal for managed registration and revocation` |
| DEL-13 | Neither the owner nor the manager emits a revocation event when the principal has no delegates for that collection and use case. | Both | `Managed grants emits no revocation events for an empty forward list` |
| DEL-14 | Managed grants reject use cases zero and 1000 at the initial ceiling of 999. A recipient can block a grant globally, by collection or by use case in either scope. | Both | `Managed grants checks the use case range and each recipient lock before a managed grant` |
| RDS-01 | Delegation keys use packed inputs. Both address indexes record the first grant. | Both | `Delegation readbacks matches packed lookup keys and reports the first grant on both sides` |
| RDS-02 | Repeated grants preserve token scope and expiry. Active lists exclude grants at expiry and pad unused slots with zero addresses. | Both | `Delegation readbacks keeps repeated grants aligned by scope and filters at exact expiry` |
| RDS-03 | Both indexes identify the latest registration by timestamp after a revocation changes their order. | Both | `Delegation readbacks finds the newest registration after revocation reorders both indexes` |

## Minting and pricing

| Rule | Expected behavior | Target | Passing cases |
| --- | --- | --- | --- |
| MNT-01 | A gift charges the sender and returns excess wei. The recipient owns the token. | Both | `Public sale charges the sender for a gift and refunds every excess wei` |
| MNT-02 | A zero count, an oversized order or an underpayment leaves supply and proceeds unchanged. | Both | `Public sale rejects zero quantity without changing supply or proceeds`<br>`Public sale rejects oversized order without changing supply or proceeds`<br>`Public sale rejects one wei short without changing supply or proceeds` |
| MNT-03 | Public orders accumulate against the sender limit. Issuance stops at the cap. | Both | `Public sale accumulates orders per sender and stops at the last available token` |
| MNT-04 | Both public endpoints accept orders. The allowlist excludes its end. | Both | `Public sale opens and closes on inclusive public timestamps`<br>`Allowlist and delegation preserves proven data, charges the allowance, then changes phase at the exact end` |
| MNT-05 | If the last airdrop exceeds supply the whole batch rolls back. | Both | `Public sale rolls back a multi-recipient airdrop when the final batch exceeds supply` |
| MNT-06 | An allowlist proof binds account, quantity and data to the root. | Both | `Allowlist and delegation binds account, allowance, data and sibling to the root` |
| MNT-07 | Accepted delegates share the principal’s allowance. A revoked grant no longer qualifies. | Both | `Allowlist and delegation shares the principal allowance across global and collection grants`<br>`Allowlist and delegation applies collection delegation to the principal and respects revocation` |
| MNT-08 | The Minter passes public phase 2 and the recipient to Core. | Both | `Mint integration sends phase two to Core for a public purchase` |
| PRC-01 | A zero periodic rate keeps the unit price flat. Unused periods carry forward. | Both | `Pricing keeps a zero-rate periodic price flat across a paid mint`<br>`Pricing limits periodic orders and carries unused periods forward` |
| PRC-02 | Linear discounts count whole periods and stop at the floor. Interpolated quotes follow the elapsed interval. | Both | `Pricing quotes linear steps, the floor and the post-sale fallback`<br>`Pricing quotes interpolated steps, the floor and the post-sale fallback`<br>`Generated price quotes matches linear discounts and the floor for large wei amounts, seed 2917` |
| PRC-03 | A batch uses the discounted price at mint time. The last discount stops at the floor even when the remaining difference is less than one full step. | Both | `Price boundaries charges the discounted batch price and clamps the last partial discount` |
| PRC-04 | The interpolated discount rounds down per second. The quote can reach the floor before the next period begins. | Both | `Price boundaries rounds each interpolation step before reaching the floor midperiod` |
| PRC-05 | Excluded airdrops leave both the periodic clock and the price unchanged. Resetting the clock preserves the exclusions. | Both | `Price boundaries excludes airdrops from both the periodic clock and the rounded price` |
| PRC-06 | Allowlist rules take priority when phases overlap. A public order must fit in the remaining supply. | Both | `Price boundaries applies allowlist priority during overlap and refuses a batch past the final index` |
| PRC-07 | A 1% rate adds one wei to a price of 199 wei after the first mint and another wei after the next mint. | Both | `Mint timing increments the periodic price at the smallest positive percentage` |
| PRC-08 | The first periodic slot starts at the allowlist start even if public access opens earlier. | Both | `Mint integration waits for the first periodic slot even when public access opens earlier` |
| PRC-09 | A zero rate returns the base quote even before supply catches up to exclusions. | Both | `Mint integration quotes a zero rate before the excluded supply arrives` |
| LED-01 | Issued supply, owners, balances, payer counts and proceeds follow the ordered calls, including rejected underpayments. | Both | `Ledger invariants matches the independent model for seed 6529`<br>`Ledger invariants matches the independent model for seed 6530`<br>`Ledger invariants matches the independent model for seed 6531` |

## Auctions and settlement

| Rule | Expected behavior | Target | Passing cases |
| --- | --- | --- | --- |
| AUC-01 | Hardhat takes an absolute deadline at least 600 seconds ahead. Bidding can start immediately. | Hardhat | `Auction Hardhat requires at least 600 seconds and accepts bids immediately` |
| AUC-02 | Root stores a start time and rejects bids before it. | Root | `Auction root stores the start and opens bidding exactly then` |
| AUC-03 | The next bid must cover the rounded increment. A successful bid replaces and refunds the leader. | Both | `Auction tracks the leader, escrow and rounded minimum through repeated bids` |
| AUC-04 | A late bid extends the deadline. Only one claim can settle after the deadline. | Both | `Auction refunds the displaced bidder, extends the deadline and settles once` |
| AUC-05 | A paused auction rejects bids. An active auction applies its configured minimum. | Both | `Auction honors a pause and a newly configured opening price` |
| AUC-06 | Without a bid, the seller keeps the token. | Both | `Auction leaves an unbid token with the seller` |
| AUC-07 | Bids at the extension boundary and the deadline qualify for the variant’s deadline update. | Both | `Auction accepts bids at the extension boundary and the deadline` |
| AUC-08 | Each displaced bidder gets one refund. A rejected payout preserves escrow and allows a later claim. | Both | `Settlement boundaries refunds each leader once and retries a rejected auction payout` |
| AUC-09 | The auction contract can replace its Minter while keeping the same Core. | Both | `Settlement boundaries reads back the replacement Minter without changing the Core` |
| AUC-10 | Hardhat counts auction slots from the sale start after excluding airdrops. Root can issue before the sale. Both reject the first index beyond supply. | Both | `Mint timing applies the variant clock after excluded airdrops and stops at the final token` |
| AUC-11 | A rounded increment of zero allows equal bids. The auction refunds the displaced bidder and pays out one wei on claim. | Both | `One wei settlement refunds a tied bid when the increment rounds to zero and settles one wei` |
| PAY-01 | Settlement requires proposals and approval. It clears the credited amount once. | Both | `Primary proceeds requires two proposals, approves the artist split and pays all five recipients once` |
| PAY-02 | Each payee receives its own rounded share. The Minter retains the rounding remainder. | Both | `Payout rounding settles five shares from 1000 wei`<br>`Payout rounding settles five shares from 199 wei`<br>`Payout rounding settles five shares from 12345 wei`<br>`Payout rounding settles five shares from 5001 wei` |
| PAY-03 | Clearing one approval requires a new proposal for that split only. | Both | `Settlement boundaries requires a fresh proposal only for the split that was cleared` |
| PAY-04 | A rejected team payment restores the credited proceeds and all balances. Retrying a valid split leaves the rounding remainder. | Both | `Settlement boundaries restores proceeds on a failed team payment and retains the rounded remainder on retry` |
| PAY-05 | The Minter and auction contract send residual funds to the registry owner and record the caller. | Both | `Settlement boundaries sends residual balances to the registry owner and records the caller` |
| PAY-06 | Primary and secondary proposals start unapproved. A single artist can receive all proceeds from a one wei mint. | Both | `One wei settlement keeps proposals pending until approval and pays the entire mint price to one artist` |
| PAY-07 | The approved artist shares and the team shares must total 100 at payment. A later change to the split takes effect through a new approved proposal. | Both | `Payout shares refuses an approved proposal after the artist share changes from 75 to 50`<br>`Payout shares refuses an approved proposal after the artist share changes from 75 to 90`<br>`Payout shares refuses a proposal approved after the artist share changed`<br>`Payout shares pays a fresh proposal for the changed share from its own collection only` |

## Historical Minter 1.10

| Rule | Expected behavior | Target | Passing cases |
| --- | --- | --- | --- |
| HIS-01 | Public gifts charge the sender, return the excess and respect the cap. | Historical | `Minter 1.10 charges for gifts, refunds excess and stops at the cap` |
| HIS-02 | The auction mint takes an end time at least 600 seconds ahead. The ABI omits the extension method. | Historical | `Minter 1.10 takes an absolute deadline at least 600 seconds ahead without an extension method` |
| HIS-03 | Separate setters change the Core and the admin registry. | Historical | `Minter 1.10 rotates the Core and admin registry through separate setters` |
| HIS-04 | Public mints include both endpoint timestamps and reject orders immediately outside them. | Historical | `Minter 1.10 enforces the public opening and closing timestamps` |
| HIS-05 | An approved delegate uses the principal's single allowance. A later public mint uses a separate count. | Historical | `Minter 1.10 applies a delegated allowlist credit once and separates the public count` |
| HIS-06 | Linear discounts apply on the period boundary and stop at the configured floor. | Historical | `Minter 1.10 charges the declining price and clamps the final discount` |
| HIS-07 | Excluded airdrops consume supply without advancing the periodic price or slot. | Historical | `Minter 1.10 excludes an airdrop from periodic pricing and mint timing` |
| HIS-08 | An internal exchange burns the old token, preserves the first purchase count and credits the second collection. | Historical | `Minter 1.10 preserves the purchase count and credits the replacement after a burn` |
| HIS-09 | Only an approved proposal can settle proceeds. A single payment empties the collection ledger. | Historical | `Minter 1.10 requires approval and settles the primary proceeds once` |

## Open questions

These behaviors remain outside the automated rules above.

| Gap | What remains unverified | Current evidence |
| --- | --- | --- |
| GAP-01 | Original Pebbles storage and all external dependencies during each mint | [Historical runtime and ownership checks](../mainnet.md#ownership-at-sellout) |
| GAP-02 | Provider uptime, fees and callback gas under real network conditions | [Local provider doubles](../testing.md#evidence-and-limits) |
| GAP-03 | How a third-party ERC-721 implementation handles exchange custody | [Local exchange tests](../../hardhat/test/core.test.js) |
| GAP-04 | Every possible payout recipient and external call outcome | [Five-payee arithmetic and selected mutations](../testing.md#arithmetic-and-mutation-checks) |
| GAP-05 | Publication dates and continued availability of the off-chain artwork | [Pinned metadata flags](../mainnet.md) |
