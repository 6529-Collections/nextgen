# NextGen

[NextGen 6529 (NEXTG)](https://etherscan.io/address/0x45882f9bc325E14FBb298a1Df930C43a874B83ae)
is an ERC-721 contract for generative art on Ethereum mainnet, chain ID 1.
Its Core address is `0x45882f9bc325E14FBb298a1Df930C43a874B83ae`.

At [block 26,710,761](https://etherscan.io/block/26710761) on December 25, 2026 UTC,
Core held one collection, **Pebbles by Zeblocks**. It reached its cap of 1,000
tokens on February 8, 2024. All 1,000 remained outstanding. The artist had signed
the collection and the collection freeze flag was false.

The [mainnet record](docs/mainnet.md) traces issuance, the original Core and the
change to the current Core. The [machine-readable catalogue](docs/mainnet.json)
includes block and transaction hashes, contract addresses and compiler results.

## Choose a source tree

**Neither local Minter is the deployed Minter.** The deployed version, 1.10,
takes an auction end time. Both local variants add an extension function absent
from 1.10. The Core in both trees matches the deployed executable code with a
different compiler metadata trailer.

| Source | Last argument of `mintAndAuction` | Local test |
| --- | --- | --- |
| [Deployed Minter source](https://sourcify.dev/server/v2/contract/1/0x6113Fd2c91514e84e6149C6edE47F2e09545253a?fields=sources) | End | [`npm run test:historical`](docs/mainnet.md#local-historical-tests) |
| [Hardhat contracts](hardhat/smart-contracts) | End | `npm run test:hardhat` |
| [Root contracts](smart-contracts) | Start | `npm run test:root` |

## Try a mint

Run the example from the repository root with Node.js 22 and npm.

```sh
cd hardhat
npm ci --ignore-scripts --no-audit --no-fund
npm run example
npm run check
```

The [example](hardhat/scripts/example.js) mints token 10000000000 for 1,000 wei
on a disposable local chain. The example URI and price are fictional. The checks
run offline after installation. Hardhat 2.18.0 warns about Node 22.

## Reader guide

| Question | Guide |
| --- | --- |
| What was deployed and issued? | [Deployment evidence and catalogue](docs/mainnet.md) |
| Who can change a collection or move funds? | [Architecture](docs/architecture.md) and [administrative permissions](docs/permissions.md) |
| How do I read a token or follow a sale? | [Integration guide](docs/integration.md) |
| What does each checkout build expose? | [Interfaces and storage](docs/interfaces.md) |
| Which rules have tests? | [Behavior and test index](docs/spec/rules.md) and [open questions](docs/spec/rules.md#open-questions) |
| How can I repeat the checks? | [Testing guide](docs/testing.md) and [Minter validation record](docs/testing/historical.md) |
| How can I contribute a test? | [Contributor guide](CONTRIBUTING.md) |
| How do I report a problem or check a change? | [Maintenance](docs/maintenance.md) |

The [original NextGen documentation](https://seize-io.gitbook.io/nextgen/) provides background.
