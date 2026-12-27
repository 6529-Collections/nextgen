# Systematic mutation testing

On December 27, 2026 the ordinary tests detected 1,803 of 1,855 distinct
mutants (97.2%). A mutant is a build with one deliberate change. The
[fast campaign](mutations.md) still runs on every PR. Some edits overlap,
so keep the two scores separate.

## Scope and results

The [generator](../../hardhat/verification/mutation/operators.js) reads the
Solidity 0.8.19 syntax tree for ten modules. It counts the eight shared
files once and includes both versions of the Minter and Auctions.
It changes comparisons, arithmetic, logic, numeric and Boolean literals,
branches, array indexes and single return values. It also removes selected
statements and events. It skips constructors, assembly, loop headers and
standalone counter steps. The fast campaign covers timestamp strictness.

Of 1,970 candidates, the compiler rejected seven fixed array indexes and
four edits left the executable unchanged. Another 104 repeated an earlier
executable in the same tree. The [Hardhat record](../../hardhat/verification/mutation/baseline-hardhat.json)
and [root record](../../hardhat/verification/mutation/baseline-root.json)
list these exclusions and every survivor. The records also pin digests of the
ordered source edits and distinct executable fingerprints.

| Tree | Module | Generated | Distinct | Assertion | Revert | Survived |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Hardhat | NextGenCore | 261 | 248 | 182 | 65 | 1 |
| Hardhat | MinterContract | 411 | 393 | 263 | 118 | 12 |
| Hardhat | NextGenAuctions | 50 | 48 | 33 | 15 | 0 |
| Hardhat | NextGenAdmins | 12 | 12 | 8 | 4 | 0 |
| Hardhat | DependencyRegistry | 9 | 9 | 6 | 2 | 1 |
| Hardhat | NFTdelegation | 719 | 656 | 381 | 249 | 26 |
| Hardhat | RandomizerNXT | 11 | 11 | 7 | 4 | 0 |
| Hardhat | RandomizerRNG | 14 | 14 | 9 | 5 | 0 |
| Hardhat | RandomizerVRF | 18 | 18 | 13 | 5 | 0 |
| Hardhat | XRandoms | 17 | 17 | 16 | 1 | 0 |
| Root | MinterContract | 396 | 379 | 250 | 117 | 12 |
| Root | NextGenAuctions | 52 | 50 | 42 | 8 | 0 |
| Both | Total | 1970 | 1855 | 1210 | 593 | 52 |

The [runner](../../hardhat/verification/mutation/wide.js) first checks the
unmodified suite against the [rule index](../spec/rules.md). It recompiles
each edit in memory, strips compiler metadata for comparison and checks
that the edited factory deployed on a fresh local network. Five Core
mutants exceed the 24,576 byte runtime limit. Only those trials relax the
local size check. Their results describe test behavior in simulation.

Each trial runs related suites first and stops at the first failure.
The table separates failed assertions from unexpected Hardhat transaction
reverts with an EVM trace. Test order can affect which one appears first.
Neither a timeout nor a failed hook counts as a detection. A survivor must
pass all 111 ordinary tests. The initial run used 91 cases per tree.
We kept earlier detections from unchanged tests, replayed survivors and
affected trials, and checked the expanded suite on each original build.

## What survived

These explanations describe the tested inputs. The score retains all 52
survivors because the tests alone cannot establish equivalence.

- **Core and dependency registry (2).** Initial issuance already reads zero.
  The registry uses the dependency name as a mapping key. The public script
  getters do not read the separate copy of the name in storage.
- **Minter (12 per version).** Four edits change the public phase value.
  Core distinguishes phase 1 from all other values. The three local
  randomizers ignore the airdrop salt, so changing its array index has
  no effect on the tested batches. Two edits change the initial clock
  calculation. The first mint still passes at the tested sale starts.
  Two split proposals write false when approval already reads false.
  Three pricing edits preserve the tested quotes through the final price
  floor, equality at the floor or a zero rate.
- **Delegation (26).** Seventeen edits allow an empty list into a block
  whose loop runs zero times. Three omit an initial zero or a false
  assignment in a search that stops at the first match. Six select the
  first address from a group keyed by the same principal and recipient.
  Expiry and token scope can differ across that group's entries.

The campaign covers the local sources. It excludes the historical Minter,
third-party libraries, gas differences and live provider behavior.
It measures how well this suite distinguishes these edits. Different
mutation tools and contract sets produce different denominators.

## Run and review

For a full CI run, select **Contract checks**, **Run workflow** and
**Run the full mutation inventory**. The manual jobs keep raw results
for 30 days. Ordinary PR and main jobs check the inventory and run the
fast cases. There is no schedule.

After the [standard setup](../testing.md) run these commands in `hardhat/`
with fresh output directories outside the checkout.

```sh
npm run build
npm run mutate:controls
npm run mutate:report -- hardhat inventory
npm run mutate:report -- root inventory
npm run mutate:wide -- hardhat ../../results-hardhat
npm run mutate:report -- hardhat check ../../results-hardhat
npm run mutate:wide -- root ../../results-root
npm run mutate:report -- root check ../../results-root
```

Allow time for a separate compiler and test process per edit. Set
`MUTATION_WORKERS` from 1 to 40 (default 2) to fit available resources.
For two shards, append `0 2` and `1 2` to separate runs of `mutate:wide`
for the same tree. Give each a different directory and pass both directories
to `check` in one command. Use the same revision and line endings throughout.

The [reporter](../../hardhat/verification/mutation/report.js) rejects missing,
duplicate or invalid trials, changes to the inventory, exclusions, executable
digest or survivor list, and any drop in per-file detections. Inspect the
individual JSON files and rerun affected cases before accepting a change.
To propose a new baseline, replace `check` with `record` and review the
resulting JSON diff alongside the tests and this table.

The inventory pins each source line so reviewers can trace edits to their
original sites. Even a comment that moves a site changes that digest.
For a source change, rebuild and rerun the full campaign for each affected
tree before recording new results. Keep the old record for comparison in
the PR diff.
