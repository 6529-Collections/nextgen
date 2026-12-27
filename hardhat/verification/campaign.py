"""Reproducible, source-bound checks of the local contract variants."""
import argparse
import json
from importlib.metadata import version
from pathlib import Path

import source
from engine import Campaign
from models import ledger, pricing, registry, settlement

HERE = Path(__file__).resolve().parent
MANIFEST = HERE / "proofs.json"


def check_manifest(actual, expected):
    for field in ("sources", "models", "claims"):
        if actual[field] != expected[field]:
            raise ValueError(f"Changed {field}. Review the diff and refresh proofs.json explicitly.")


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, help="New directory for SMT-LIB and results")
    parser.add_argument("--record", action="store_true", help="Write source and claim inventory")
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True)
    suite = Campaign(args.output)
    for module in (source, ledger, pricing, registry, settlement):
        module.obligations(suite.prove)

    models = {f.relative_to(HERE).as_posix(): source.digest(f)
              for f in sorted([HERE / "source.py", HERE / "engine.py", *HERE.glob("models/*.py")])}
    manifest = {"sources": source.sources(), "models": models, "claims": sorted(suite.results)}
    if args.record:
        MANIFEST.write_bytes((json.dumps(manifest, indent=2) + "\n").encode())
    else:
        check_manifest(manifest, json.loads(MANIFEST.read_bytes()))
    if args.output:
        report = {
            "versions": {name: version(name) for name in ("z3-solver", "cvc5")},
            "sources": manifest["sources"],
            "models": models,
            "claims": suite.results,
        }
        (args.output / "report.json").write_bytes((json.dumps(report, indent=2) + "\n").encode())
    print(len(suite.results), "claims passed with satisfiable premises and unsatisfiable negations in both solvers.")


if __name__ == "__main__":
    run()
