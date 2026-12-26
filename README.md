# NextGen

NextGen puts many collections of generative art in one ERC-721 contract. Each token has
its own owner, input data and hash. Tokens in a collection share the artist, script,
library, supply limit and sale settings. A collection can also use those inputs for a
non-art project.

A collector can mint during an allowlist or public phase, receive an airdrop, exchange
another token or win an auction. An artist can sign the collection on-chain and propose
who receives the proceeds. The contract that records ownership is separate from the
ones that set prices and settle bids.

## Try a mint

Use Node.js 22 and npm. From the repository root, run

```sh
cd hardhat
npm ci --ignore-scripts --no-audit --no-fund
npm run example
```

The [example](hardhat/scripts/example.js) creates a ten-token collection, mints one
token and verifies the owner, hash and proceeds. It uses a temporary Hardhat chain.
No wallet, RPC endpoint, API key or real ETH is needed. The final lines are

```text
Token 10000000000 cost 1000 wei
ipfs://example/10000000000
```

The URI illustrates the contract output. It does not point to a published work.

## Choose a source tree

This repository contains **two auction variants**. The last argument to
`mintAndAuction` has the same Solidity type in both. Check the source of your target
before constructing a call.

| Source | Last argument | Test command from `hardhat/` |
| --- | --- | --- |
| [Hardhat contracts](hardhat/smart-contracts) | Auction end time | `npm run test:hardhat` |
| [Root contracts](smart-contracts) | Auction start time | `npm run test:root` |

Run `npm test` for both or `npm run check` to also validate documentation and
compiled interfaces and storage. The lockfile installs Solidity 0.8.19 locally.
The pinned Hardhat 2.18.0 prints a Node 22 support warning. See
[testing](docs/testing.md) for the tested environment and limits.

## Find your way

| If you want to… | Start here |
| --- | --- |
| Understand who can change a collection or move funds | [Architecture and roles](docs/architecture.md) |
| Build a mint, read token data or follow an auction | [Integration guide](docs/integration.md) |
| Look up a selector, event topic or storage slot | [Compiled reference](docs/interfaces.md) |
| Reproduce a result or find a rule in the suite | [Test map and evidence](docs/testing.md) |
| Change code, tests or documentation | [Contributing](CONTRIBUTING.md) |

These guides describe the checked-in sources. They do not certify an address, deployment
or audit status. The [original NextGen documentation](https://seize-io.gitbook.io/nextgen/)
provides additional background.
