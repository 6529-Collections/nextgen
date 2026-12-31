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
npm run coverage:root
npm run test:mutations
```

| Command in `hardhat/` | What it checks |
| --- | --- |
| `npm run build` | Compiles both source trees into separate artifact and cache directories. |
| `npm test` | Runs the Hardhat tree followed by the root tree. Stops on failure. |
| `npm run test:root -- test/settlement.test.js` | Runs the auction and payout cases on the root tree. |
| `npm run test:hardhat -- --grep "seed 6529"` | Replays one model sequence. Set the same depth as the original run. |
| `npm run docs` | Checks links, scripts, published catalogue facts, rule format, suite names and the set of differing source files. |
| `npm run rules` | Runs both local suites and the historical Minter. Checks passing case names against the [rule index](spec/rules.md). |
| `npm run permissions` | Checks [administrative methods](permissions.md) against both builds. Run after `npm run build`. |
| `npm run check` | Checks docs, runs both suites and the historical Minter, compares compiled ABIs and storage layouts and checks the [mainnet record](mainnet.md) offline. |
| `npm run test:historical` | Rebuilds and tests [Minter 1.10](../hardhat/historical/minter.test.js) on a local chain. |
| `npm run test:ledger` | Runs the [independent Foundry ledger](testing/historical.md) manually against Minter 1.10. |
| `npm run test:mutations` | Checks payout examples against the original and six temporary builds. |
| `npm run mutate -- hardhat` and `npm run mutate -- root` | Run the [mutation campaigns](testing/mutations.md) after `npm run build`. |
| `npm run coverage:root` | Instruments the root tree and checks its own report in the repository root. |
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
| [Payout rounding](../hardhat/test/payout.test.js) | Five payee balances, retained wei and cleared collection proceeds |
| [Payout shares](../hardhat/test/payout-shares.test.js) | Approved shares, later split changes and proceeds of a second collection |
| [Collection boundaries](../hardhat/test/collection-boundaries.test.js) | Ownership changes, empty ranges, final caps and burn limits |
| [Exchange boundaries](../hardhat/test/exchange-boundaries.test.js) | Airdrop counts, custody, refunds and the last available token |
| [Price boundaries](../hardhat/test/price-boundaries.test.js) | Partial discounts, exclusions and overlapping phases |
| [Registry boundaries](../hardhat/test/registry-boundaries.test.js) | Tied timestamps, active entries, repeated grants and replacement events |
| [Rendering boundaries](../hardhat/test/render-boundaries.test.js) | Script edits, dependency changes and provider requests across collections |
| [Settlement boundaries](../hardhat/test/settlement-boundaries.test.js) | Refunds, split approvals, retries and withdrawals |
| [Metadata lifecycle](../hardhat/test/metadata.test.js) | Editing and freezing collections, unminted tokens and pending images |
| [Delegated exchanges](../hardhat/test/delegated-exchanges.test.js) | Owner approval, mint credits and grant scopes |
| [Managed grants](../hardhat/test/grants.test.js) | Manager selection, locks, list updates and revocation events |
| [Mint integration](../hardhat/test/survivors.test.js) | Core arguments, airdrop rollback, periodic quotes, timing and registry storage |
| [Mint timing](../hardhat/test/mint-timing.test.js) | Percentage rounding and auction slots after airdrops |
| [One wei settlement](../hardhat/test/one-wei.test.js) | Single artist payouts, tied bids and refunds |
| [Provider configuration](../hardhat/test/providers.test.js) | Subscription changes, registry replacement and NXT results |
| [Delegation readbacks](../hardhat/test/readbacks.test.js) | Lookup keys, active grants and registration order |

## Model runs

Each seed runs on a restored deployment. The JavaScript model chooses paid orders,
gifts, airdrops, transfers and burns. It tracks the next index, live owners, paid
mint counts and expected ETH independently of on-chain reads. After each operation
the test compares the affected token, every participant's balance and paid count,
issued and live supply, collection proceeds and Minter balance. A failure reports
the seed and step. Every fifth step starts with an underpayment and checks
that the ledger stays unchanged. Focused tests cover other pricing models.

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

## Arithmetic and mutation checks

From `hardhat/`, use Python 3.12 in a virtual environment on Linux or Windows
x86-64. Install both pinned solvers once. The proofs run offline.

```sh
python -m pip install --only-binary=:all: --require-hashes -r verification/requirements.txt
python verification/prove.py
```

The [formal verification guide](testing/formal.md) covers 72 claims in Z3 and
cvc5 and nine symbolic EVM checks per tree. CI runs these on Linux.

The [focused checks](../hardhat/verification/prove.py) cover two integer models.
For five nonnegative percentages totaling 100, independent division by 100
leaves zero to four wei. The [proof](../hardhat/verification/payout.smt2)
allows any five nonnegative products totaling 100 times the amount. This
includes every valid split. Separate checks compare the premises and goal
and confirm that both endpoints occur. The rebid model bounds the rounded
increment between two consecutive integers. Both assume products and sums
fit in Solidity. Neither proves the implementation or successful ETH delivery.

The [systematic campaign](testing/systematic-mutations.md) checks 1,974
generated edits on demand. CI verifies the inventory on every PR.
The [fast mutation guide](testing/mutations.md) gives per-file scores, survivor
analysis and commands for both trees. A separate [payout test](../hardhat/verification/mutations.js) recompiles the
Hardhat Minter in memory. The original must match the build artifact and pass
all four [examples](../hardhat/verification/payout.json). Each of six distinct
edits to division or share selection must change an observed balance, the
collection ledger or the success of a payout. Compile and setup errors fail
the check. The result covers these six edits only. CI runs both checks on
Linux. No model service runs in CI.

## Evidence and limits

See the [December 27 validation record](testing/2026-12-27.md) for the tested
revision and [open questions](spec/rules.md#open-questions) for remaining gaps.

The ordinary run has 122 passing cases per tree and nine separate historical
cases. The coverage reports below include the ordinary cases only. Each
entry gives line coverage followed by branch coverage.

| Source | Hardhat | Root |
| --- | ---: | ---: |
| NextGenCore | 97.97% / 84.69% | 97.97% / 84.69% |
| MinterContract | 100% / 85.64% | 100% / 85.16% |
| NextGenAuctions | 100% / 80.95% | 100% / 80.95% |
| NextGenAdmins | 100% / 85.71% | 100% / 85.71% |
| NFTdelegation | 100% / 96.20% | 100% / 96.20% |
| All instrumented files including libraries and examples | 85.40% / 72.40% | 85.35% / 72.18% |

[Coverage minimums](../hardhat/scripts/coverage.js) apply to ten named modules
in each tree. The [historical check](testing/historical.md) measures successful
scenarios without instrumenting the archived runtime.

The [provider double](../hardhat/test/fixtures/RandomnessProvider.sol) controls
request IDs and delivery order. These tests do not establish real fees, coordinator
availability, entropy quality, callback gas sufficiency or chain finality. The
external exchange test uses a second collection on the same ERC-721 Core.
The [mainnet verifier](mainnet.md#reproduce-the-record) checks deployed code and
historical reads separately. These checks do not include a fork, a proof of
the whole contract or an independent audit.

## Related reading

- [NextGen overview](../README.md)
- [Contributing to NextGen](../CONTRIBUTING.md)
- [Maintenance](maintenance.md)
