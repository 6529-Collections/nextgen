"""Check the payout model, its scope and independent arithmetic controls."""
import json
from pathlib import Path
from z3 import And, Int, Ints, Or, Solver, Xor, parse_smt2_file, sat, unsat

HERE = Path(__file__).resolve().parent


def check(label, expected, *conditions):
    solver = Solver()
    solver.set(timeout=15000)
    solver.add(*conditions)
    actual = solver.check()
    if actual != expected:
        raise RuntimeError(f"{label}: expected {expected}, got {actual}")
    print(label, actual)


amount = Int("royalties")
products = Ints("a0 a1 a2 a3 a4")
model = parse_smt2_file(str(HERE / "payout.smt2"))
domain = And(amount > 0, *(x >= 0 for x in products), sum(products) == 100 * amount)
dust = amount - sum(x / 100 for x in products)
# Do not accept a contradictory premise, a narrower domain or a weaker claim.
check("same domain", unsat, Xor(domain, And(*model[:-1])))
check("same goal", unsat, domain, Xor(model[-1], Or(dust < 0, dust > 4)))
check("no payout counterexample", unsat, *model)
check("exact payment possible", sat, domain, dust == 0)
check("three wei bound is too tight", sat, domain, dust > 3)

# A second model for the fixed-percentage minimum rebid. Products must fit
# uint256 and the minimum must fit on addition. Integer division rounds down.
bid, product, minimum = Ints("bid product minimum")
limit = 2**256 - 1
terms = And(bid > 0, bid <= limit, product >= 0, product <= limit,
            minimum == bid + product / 100, minimum <= limit)
check("rebid threshold", unsat, terms,
      Or(minimum < bid, 100 * (minimum - bid) > product,
         100 * (minimum + 1 - bid) <= product))
check("fractional increment can round to zero", sat, terms, product == bid * 5, minimum == bid)

vectors = json.loads((HERE / "payout.json").read_text())["vectors"]
remainders = set()
for v in vectors:
    value, shares, payouts = v["amount"], v["shares"], v["payouts"]
    if not (101 <= value <= 99999 and len(shares) == 5 and min(shares) > 0
            and sum(shares) == 100 and payouts == [value * p // 100 for p in shares]):
        raise ValueError(v)
    remainders.add(value - sum(payouts))
if not {0, 4} <= remainders:
    raise ValueError("Both endpoints need concrete payout examples")
print(len(vectors), "payout vectors verified")
