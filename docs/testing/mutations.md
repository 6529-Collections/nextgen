# Mutation testing

PRs run the fast checks below. The [systematic campaign](systematic-mutations.md)
covers a broader inventory on demand.

The December 27, 2026 campaign exercised the ten modules with
[coverage minimums](../../hardhat/scripts/coverage.js) in each checkout.
The tests detected 146 of 149 edits. Three survived the ordinary suite.
No trial failed to compile, deploy or run in the final campaign.

## Reproduce the campaign

Use the [standard setup](../testing.md) in `hardhat/`. Stop coverage runs in
the same checkout before building.

```sh
npm run build
npm run mutate:controls
npm run mutate -- hardhat
npm run mutate -- root
```

Each run starts with the unmodified suite. The default is two workers.
Set `MUTATION_WORKERS` to an integer from 1 through 8 to adjust concurrency.
[CI](../../.github/workflows/ci.yml) runs both trees on Linux and keeps
`mutation-hardhat.json` and `mutation-root.json` for 30 days. Each report
records the test, outcome, runtime size and executable fingerprint for
each edit. The [six payout mutations](../../hardhat/verification/mutations.js)
run separately and stay outside these totals.

## Results and minimums

Each cell gives detections over edits. The
[baseline](../../hardhat/verification/mutation/floors.json) requires the
same number of edits and at least the recorded detections in each file.

| Module | Hardhat | Root |
| --- | ---: | ---: |
| NextGenCore | 17/17 | 17/17 |
| MinterContract | 23/24 | 22/23 |
| NextGenAuctions | 10/11 | 11/11 |
| NextGenAdmins | 4/4 | 4/4 |
| NFTdelegation | 6/6 | 6/6 |
| DependencyRegistry | 3/3 | 3/3 |
| RandomizerNXT | 2/2 | 2/2 |
| RandomizerRNG | 3/3 | 3/3 |
| RandomizerVRF | 3/3 | 3/3 |
| XRandoms | 2/2 | 2/2 |
| Total | 73/75 (97.33%) | 73/74 (98.65%) |

The [case list](../../hardhat/verification/mutation/cases.json) targets
accounting, settings, metadata, provider requests and other observable
behavior. It supplies 57 edits for Hardhat and 56 for root. The
[clock generator](../../hardhat/verification/mutation/clock.js) adds 18
per tree. It changes each strict ordering comparison containing
`block.timestamp` to an inclusive comparison and vice versa. It uses
the compiler's byte offsets to change one operator at a time.

## Why three edits survived

- **Both variants, `clock-getPrice-0`.** Beginning the descending price
  calculation one second later changes which branch runs at the exact
  opening. The tested quotes start at the fixed fallback price. Zero
  elapsed time means zero discount. This observation assumes a positive
  period and valid price bounds.
- **Hardhat, `clock-participateToAuction-1`.** At exactly one extension
  interval before close, skipping the update leaves the same deadline.
  The original writes the bid time plus the interval, which equals the
  previous deadline. The test observes the deadline, not gas or the call
  itself. Root adds the interval to the old deadline, so its test detects
  the edit.

These observations apply to the tested scenarios. They do not establish
equivalence for arbitrary configurations or external calls.

## How a detection counts

The [runner](../../hardhat/verification/mutation/run.js) selects one passing
test per edit. A [child process](../../hardhat/verification/mutation/trial.js)
compiles the edit in memory and deploys it on a fresh Hardhat chain.
It checks that the executable changed after stripping compiler metadata.
Nine Core edits per tree exceed the 24,576-byte runtime limit. Only those
temporary chains relax the size check. The original uses the normal limit.

Only an assertion failure in the selected test counts. Missing or duplicate
cases, identical executables, setup errors, unexpected exceptions and
timeouts fail the campaign. Each surviving edit runs again against the
full ordinary suite. If another test detects it, select that test and rerun.
If it still survives, inspect the changed expression, add a regression
where behavior differs and record any remaining limitation here. Review
changes to survivor IDs and expressions alongside the per-file minimums.

The score measures this inventory. It excludes the historical Minter,
external providers and other possible source edits.
