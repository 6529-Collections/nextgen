# Contributing to NextGen

Help developers follow the contract rules through small, repeatable examples. Start with
the [project overview](README.md) and one local test.

## Contributing inference

Start with [`hardhat/test/nextGen.test.js`](hardhat/test/nextGen.test.js).

### Check a collection limit in a local test

Take an existing mint example and use a small supply with fictional accounts. Predict
the count and owner changes for the last available token. Compare them with one more
attempt after the limit. Check that a failed attempt leaves the recorded supply
unchanged.

Write down the starting supply, the calls in order and the observed counts. Keep the
example inside a local test network. Do not connect a real wallet, use real funds or
broadcast a transaction.

You can give an AI agent this starting prompt.

> Check whether a collection handles its last available mint as documented. Identify the
> relevant source and one counterexample to try. Give me a plan, the expected result and
> what remains unverified. Use only public material. Do not post, push or take any live
> action.

## Share your work

Check existing work for overlap and use one focused pull request. Include the revision,
a small example, how you checked it and any limits. For a larger effort, share one
result before asking people or agents to divide the rest. Review every suggestion
yourself. Sign off your own commits under the [Developer Certificate of
Origin](https://developercertificate.org/). Keep private data and security concerns out
of public reports.
