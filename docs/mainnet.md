# NextGen on Ethereum mainnet

NextGen had one collection, Pebbles by Zeblocks, at Ethereum mainnet
[block 26,710,761](https://etherscan.io/block/26710761) on December 25, 2026
at 23:50:47 UTC. The chain ID is 1. The block hash is
`0x3812bde5c39a51b315922f914cc4cc074c019760d4ea38b25a76b007b9a8e68b`.
The [6529 frontend address list](https://github.com/6529-Collections/6529seize-frontend/blob/7eae0672d378471b7f05b08f05c6a19081acbf80/components/nextGen/nextgen_addresses.ts)
identifies Core, Minter and Admins. The chain reads below establish their links.

## Collection 1 · Pebbles

[Zeblocks](https://zeblocks.com/) describes a collection of stones in which some
compositions follow a grid and others scatter freely. Core records the artist
as [0xb033…e32e](https://etherscan.io/address/0xb033DaEdCA113b0386EB3E8f4C72c79fC50Ae32e)
and the license as Creative Commons 0 (CC0).

| February 8, 2024 UTC | Block | Record |
| --- | ---: | --- |
| 02:39:47 | 19,180,531 | [Collection created](https://etherscan.io/tx/0x5fb85636a1f2853bd1dde0d082cce2c5e38469258d0cb092ae4f10f3ca718d66) |
| 04:05:59 | 19,180,953 | [First issuance, token 10000000000](https://etherscan.io/tx/0xeda3c5cd21c746952126b63653bca0c0bfeba08f5e8309df9f26b216338c1526) |
| 18:50:11 | 19,185,336 | [Last issuance, token 10000000999](https://etherscan.io/tx/0x82d4faa5cc00ba8b6f092c52a9bbadaca251779be610d2399934ca4f610341c0) |

**1,000 issued in 720 transactions − 0 burned = 1,000 outstanding.** The token
IDs are contiguous. The cap was 1,000. The next collection index was 2.
Both the collection's live supply and the entire Core's ERC-721 supply were 1,000.
Issuance counts every transfer from the zero address, including gifts. It does
not establish a sale price or count unique collectors.

At the reference block, the artist signature flag was true, the freeze flag
was false and metadata used a base URI. The NXT randomizer was assigned.
These reads describe the state at the pin. They do not date the signature or
the publication of artwork. The URI server's availability is outside this record.

## Two Core addresses

The Minter and NXT randomizer were originally constructed with [Core 10.29](https://etherscan.io/address/0x2c8FdCeD22B28e13f1a472cf7f19e2f56C204c83).
At the pin that contract had no collections, a zero Minter address and zero supply.
[Core 10.31](https://etherscan.io/tx/0xc031d4ca0b18ac6e85fe47bc9b0bdd7c4e99d6852d582ca9a4e0b593837ab53e)
was deployed at block 19,133,750. Two successful `updateCoreContract(address)`
calls redirected the [Minter at 19,133,790](https://etherscan.io/tx/0xef1110ba8492e3d3533abddaf47be811e239083affa4cfd4e230fc928b0a1548)
and [NXT at 19,133,793](https://etherscan.io/tx/0xc75fb0bfef99338627e4cf29d77acfe05f4d07a06ac892bafbb95c79a8c6a84b).
The verifier checks both calls and reads back the resulting links. Only Core
10.31 issued Pebbles.

## Source comparison

Each address links to its explorer entry. The first comparison covers creation
and runtime bytecode rebuilt from Sourcify's Solidity standard JSON input.
The second compares each current repository build's runtime to the chain.
Both local trees give the same classification for every row.

| Module | Rebuild vs chain | Checkout vs chain |
| --- | --- | --- |
| [Core 10.31](https://etherscan.io/address/0x45882f9bc325E14FBb298a1Df930C43a874B83ae#code) | Exact | Metadata only |
| [Minter 1.10](https://etherscan.io/address/0x6113Fd2c91514e84e6149C6edE47F2e09545253a#code) | Exact | Different |
| [Admins](https://etherscan.io/address/0x26AD9C64930bf5e057cB895a183436b30ad140f8#code) | Exact | Metadata only |
| [Dependency registry](https://etherscan.io/address/0x3344ab24Fb43d3F8330aDF66e0C43F5f9490a5C1#code) | Exact | Metadata only |
| [NXT randomizer](https://etherscan.io/address/0x32D975b247431e54D3837B90F1Df04DbdC99a303#code) | Exact | Metadata only |
| [Random pool](https://etherscan.io/address/0x57326a1A9608Ff5E739c10c5435a4B0924F010aC#code) | Metadata only | Metadata only |
| [Delegation registry](https://etherscan.io/address/0x2202CB9c00487e7e8EF21e6d8E914B32e709f43d#code) | Metadata only | Different |
| [Predecessor Core 10.29](https://etherscan.io/address/0x2c8FdCeD22B28e13f1a472cf7f19e2f56C204c83#code) | Exact | Different |

Exact means byte for byte, with constructor arguments decoded and re-encoded
separately. Metadata only means identical bytes after removing a recognized
Solidity IPFS metadata trailer. Different means the executable bytes differ.
The delegation registry uses Solidity 0.8.18 with 200 optimizer runs. All other
rebuilds use Solidity 0.8.19 with 100 runs. The [record](mainnet.json) preserves
compiler builds, constructor arguments, deployment transactions and code hashes.

The [historical Minter file](https://github.com/6529-Collections/6529-nextgen/blob/d3f894fb69ade3effc215db3fed901a5bf2c8a74/smart-contracts/MinterContract.sol)
matches the verified 1.10 source after normalizing line endings and outer whitespace.
It takes an **end time** at least 600 seconds ahead. It has separate Core and
admin setters and lacks `updateAuctionEndTime`. Neither checked-in auction
combination models that interface exactly. This record establishes no separate
auction deployment or auction use by Pebbles.

## Local historical tests

Run `npm run test:historical` from `hardhat/`. The [suite](../hardhat/historical/minter.test.js)
uses the [verified source](https://sourcify.dev/server/v2/contract/1/0x6113Fd2c91514e84e6149C6edE47F2e09545253a?fields=stdJsonInput)
of Minter 1.10. The [fixture](../hardhat/historical/minter-1.10.json) stores
its lines including trailing spaces. The suite restores CRLF line endings
for the Minter and six imports, then checks the compiled and locally
deployed runtime hashes against the record. The [nine historical cases](spec/rules.md#historical-minter-110)
cover access windows, delegation, prices, airdrops, gifts, refunds, supply,
exchanges, payouts, auction deadlines and registry changes.

The local test uses new accounts, a local Core, the checkout's delegation
registry and a fictional sale. It does not reproduce the original storage,
auction system or Pebbles mint transactions.

## Ownership at sellout

With an archive RPC, run `npm run verify:owners` in `hardhat/`. The
[replay](../hardhat/scripts/mainnet/owners.js) follows all 1,105 Core
Transfer events from creation through block 19,185,336 on February 8, 2024.
That block has hash
`0x9ec5a74c5da269c23002c30773e93a2393a566de59baf75c6b30a765f0e51415`.
The replay checks the mint digest, follows each change of owner and compares
all 1,000 results with `ownerOf` calls through Multicall3 at that block.
It also checks the digest of the ordered token and owner pairs. A wallet
can own several tokens. The replay ends at sellout and excludes later transfers.

## Reproduce the record

From `hardhat/` after [installation](../README.md#try-a-mint), run
`npm run build` and `npm run record`. These offline checks compare both local
builds with the saved runtime hashes and validate catalogue arithmetic. They
cannot independently establish the historical reads.

For the independent check, set `MAINNET_RPC_URL` in the process environment to
an Ethereum archive RPC and run `npm run verify:mainnet`. An optional
`MAINNET_LOG_RPC_URL` can serve historical logs in ranges of 100 blocks.
No account or signing key is used. The command needs internet access and
[Sourcify compiler inputs](https://sourcify.dev/server/v2/contract/1/0x45882f9bc325E14FBb298a1Df930C43a874B83ae?fields=stdJsonInput).

- [Contract checks](../hardhat/scripts/mainnet/contracts.js) compile each input,
  verify transaction targets and receipts, compare creation and runtime bytes,
  and check the two Core updates.
- [Catalogue checks](../hardhat/scripts/mainnet/catalogue.js) read the contract
  pointers, counters and collection settings. They use `eth_getStorageAt` to
  read the addresses of the admin registry and dependency registry. They scan
  Core logs from blocks 19,180,531 through 19,185,336, check issuance order,
  reconcile burns and verify the boundary block hashes and timestamps.
  A digest commits to the ordered mint logs. Later burns or another issuance
  outside the window would change the pinned counters and fail reconciliation.
- [The runner](../hardhat/scripts/mainnet/record.js) checks the block hash before
  and after the reads and compares the complete result with the saved JSON.

To refresh, review a finalized block number and hash, update the pin and extend
the event windows for any further mint or burn activity. Review any new contract
links or randomizers before changing the expected addresses. Run `npm run build`,
then `npm run record -- --write`. Inspect the JSON diff and update
`docs/mainnet.md` and the README. Repeat `npm run verify:mainnet` and
`npm run check`. This process is manual. A successful replay depends on
the RPC responses and is not an audit.

## Related reading

- [NextGen overview](../README.md)
- [Machine-readable record](mainnet.json)
- [Test map](testing.md#test-map)
