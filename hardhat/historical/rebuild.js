const fs = require("node:fs")
const path = require("node:path")
const { expect } = require("chai")
const { ethers } = require("ethers")
const record = require("../../docs/mainnet.json").contracts.minter
const solc = require("solc-0.8.19")

// Sourcify standard input, flat source names and original CRLF bytes. The six
// imported interfaces/libraries already exist in this checkout. Fail on drift.
function rebuild() {
  expect(solc.version()).to.equal(record.compiler + ".Emscripten.clang")
  const sources = { "MinterContract.sol": { content: require("./minter-1.10.json").join("\r\n") } }
  for (const name of ["IERC165", "IERC721", "MerkleProof", "INextGenCore", "INextGenAdmins", "IDelegationManagementContract"]) {
    const file = name + ".sol"
    const raw = fs.readFileSync(path.join(__dirname, "../smart-contracts", file), "utf8")
    sources[file] = { content: raw.replace(/\r?\n/g, "\r\n") }
  }
  const settings = {
    optimizer: { enabled: true, runs: record.runs }, evmVersion: "paris", metadata: { bytecodeHash: "ipfs" },
    outputSelection: { "MinterContract.sol": { [record.name]: ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } },
  }
  const result = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources, settings })))
  expect((result.errors || []).filter(e => e.severity === "error")).to.deep.equal([])
  const build = result.contracts["MinterContract.sol"][record.name]
  expect(ethers.keccak256("0x" + build.evm.deployedBytecode.object)).to.equal(record.runtimeKeccak256)
  return build
}

module.exports = rebuild
