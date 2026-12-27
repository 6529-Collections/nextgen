const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")
const { runtimeKeccak256 } = require("../../docs/mainnet.json").contracts.minter

const seed = process.argv[2] ?? "0x6529"
assert(/^0x[0-9a-fA-F]{1,64}$/.test(seed), "Pass a hexadecimal seed")
const runs = 128
const build = require("./rebuild")()
const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "nextgen-ledger-"))
try {
  fs.cpSync(path.join(__dirname, "../smart-contracts"), path.join(cwd, "src"), { recursive: true })
  fs.mkdirSync(path.join(cwd, "test"))
  fs.copyFileSync(path.join(__dirname, "Ledger.t.sol"), path.join(cwd, "test/Ledger.t.sol"))
  const write = (file, data) => fs.writeFileSync(path.join(cwd, file), data)
  write("minter.bin", Buffer.from(build.evm.bytecode.object, "hex"))
  write("test/Expected.sol", "// SPDX-License-Identifier: MIT\npragma solidity 0.8.19;\nbytes32 constant RUNTIME = " + runtimeKeccak256 + ";\n")
  write("foundry.toml", `[profile.default]
solc = "0.8.19"
evm_version = "paris"
optimizer = true
optimizer_runs = 100
fs_permissions = [{ access = "read", path = "./minter.bin" }]
`)
  const args = ["test", "--match-contract", "^HistoricalLedger$", "--json",
    "--fuzz-seed", seed, "--fuzz-runs", String(runs)]
  if (process.env.NEXTGEN_SOLC) args.push("--use", path.resolve(process.env.NEXTGEN_SOLC))
  console.log("Historical ledger seed", seed)
  const run = spawnSync("forge", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] })
  if (run.error) throw run.error
  const result = JSON.parse(run.stdout)
  const suites = Object.values(result)
  assert.equal(suites.length, 1)
  const tests = suites[0].test_results
  const name = "testFuzzLedger(uint96,uint256)"
  assert.deepEqual(Object.keys(tests), [name])
  if (run.status !== 0 || tests[name].status !== "Success") {
    const { reason, counterexample } = tests[name]
    throw new Error("Ledger failed " + JSON.stringify({ seed, exit: run.status, reason, counterexample }))
  }
  assert.equal(tests[name].kind.Fuzz.runs, runs)
  console.log("Minter 1.10", runtimeKeccak256, "seed", seed, runs, "sequences,", runs * 19, "orders")
} finally {
  fs.rmSync(cwd, { recursive: true, force: true })
}
