# Systematic mutation testing

On December 31, 2026 the ordinary tests detected 1,824 of 1,859 distinct
mutants (98.1%). A mutant is a build with one deliberate change. The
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

Of 1,974 candidates, the compiler rejected seven fixed array indexes and
four edits left the executable unchanged. Another 104 repeated an earlier
executable in the same tree. The [Hardhat record](../../hardhat/verification/mutation/baseline-hardhat.json)
and [root record](../../hardhat/verification/mutation/baseline-root.json)
list these exclusions and every survivor. The records also pin digests of the
ordered source edits and distinct executable fingerprints.

| Tree | Module | Generated | Distinct | Assertion | Revert | Survived |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Hardhat | NextGenCore | 261 | 248 | 182 | 65 | 1 |
| Hardhat | MinterContract | 413 | 395 | 266 | 125 | 4 |
| Hardhat | NextGenAuctions | 50 | 48 | 33 | 15 | 0 |
| Hardhat | NextGenAdmins | 12 | 12 | 8 | 4 | 0 |
| Hardhat | DependencyRegistry | 9 | 9 | 7 | 2 | 0 |
| Hardhat | NFTdelegation | 719 | 656 | 381 | 249 | 26 |
| Hardhat | RandomizerNXT | 11 | 11 | 7 | 4 | 0 |
| Hardhat | RandomizerRNG | 14 | 14 | 9 | 5 | 0 |
| Hardhat | RandomizerVRF | 18 | 18 | 13 | 5 | 0 |
| Hardhat | XRandoms | 17 | 17 | 16 | 1 | 0 |
| Root | MinterContract | 398 | 381 | 253 | 124 | 4 |
| Root | NextGenAuctions | 52 | 50 | 42 | 8 | 0 |
| Both | Total | 1974 | 1859 | 1217 | 607 | 35 |

The [runner](../../hardhat/verification/mutation/wide.js) first checks the
unmodified suite against the [rule index](../spec/rules.md). It recompiles
each edit in memory, strips compiler metadata for comparison and checks
that the edited factory deployed on a fresh local network. Five Core and
two Hardhat Minter mutants exceed the 24,576 byte runtime limit. Only those
trials relax the local size check. Their results describe test behavior in
simulation.

Each trial runs related suites first and stops at the first failure.
The table separates failed assertions from unexpected Hardhat transaction
reverts with an EVM trace. Test order can affect which one appears first.
Neither a timeout nor a failed hook counts as a detection. A survivor must
pass all 122 ordinary tests. The December 31 run repeated every trial after
`payArtist` began checking the approved shares. The survivors stayed the same.

The December 27 record used 118 cases. The initial run used 91 cases per tree.
The [previous campaign](https://github.com/6529-Collections/6529-nextgen/commit/61992a0d4ba122a4b2dc3c6f9fcc3b445175f90b)
reached 111 cases. We kept its detections from unchanged tests and replayed
all 52 survivors after adding seven cases at the end of the run.

## Review of the 52 survivors

The [review inventory](../../hardhat/verification/mutation/review.js) groups
each original ID by reason. The [new assertions](../../hardhat/test/survivors.test.js)
detect 17 changes. Each Minter edit counts once per version. The remaining
35 are equivalent under the functional assumptions below and stay in the
denominator. Passing tests alone cannot prove equivalence.

### Differences the original tests missed

| Group | Edits | Distinguishing observation |
| --- | ---: | --- |
| First periodic slot | 4 | Open public access before an empty allowlist window. One second before the clock origin, 59 of 60 seconds have elapsed. Both changes let the first mint through early. |
| Zero rate | 2 | Set one exclusion before issuance. The original quote returns the base price. The changed guard evaluates zero minus one and reverts. This test covers the quote only. |
| Airdrop salt | 2 | With two rows the second call must carry 19 instead of 7. With only one salt the original reverts and rolls back the first row. |
| Public purchases and exchanges | 8 | Core treats every phase other than 1 as public. The [local recorder](../../hardhat/test/fixtures/MintRecorder.sol) checks the actual call argument of 2. The edits send 0 or 3. |
| Dependency name | 1 | The script getters agree. The [storage layout](../interfaces.md) places the key in the first word of the mapping entry. Reading that word on a local chain distinguishes the key from zero. |

The phase and name checks protect integration and storage behavior. Neither
implies a different owner or rendered script with the bundled contracts.

### Why 35 changes are equivalent

We compare reachable states of the checked sources, including return values,
reverts, events, calls and persistent data. We assume sufficient gas, distinct
mapping keys for distinct records and the documented contract interfaces.
This analysis excludes gas costs, instruction traces and code identity.

- **Initial supply (1).** Core writes zero only when total supply is zero.
  Successful issuance requires circulation at most total supply. Burns use a
  separate counter and finalization copies circulation into total supply.
  Thus circulation already equals zero when the assignment runs.
- **Approval (4).** Each proposal requires a false approval flag. Between
  the guard and the final write, no call or assignment changes that flag.
  A proposal after approval fails at the same guard in either build.
- **Price floor (4).** In the exhausted linear branch the decrement is zero.
  Omitting the floor assignment leaves the unsigned price at zero and the
  final clamp returns the floor. Changing the strict comparison affects only
  equality, where both return values equal the floor.
- **Empty loops (17).** Changing a positive check to a nonnegative check
  adds only the zero case. The inner loops visit no entries. For revocation
  the two passes count and copy the same matches before any removal, so a
  zero copy count also means a zero-length removal list.
- **Initial values (3).** The count starts at zero. Both searches start
  false and exit on the first match, so no later miss can reset a true flag.
- **Paired addresses (6).** Direct and managed registrations use the same
  principal and recipient in the key and the stored record. Removing entries
  preserves that pairing. Reading the first address in a nonempty group
  therefore returns the same address. The edits leave row-specific expiry,
  token scope and timestamps alone.

To repeat this review alone, run the commands below after `npm run build`
in `hardhat/`. Use fresh directories. Each run checks the unmodified suite
first. Each detection must fail the named assertion. Each equivalent edit
must still pass the whole suite.

```sh
npm run mutate:wide -- hardhat ../../review-hardhat review
npm run mutate:wide -- root ../../review-root review
```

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
