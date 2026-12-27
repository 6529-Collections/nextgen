// One isolated Hardhat network, artifact view and Mocha process per edit.
const assert = require("node:assert/strict")
const { createHash } = require("node:crypto")
const { ContractFactory } = require("ethers")
const hre = require("hardhat")

const contracts = {
  NextGenCore: "NextGenCore", MinterContract: "NextGenMinterContract",
  NextGenAuctions: "NextGenAuctions", NextGenAdmins: "NextGenAdmins",
  DependencyRegistry: "DependencyRegistry", NFTdelegation: "DelegationManagementContract",
  RandomizerNXT: "NextGenRandomizerNXT", RandomizerRNG: "NextGenRandomizerRNG",
  RandomizerVRF: "NextGenRandomizerVRF", XRandoms: "randomPool",
}

function executable(hex) {
  const body = hex.replace(/a2646970667358221220[0-9a-f]{64}64736f6c6343[0-9a-f]{6}0033$/, "")
  assert.notEqual(body, hex, "Unknown compiler metadata")
  return body
}

async function build(file, name) {
  const info = await hre.artifacts.getBuildInfo(file + ":" + name)
  assert.equal(info.solcVersion, "0.8.19")
  const actual = require("node:fs").readFileSync(
    require("node:path").join(hre.config.paths.sources, file.slice("smart-contracts/".length)), "utf8")
  assert(actual === info.input.sources[file].content, "Stale build for " + file)
  return info
}

async function boundaries(generate = require("./clock")) {
  const edits = []
  for (const [unit, contract] of Object.entries(contracts)) {
    const file = "smart-contracts/" + unit + ".sol"
    const info = await build(file, contract)
    edits.push(...generate(unit + ".sol", info.output.sources[file].ast, info.input.sources[file].content))
  }
  return edits
}

async function instrument(edit) {
  const file = "smart-contracts/" + edit.file
  const name = contracts[edit.file.slice(0, -4)]
  const info = await build(file, name)
  const input = info.input
  const source = input.sources[file]
  if (edit.offset !== undefined) {
    const bytes = Buffer.from(source.content)
    const end = edit.offset + Buffer.byteLength(edit.from)
    assert.equal(bytes.subarray(edit.offset, end).toString(), edit.from)
    source.content = bytes.subarray(0, edit.offset).toString() + edit.to + bytes.subarray(end).toString()
  } else {
    const split = source.content.replaceAll("\r\n", "\n").split(edit.from)
    assert.equal(split.length, 2, "Missing or ambiguous mutation site")
    source.content = split.join(edit.to)
  }
  input.settings.outputSelection = { [file]: { [name]: ["evm.bytecode.object", "evm.deployedBytecode.object"] } }
  const result = JSON.parse(require("solc-0.8.19").compile(JSON.stringify(input)))
  const errors = (result.errors || []).filter(e => e.severity === "error")
  if (errors.length && errors.every(e => e.errorCode === "3383")) {
    const error = new Error("Compiler rejected a fixed array index")
    error.code = "3383"
    throw error
  }
  assert.deepEqual(errors, [])
  const evm = result.contracts[file][name].evm
  const bytecode = "0x" + evm.bytecode.object
  const body = executable(evm.deployedBytecode.object)
  if (body === executable(info.output.contracts[file][name].evm.deployedBytecode.object)) {
    const error = new Error("Unchanged executable")
    error.code = "UNCHANGED"
    throw error
  }
  const fingerprint = createHash("sha256").update(body).digest("hex")
  const read = hre.artifacts.readArtifact.bind(hre.artifacts)
  hre.artifacts.readArtifact = async key => {
    const artifact = await read(key)
    return artifact.contractName === name && artifact.sourceName === file ? { ...artifact, bytecode } : artifact
  }
  // Core has only four bytes of runtime headroom. Exercise oversized edits
  // in this disposable child only. The baseline retains ordinary size limits.
  const runtimeBytes = evm.deployedBytecode.object.length / 2
  if (runtimeBytes > 24576) hre.network.config.allowUnlimitedContractSize = true
  const deploy = ContractFactory.prototype.deploy
  let deployed = false
  ContractFactory.prototype.deploy = async function (...args) {
    const instance = await deploy.apply(this, args)
    if (this.bytecode === bytecode) {
      await instance.waitForDeployment()
      deployed = true
    }
    return instance
  }
  return () => {
    assert(deployed, "The edited factory never deployed")
    return { fingerprint, runtimeBytes }
  }
}

async function trial(edit) {
  assert.equal(hre.network.name, "hardhat")
  const checkDeployment = edit && await instrument(edit)
  const passed = []
  const failed = []
  hre.config.mocha.reporter = class {
    constructor(runner) {
      runner.on("pass", test => passed.push(test.fullTitle()))
      runner.on("fail", (test, error) => failed.push({
        title: test.fullTitle(), type: test.type, name: error.name, message: error.message.slice(0, 220),
      }))
    }
  }
  const grep = edit && !edit.full ? edit.grep.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&") : undefined
  const failures = await hre.run("test", { noCompile: true, grep })
  assert.equal(failures, failed.length)
  const build = checkDeployment ? checkDeployment() : { generated: await boundaries() }
  process.exitCode = 0 // The parent classifies expected assertion failures.
  console.log(JSON.stringify({ ...build, passed, failed }))
}

if (require.main === module) {
  const edit = process.argv[2] === "original" ? null : JSON.parse(process.argv[2])
  trial(edit).catch(error => {
    console.error(error)
    process.exitCode = 1
  })
}

module.exports = { boundaries, instrument }
