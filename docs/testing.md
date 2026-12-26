# Testing NextGen

The test suite runs against both local source trees. Each build has its own
cache and artifacts. The [compiled reference](interfaces.md) records the
interfaces and storage layouts for comparison.

## Reproduce the checks

Start in the repository root with Node.js 22 and npm. The package requires Node
20 or newer. The lockfile pins Hardhat 2.18.0, which warns on Node 22. Local
validation used Node 22.12.0. Solidity 0.8.19 runs through the locked solc-js
package with 100 optimizer runs. After installation the suite needs no RPC,
external compiler download, wallet or provider subscription.

```sh
cd hardhat
npm ci --ignore-scripts --no-audit --no-fund
npm run check
npm run example
npm run coverage
```

| Command in `hardhat/` | What it checks |
| --- | --- |
| `npm run build` | Compiles both source trees into separate artifact and cache directories. |
| `npm test` | Runs the Hardhat tree followed by the root tree. Stops on failure. |
| `npm run test:root -- test/settlement.test.js` | Runs the auction and payout cases on the root tree. |
| `npm run test:hardhat -- --grep "seed 6529"` | Replays one model sequence. Set the same depth as the original run. |
| `npm run docs` | Tests the documentation checker, checks local Markdown links and referenced npm scripts, compares the test map to suite names and checks the set of differing source files. |
| `npm run check` | Checks docs, runs both suites, compares compiled ABIs and storage layouts and checks the [mainnet record](mainnet.md) offline. |
| `npm run coverage` | Instruments the Hardhat tree, writes `coverage/index.html` and `coverage.json` and enforces per-module minimums. |
| `npm run example` | Creates a new in-memory chain, issues a token and verifies the result. |

When switching from instrumentation back to ordinary tests, allow Hardhat to
recompile. Avoid `--no-compile` or concurrent coverage and test runs in one checkout.
Set `REPORT_GAS=true` for the optional gas report on ordinary test runs.

## Test map

The first column links each Mocha suite to its source. The [checker](../hardhat/scripts/docs.js)
compares the names and files in both directions.

| Suite | Observable rule |
| --- | --- |
| [Authority and collection state](../hardhat/test/core.test.js) | Setup order, selector and collection grants, signing, freeze and final supply boundaries |
| [Ownership and exchanges](../hardhat/test/core.test.js) | ERC interfaces, royalty quote, approval reset, non-reused IDs, internal burn and ERC-721 exchange |
| [Rendering and randomness](../hardhat/test/core.test.js) | Exact script assembly, decoded metadata, pending URI and reverse-order provider callbacks |
| [Configuration readback](../hardhat/test/configuration.test.js) | Script edits, sale terms, split approval, registry rotation and provider configuration |
| [Public sale](../hardhat/test/mint.test.js) | Phase endpoints, refunds, payer limits, sellout and atomic airdrops |
| [Allowlist and delegation](../hardhat/test/mint.test.js) | Two-leaf proofs, delegated allowance accounting and revocation |
| [Pricing](../hardhat/test/mint.test.js) | Floors, interpolation, integer rounding, period carry and exclusions |
| [Delegation registry](../hardhat/test/delegation.test.js) | Bidirectional reads, expiry, locks, replacement, subdelegation and consolidation |
| [Auction](../hardhat/test/settlement.test.js) | Variant-specific clock, minimum increment, refund, extension and one-time settlement |
| [Primary proceeds](../hardhat/test/settlement.test.js) | Approval order and exact balance changes for five payees |
| [Five collections on one Core](../hardhat/test/nextGen.test.js) | Cross-collection balances, prices, auction payout rollback and retry |
| [Generated price quotes](../hardhat/test/model.test.js) | Large integer wei quotes, partial periods and the linear floor |
| [Ledger invariants](../hardhat/test/model.test.js) | Ownership, supply, mint counters and net revenue after generated transactions |

## Model runs

Each seed runs on a restored deployment. The JavaScript model chooses paid orders,
gifts, airdrops, transfers and burns. It tracks the next index, live owners, paid
mint counts and expected ETH independently of on-chain reads. After each operation
the test compares the affected token, every participant's balance and paid count,
issued and live supply, collection proceeds and Minter balance. A failure reports
the seed and step. These sequences exercise valid fixed-price orders. Focused tests
cover rejected calls and the other pricing models.

Ordinary ledger runs use seeds 6529–6531 with 12 steps each. Deep runs use seeds
6529–6544 with 64 steps each. The independent price test uses seed 2917 for
24 ordinary or 256 deep quotes, subtracting the discount one period at a time.
To reproduce one deep failure in PowerShell, run

```powershell
$env:NEXTGEN_DEEP = "true"
npm run test:root -- --grep "seed 6544"
Remove-Item Env:NEXTGEN_DEEP
```

In a POSIX shell, run `NEXTGEN_DEEP=true npm run test:root -- --grep "seed 6544"`.
The [CI workflow](../.github/workflows/ci.yml) runs on pull requests and main
pushes, with deeper runs only on manual dispatch. Windows and Linux run
the checks and example. A separate Linux job runs coverage.

## Evidence and limits

The local baseline has 44 passing cases per tree, including three ledger seeds.
The deeper model run checked 1,024 transitions per tree. The following numbers
come from the ordinary Hardhat coverage report, rounded to two decimals.

| Source | Lines | Branches |
| --- | ---: | ---: |
| NextGenCore | 97.97% | 79.59% |
| MinterContract | 92.52% | 66.49% |
| NextGenAuctions | 90.38% | 71.43% |
| NextGenAdmins | 100% | 71.43% |
| NFTdelegation | 83.16% | 48.73% |
| All instrumented files including libraries and examples | 77.23% | 55.73% |

[Coverage minimums](../hardhat/scripts/coverage.js) apply to ten named modules.
The aggregate includes inherited libraries and demonstration code. Coverage
is measured on the Hardhat tree only. The root variant has behavioral tests.

The [provider double](../hardhat/test/fixtures/RandomnessProvider.sol) controls
request IDs and delivery order. These tests do not establish real fees, coordinator
availability, entropy quality, callback gas sufficiency or chain finality. The
external exchange test uses a second collection on the same ERC-721 Core.
The [mainnet verifier](mainnet.md#reproduce-the-record) checks deployed code and
historical reads separately. There is no fork, formal proof or independent audit here.

## Related reading

- [NextGen overview](../README.md)
- [Contributing to NextGen](maintenance.md)
