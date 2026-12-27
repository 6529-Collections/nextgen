const root = process.argv.includes("--root")
const report = require(root ? "../../coverage.json" : "../coverage.json")

// Minimum line and branch percentages, respectively. Keep the complete
// Istanbul report visible, including inherited and third-party code.
const floors = {
  NextGenCore: [97, 84],
  MinterContract: [100, 85],
  NextGenAuctions: [100, 80],
  NextGenAdmins: [100, 85],
  DependencyRegistry: [100, 66],
  NFTdelegation: [100, 96],
  RandomizerNXT: [100, 64],
  RandomizerRNG: [100, 65],
  RandomizerVRF: [100, 66],
  XRandoms: [100, null], // No branches in this source.
}

function check(name, type, counters, minimum) {
  const hits = Object.values(counters).flat()
  const percent = 100 * hits.filter(n => n > 0).length / hits.length
  if (!Number.isFinite(percent) || percent < minimum) {
    console.error(name + " " + type + " coverage " + percent.toFixed(2) + "% below " + minimum + "%")
    process.exitCode = 1
  }
}

for (const [name, [lines, branches]] of Object.entries(floors)) {
  const file = Object.keys(report).find(key => key.replaceAll("\\", "/") === "smart-contracts/" + name + ".sol")
  if (!file) throw new Error("Missing coverage for " + name)
  check(name, "line", report[file].l, lines)
  if (branches !== null) check(name, "branch", report[file].b, branches)
}
