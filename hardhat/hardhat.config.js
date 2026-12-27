require("@nomicfoundation/hardhat-toolbox")
const { subtask, task } = require("hardhat/config")
const {
  TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD,
  TASK_COMPILE_SOLIDITY_GET_SOURCE_PATHS,
} = require("hardhat/builtin-tasks/task-names")

task("rules", "Check the specification against passing Mocha cases")
  .addFlag("historical", "Run only the historical Minter cases")
  .setAction(require("./scripts/rules").runRules)

// Keep local test doubles outside both published source trees.
subtask(TASK_COMPILE_SOLIDITY_GET_SOURCE_PATHS, async (_, hre, runSuper) => [
  ...await runSuper(),
  require.resolve("./test/fixtures/RandomnessProvider.sol"),
  require.resolve("./test/fixtures/MintRecorder.sol"),
])

// Use the lockfile on every platform, including a cold CI runner.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async ({ solcVersion }) => {
  const longVersion = require("solc-0.8.19").version()
  if (!longVersion.startsWith(solcVersion + "+")) throw new Error("Check the pinned solc version")
  return {
    compilerPath: require.resolve("solc-0.8.19/soljson.js"),
    isSolcJs: true,
    version: solcVersion,
    longVersion,
  }
})

module.exports = {
  paths: {
    sources: "./smart-contracts",
  },
  solidity: {
    compilers: [
      {
        version: "0.8.19",
        settings: {
          outputSelection: { "*": { "*": ["storageLayout"] } },
          optimizer: {
            enabled: true,
            runs: 100,
          },
        },
      },
    ],
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === "true",
  },
  mocha: { forbidOnly: true, forbidPending: true },
}
