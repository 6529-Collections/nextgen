# Formal verification

[Contract checks](../../.github/workflows/ci.yml) runs two independent solvers on
72 claims and executes nine symbolic tests on each local variant. The
[rule index](../spec/rules.md) lists concrete examples and open questions.
These results cover selected behavior of the checkout. The
[mainnet record](../mainnet.md) treats deployed code separately.

## Reproduce the proofs

Start in `hardhat/` with [dependencies installed](../testing.md). Compile
both variants without coverage instrumentation. Use a fresh Python 3.12
environment on x86-64 Linux or Windows.

```sh
npm run build
python -m pip install --only-binary=:all: --require-hashes -r verification/requirements.txt
python verification/prove.py
python verification/test_engine.py
python verification/campaign.py --output ../formal-results
```

Choose a new output directory each time. CI keeps the `formal` artifact
for 30 days. Its `report.json` lists source and model hashes, solver versions
and results. Each claim produces two SMT-LIB files. Replay either file with
`z3 FILE.smt2` or `cvc5 FILE.smt2` if you have the command-line tools.

The [engine](../../hardhat/verification/engine.py) requires both solvers to
find a satisfying input for the premises. Both must then find the premises
and negated claim unsatisfiable. An unknown result, timeout or disagreement
fails the run. [Negative controls](../../hardhat/verification/test_engine.py)
include contradictory premises and a strict inequality that fails at zero.
The separate payout and rebid controls in `prove.py` include examples where
a stronger bound would fail.

## Scope of the 72 claims

| Group | Claims | What the checks cover |
| --- | ---: | --- |
| [Solidity expressions](../../hardhat/verification/source.py) | 16 | Eight per tree. Reserved range, live supply, batch limit, refund, two phase conditions, late bid and new deadline. |
| [Ledger](../../hardhat/verification/models/ledger.py) | 14 | Collection edits, issuance, burns, exchange, final supply and a watched wallet's balance. Artist retention assumes an existing nonzero cap. |
| [Pricing](../../hardhat/verification/models/pricing.py) | 14 | Phase selection, allowance counters, credits and refunds, linear and periodic steps. Selected cases use a 60-second period, a 300 wei step or a 10% rate. |
| [Registry](../../hardhat/verification/models/registry.py) | 13 | Delegation indexes, expiry, consolidation, grant changes and callback routing for distinct requests. |
| [Settlement](../../hardhat/verification/models/settlement.py) | 15 | Auction clocks, rounded bids, escrow and five payments. Transfers succeed and settings stay fixed. |

The translator reads the solc 0.8.19 syntax tree from Hardhat build info.
It checks source bytes, selects one expression at each site and treats named
reads as inputs. Each claim also checks that intermediate arithmetic fits
in a uint256. The translator rejects unsupported syntax. The other 56 claims use
handwritten equations. They model successful steps under the bounds in each
file. Products and ordered quotients can stand for intermediate results.
The solvers share a specification, so agreement cannot catch an incorrect
translation or missing premise.

The [inventory](../../hardhat/verification/proofs.json) records claim names
and SHA-256 hashes of 11 files per tree, the models, translator and engine
after normalizing line endings.
When a source or rule changes, review the expressions, assumptions and tests
first. Rebuild and run `python verification/campaign.py --record`, inspect the
inventory diff, then repeat the ordinary run. A source hash detects drift.
It cannot establish that a model describes the code.

## Symbolic EVM tests

Use a separate Python 3.12 environment on x86-64 Linux with Foundry 1.7.1.
Activate it so Halmos can find Z3. Forge downloads solc 0.8.19 if needed.

```sh
python -m pip install --only-binary=:all: --require-hashes --no-deps -r verification/symbolic/requirements.lock
python verification/symbolic/run.py
```

The [runner](../../hardhat/verification/symbolic/run.py) copies each tree into
a temporary Forge project. Halmos executes the [harness](../../hardhat/verification/symbolic/Behavior.t.sol)
against compiled contracts. Unexpected reverts fail assertions. The runner
rejects missing cases, blocked paths, loop cutoffs and checks without a
successful path.

The harness checks initial ranges, signed edits, phase readback, fixed,
linear and periodic quotes, auction configuration, first bids and late bids.
The linear quote uses ten elapsed periods. The periodic quote uses 119 wei,
a 0% or 1% rate and a 32-bit issuance count. Auction calls use test doubles
for external reads and the deadline write. With 40 seconds left and a
60-second extension, Hardhat adds 60 seconds to the bid time. Root adds
60 seconds to the old deadline.

These scenarios leave other call sequences, external service behavior,
gas costs and the historical Minter outside the proof.
