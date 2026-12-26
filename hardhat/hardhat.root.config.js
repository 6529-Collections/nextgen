const base = require("./hardhat.config")

module.exports = {
  ...base,
  paths: {
    root: "..",
    sources: "./smart-contracts",
    tests: "./hardhat/test",
    artifacts: "./hardhat/artifacts-root",
    cache: "./hardhat/cache-root",
  },
}
