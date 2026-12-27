"""Execute symbolic functional checks against each checkout tree in isolation."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
CHECKS = {
    "check_initialSupply(uint32,uint256,address)",
    "check_signedEdit(uint32,uint256,address)",
    "check_fixedQuote(uint256,uint256,uint256,address)",
    "check_phaseOrder(uint256,uint256,uint256,uint256)",
    "check_periodicQuote(uint32,bool)",
    "check_auctionTerms(uint256,uint256,uint256,address,bool)",
    "check_firstBid(uint64)",
    "check_lateBid(uint64)",
    "check_linearQuote(uint128,uint128)",
}


def run(sources, *, root_tree):
    print("Checking", "root" if root_tree else "Hardhat", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        shutil.copytree(sources, root / "src")
        (root / "test").mkdir()
        variant = "true" if root_tree else "false"
        (root / "test" / "Variant.sol").write_text(
            "// SPDX-License-Identifier: MIT\npragma solidity 0.8.19;\n"
            f"bool constant ROOT = {variant};\n", encoding="utf-8")
        shutil.copyfile(HERE / "Behavior.t.sol", root / "test" / "Behavior.t.sol")
        (root / "foundry.toml").write_text("""
[profile.default]
solc = "0.8.19"
evm_version = "paris"
optimizer = true
optimizer_runs = 100
""", encoding="utf-8")
        subprocess.run(
            ["halmos", "--contract", "Behavior", "--no-status", "--solver", "z3",
             "--panic-error-codes", "*", "--solver-timeout-assertion", "30s",
             "--json-output", "result.json"],
            cwd=root, check=True, timeout=300,
        )
        report = json.loads((root / "result.json").read_text(encoding="utf-8"))
        cases = [case for group in report["test_results"].values() for case in group]
        if len(cases) != len(CHECKS) or {case["name"] for case in cases} != CHECKS:
            raise ValueError("Unexpected symbolic case inventory")
        for case in cases:
            _, success, blocked = case["num_paths"]
            if case["exitcode"] or case["num_models"] or blocked or not success or case["num_bounded_loops"]:
                raise ValueError(f"Incomplete proof: {case}")


if __name__ == "__main__":
    run(HERE.parents[1] / "smart-contracts", root_tree=False)
    run(HERE.parents[2] / "smart-contracts", root_tree=True)
