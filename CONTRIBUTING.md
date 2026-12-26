# Contributing to NextGen

Start with the [local mint](README.md#try-a-mint) to install dependencies
and run the tests. See the [test map](docs/testing.md#test-map) for other
examples and the [maintenance guide](docs/maintenance.md) for reporting,
source changes and documentation checks.

## Check supply after a collection sells out

Open the **Public sale** suite in [mint.test.js](hardhat/test/mint.test.js).
The [sale fixture](hardhat/test/fixtures/collection.js) sets a cap of eight
tokens for collection 1 and a limit of four per sender. Run the same case
against both source trees from `hardhat/`.

```sh
npm run test:hardhat -- test/mint.test.js --grep "last available token"
npm run test:root -- test/mint.test.js --grep "last available token"
```

The buyer and artist each mint four tokens. The test checks that the artist
owns the last token and that the recipient's next attempt fails with
`No supply`. The earlier `Max` error checks the buyer's limit.

Add a check for the recorded supply. Read `await s.core.viewCirSupply(1)`
immediately before and after the attempt that fails with `No supply`.
Expect `8n` both times. Rerun both commands and record the counts for each
source tree. Use only disposable accounts on the local test network.
Do not connect a real wallet, spend real funds or broadcast a transaction.

## Contribute with an AI agent

You can give an agent this prompt.

> Read the public sale test in `hardhat/test/mint.test.js` and its fixture.
> Which assertions cover the last mint? Show where to check the supply
> before and after the rejected mint. Explain the expected counts and what
> remains unverified. Use only public material. Do not post, push or take
> any live action.

## Share your work

Check existing work for overlap and use one focused pull request. Include the revision,
a small example, how you checked it and any limits. For a larger effort, share one
result before asking people or agents to divide the rest. Review every suggestion
yourself. Sign off your own commits with `git commit -s` under the
[Developer Certificate of Origin](https://developercertificate.org/).
Keep credentials, wallet data and suspected security issues out of public reports.
