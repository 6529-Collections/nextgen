# Minter 1.10 validation

On December 27, 2026 Hardhat passed all nine historical scenarios.
Foundry checked 2,432 orders per seed on the same Minter runtime using
`0x6529` and `0xc0ffee`. Both tools checked the deployed code against the
[mainnet record](../mainnet.json) for
[0x6113Fd2c91514e84e6149C6edE47F2e09545253a](https://etherscan.io/address/0x6113Fd2c91514e84e6149C6edE47F2e09545253a).

The [build helper](../../hardhat/historical/rebuild.js) restores the verified
inputs to solc 0.8.19. The expected runtime hash is
`0x939b5788cc197a0bc66db70582c2e17fd7024533652571673cc9e9bd0778dffb`.
The [two checkout variants](../../README.md#choose-a-source-tree) have
different code. Their [coverage and mutation scores](../testing.md)
apply only to those builds.

## Ordinary checks

Follow the [installation steps](../testing.md#reproduce-the-checks).
Run `npm run check` in `hardhat/` for the same historical Minter checks as PR and main CI.
Run `npm run test:historical` to isolate the
[historical cases](../../hardhat/historical/minter.test.js).

The [rule checker](../../hardhat/scripts/rules.js) requires HIS-01 through
HIS-09 and compares all historical test names with the
[scenario list](../spec/rules.md#historical-minter-110). A missing case,
failure or changed runtime fails the check. The denominator is nine
required scenarios. Line instrumentation would change the runtime hash.

## Independent ledger

Run the model in `hardhat/` with Forge 1.7.1.
Forge needs solc 0.8.19 for the harness. Set `NEXTGEN_SOLC` to a local
compiler path for an offline run. The manual runner accepts a hexadecimal
seed. Repeat the failing seed with the same tools and inputs.

```sh
npm run test:ledger
npm run test:ledger -- 0xc0ffee
```

The [runner](../../hardhat/historical/ledger.js) builds a temporary Forge
project. It supplies the unmodified Minter creation bytes and checks the
runtime again after deployment. The [Solidity model](../../hardhat/historical/Ledger.t.sol)
uses three funded buyers, a three-token allowance and seven available
tokens. Each of 128 sequences starts with an underpayment, an overpaid
gift and an order beyond the buyer's allowance. Sixteen generated orders
follow with varied payers, recipients, quantities and payments.

After every order the model checks success or the exact rejection,
buyer balances, paid counts, token ownership, issuance, collection
proceeds and the contract balance. The runner requires the expected
test name, a passing result and all 128 runs.

This experiment covers fixed public prices and refunds on a new local
Core. It uses a stub for the randomness callback. It does not reconstruct
the original sale state, verify provider output or establish the results
of historical transactions. See the [deployment and issuance evidence](../mainnet.md)
and the [earlier validation record](2026-12-27.md).
