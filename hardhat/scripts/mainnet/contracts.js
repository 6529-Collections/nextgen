const assert = require("node:assert/strict")
const { AbiCoder, getAddress, id, keccak256, toQuantity } = require("ethers")
const { rpc, remote, transaction } = require("./chain")

// The original Core is identified by the Minter and NXT constructor arguments.
const modules = {
  core: ["NextGenCore", "0x45882f9bc325e14fbb298a1df930c43a874b83ae", "NextGenCore"],
  minter: ["NextGenMinterContract", "0x6113fd2c91514e84e6149c6ede47f2e09545253a", "MinterContract"],
  admins: ["NextGenAdmins", "0x26ad9c64930bf5e057cb895a183436b30ad140f8", "NextGenAdmins"],
  registry: ["DependencyRegistry", "0x3344ab24fb43d3f8330adf66e0c43f5f9490a5c1", "DependencyRegistry"],
  nxt: ["NextGenRandomizerNXT", "0x32d975b247431e54d3837b90f1df04dbdc99a303", "RandomizerNXT"],
  pool: ["randomPool", "0x57326a1a9608ff5e739c10c5435a4b0924f010ac", "XRandoms"],
  delegation: ["DelegationManagementContract", "0x2202cb9c00487e7e8ef21e6d8e914b32e709f43d", "NFTdelegation"],
  predecessor: ["NextGenCore", "0x2c8fdced22b28e13f1a472cf7f19e2f56c204c83", "NextGenCore"],
}
const addresses = Object.fromEntries(Object.entries(modules).map(([key, [, addr]]) => [key, getAddress(addr)]))

// Only permit the known Solidity IPFS trailer. No arbitrary suffix trimming.
function executable(code) {
  const trailer = /a2646970667358221220[0-9a-f]{64}64736f6c6343[0-9a-f]{6}0033$/
  assert(trailer.test(code), "Unexpected Solidity metadata")
  return code.replace(trailer, "")
}

function match(compiled, deployed) {
  if (compiled === deployed) return "exact"
  return executable(compiled) === executable(deployed) ? "metadata-only difference" : "different"
}

function localMatches(key, { runtimeKeccak256, executableKeccak256 }) {
  const [name, , file] = modules[key]
  const result = {}
  for (const folder of ["artifacts", "artifacts-root"]) {
    const artifact = require("../../" + folder + "/smart-contracts/" + file + ".sol/" + name + ".json")
    const code = artifact.deployedBytecode
    const sameBody = keccak256(executable(code)) === executableKeccak256
    result[folder === "artifacts" ? "hardhat" : "root"] =
      keccak256(code) === runtimeKeccak256 ? "exact" : sameBody ? "metadata-only difference" : "different"
  }
  return result
}

function compile(key, input, compilation) {
  const solc = key === "delegation" ? require("solc-0.8.18") : require("solc-0.8.19")
  assert(solc.version().startsWith(compilation.compilerVersion + "."))
  const [file, name] = compilation.fullyQualifiedName.split(":")
  assert.equal(name, modules[key][0])
  input.settings.outputSelection = { [file]: { [name]: ["abi", "evm.bytecode.object", "evm.deployedBytecode.object"] } }
  const output = JSON.parse(solc.compile(JSON.stringify(input)))
  assert(output.contracts, "Compilation failed for " + key)
  return output.contracts[file][name]
}

async function verifyContracts(number) {
  const contracts = {}
  for (const [key, address] of Object.entries(addresses)) {
    const url = "https://sourcify.dev/server/v2/contract/1/" + address + "?fields=compilation,deployment,stdJsonInput"
    const { compilation, deployment, stdJsonInput } = await remote(url, {}, "Sourcify " + key)
    const build = compile(key, stdJsonInput, compilation)
    const tx = await transaction(deployment.transactionHash, address, true)
    assert.equal(Number(tx.blockNumber), Number(deployment.blockNumber))
    assert(Number(tx.blockNumber) <= number)
    const runtime = await rpc("eth_getCode", address, toQuantity(number))
    const init = "0x" + build.evm.bytecode.object
    const creationMatch = match(init, tx.input.slice(0, init.length))
    const runtimeMatch = match("0x" + build.evm.deployedBytecode.object, runtime)
    assert.equal(creationMatch, runtimeMatch)
    assert.notEqual(runtimeMatch, "different", key + " deployment mismatch")
    const args = "0x" + tx.input.slice(init.length)
    const constructorTypes = build.abi.find(x => x.type === "constructor")?.inputs || []
    const coder = AbiCoder.defaultAbiCoder()
    const decoded = Array.from(coder.decode(constructorTypes, args))
    assert.equal(coder.encode(constructorTypes, decoded), args)
    const optimizer = stdJsonInput.settings.optimizer
    assert(optimizer.enabled)
    contracts[key] = {
      address, name: compilation.name, block: Number(tx.blockNumber), transaction: tx.hash,
      compiler: compilation.compilerVersion, runs: optimizer.runs, constructorArguments: decoded,
      creationMatch, runtimeMatch, runtimeKeccak256: keccak256(runtime),
      executableKeccak256: keccak256(executable(runtime)),
    }
    contracts[key].localRuntime = localMatches(key, contracts[key])
    console.log(key, runtimeMatch, contracts[key].localRuntime.hardhat)
  }
  assert.equal(contracts.minter.constructorArguments[0], addresses.predecessor)
  assert.equal(contracts.nxt.constructorArguments[2], addresses.predecessor)
  return contracts
}

async function updates(number) {
  const history = {
    minter: "0xef1110ba8492e3d3533abddaf47be811e239083affa4cfd4e230fc928b0a1548",
    nxt: "0xc75fb0bfef99338627e4cf29d77acfe05f4d07a06ac892bafbb95c79a8c6a84b",
  }
  const result = {}
  for (const [key, hash] of Object.entries(history)) {
    const tx = await transaction(hash, addresses[key])
    assert.equal(tx.input, id("updateCoreContract(address)").slice(0, 10) + addresses.core.slice(2).toLowerCase().padStart(64, "0"))
    assert(Number(tx.blockNumber) <= number)
    result[key] = { block: Number(tx.blockNumber), transaction: hash }
  }
  return result
}

module.exports = { addresses, verifyContracts, updates, localMatches, match }
