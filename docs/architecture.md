# Architecture and roles

Core records token ownership. The Minter sets the terms for issuing tokens.
Both local variants use administrative and auction methods that differ
from those of the earlier [mainnet Minter](mainnet.md#source-comparison).

## Follow one token

```mermaid
flowchart LR
  Collector -->|mint and pay| Minter
  Minter -->|check delegation| Delegation
  Minter -->|mint| Core
  Core -->|request hash| Randomizer
  Randomizer -->|setTokenHash| Core
  Core -->|read script chunks| Registry
  Bidder -->|bid| Auctions
  Auctions -->|read or extend deadline| Minter
  Auctions -->|transfer on claim| Core
```

1. [Admins](../hardhat/smart-contracts/NextGenAdmins.sol) holds grants. Core, Minter,
   Auctions, the dependency registry and the randomizers consult it independently.
2. [Core](../hardhat/smart-contracts/NextGenCore.sol) assigns collection IDs starting
   at one. It stores the artist, scripts, mint counters, token data, ownership and
   ERC-2981 royalty settings. One ERC-721 address serves all collections in a Core.
3. [Minter](../hardhat/smart-contracts/MinterContract.sol) stores phases, prices,
   Merkle roots, proceeds and split proposals. It consults the
   [delegation registry](../hardhat/smart-contracts/NFTdelegation.sol) for delegated
   orders. The configured Minter calls Core to issue tokens.
4. Core records the token data and collection ID, calls `_safeMint`, then calls the
   collection's randomizer. [NXT](../hardhat/smart-contracts/RandomizerNXT.sol)
   uses the previous block hash and [random pool](../hardhat/smart-contracts/XRandoms.sol)
   during the mint. [VRF](../hardhat/smart-contracts/RandomizerVRF.sol) and
   [ARRNG](../hardhat/smart-contracts/RandomizerRNG.sol) record a request ID and
   return the hash later. Core accepts a hash from the selected randomizer while
   the stored value is zero.
5. Core reads dependency chunks from the [registry](../hardhat/smart-contracts/DependencyRegistry.sol)
   when composing the script. An on-chain animation can still reference an external
   library URL. Check the library and dependency registry when evaluating what a token
   needs to render.

## Who can do what

The [permissions table](permissions.md) lists administrative methods and their
selectors from both builds. The [rule index](spec/rules.md#authority-and-configuration)
links the grant and revocation rules to tests.

| Actor | Scope and examples |
| --- | --- |
| Admin registry owner | Grants and revokes global admins with `registerAdmin`. The original deployer also receives a global grant. Ownership and that grant are separate state. |
| Owner or global admin in the registry | Assigns selectors individually or in batches and grants collection roles for positive IDs. |
| Global or matching function admin | Creates collections, wires contracts, configures randomizers, airdrops, initiates auctions, approves splits and calls `payArtist`. Each function checks its own selector. |
| Collection admin | Can also set that collection's data, edit its info, change metadata mode and set prices and phases. This grant alone cannot create collections or freeze one. |
| Recorded artist | Signs once and can propose primary and secondary addresses. A global or corresponding function admin can also propose addresses. |
| Token owner or approved operator | Transfers or burns a token. An auction needs approval to transfer the seller's token on claim. |
| Any caller | Can claim a qualifying ended auction. The stored highest bidder receives the NFT and the configured payout address receives ETH. |

A selector grant uses the four-byte selector, with no target contract address in
the registry key. When reviewing a grant, check all modules sharing the registry.
The [compiled reference](interfaces.md) lists selectors. The [configuration tests](../hardhat/test/configuration.test.js)
exercise a registry change across multiple modules.

## From draft to final supply

Use [the local example](../hardhat/scripts/example.js) for the exact order of calls.

| Stage | Write | Read back |
| --- | --- | --- |
| Wire | Core `updateContracts(2, minter)` | `minterContract()` and Minter `gencore()` |
| Describe | `createCollection` | `CollectionCreated`, `retrieveCollectionInfo`, `retrieveCollectionLibraryAndScript` |
| Reserve | `setCollectionData`, `addRandomizer` | `retrieveCollectionAdditionalData`, `viewTokensIndexMin`, `viewTokensIndexMax` |
| Price | `setCollectionCosts` then `setCollectionPhases` | `retrieveCollectionMintingDetails`, `retrieveCollectionPhases`, `getPrice` |
| Sign | Artist calls `artistSignature` | `artistSigned`, `artistsSignatures` |
| Close | `freezeCollection` after a nonzero public end | `collectionFreezeStatus` |
| Finalize | `setFinalSupply` strictly after public end plus the configured delay | Updated cap and maximum token index |

An initialized nonzero cap survives later calls to `setCollectionData`. Before signing,
the artist address can change. After signing, the allowance and delay remain editable
until frozen. Signing stores the artist's string. It does not verify a separate
off-chain signature.

Freezing blocks collection data and info edits, metadata mode changes, token data
edits and image or attribute updates. It does not freeze the separate registry,
the sale contracts or every administrative action. Finalizing is separate. It sets the
cap to the number issued, including burned IDs.

## Auction variants

The root tree differs from the [Hardhat tree](../hardhat/smart-contracts)
in three files. The [Minter](../smart-contracts/MinterContract.sol) and its
[interface](../smart-contracts/IMinterContract.sol) expose different timing data.
[Auctions](../smart-contracts/NextGenAuctions.sol) uses that data to decide
when to accept bids and how to extend the deadline.

Each build has its own artifact and cache directories. The
[auction suite](../hardhat/test/settlement.test.js) checks both variants.

| Rule | Hardhat tree | Root tree |
| --- | --- | --- |
| Final argument to `mintAndAuction` | End, at least 600 seconds after the mint block | Start, with end computed as start + 600 seconds |
| Mint timing | Uses the collection's period and last mint bookkeeping | Stores the supplied start directly |
| Bidding interval | Once configured and active, through the end | From the stored start through the end, inclusive |
| Bid within the extension window | New end = bid time + extension | New end = previous end + extension |
| Start getter | Absent | `getAuctionStartTime(tokenId)` |

For an end of 1,600, a bid at 1,570 and a 120-second window, the new deadlines
are 1,690 and 1,720 respectively. The Auctions ABI alone cannot distinguish these
semantics. Compare the Minter source and the [auction flow](integration.md#auctions).

## Related reading

- [NextGen overview](../README.md)
- [Integration guide](integration.md)
- [Test map](testing.md#test-map)
