"""Check the same obligation with Z3 and cvc5 and save replayable queries."""
import re
from hashlib import sha256
from pathlib import Path

import cvc5
import z3


def require_linear(terms):
    seen = set()
    pending = list(terms)
    while pending:
        term = pending.pop()
        if term.get_id() in seen:
            continue
        seen.add(term.get_id())
        children = term.children()
        if z3.is_mul(term) and sum(not z3.is_int_value(c) for c in children) > 1:
            raise ValueError(f"Nonlinear product outside QF_LIA: {term}")
        if (z3.is_idiv(term) or z3.is_mod(term)) and not z3.is_int_value(children[1]):
            raise ValueError(f"Variable divisor outside QF_LIA: {term}")
        pending.extend(children)


def dual(conditions, expected):
    require_linear(conditions)
    solver = z3.Solver()
    solver.set(timeout=15000)
    solver.add(*conditions)
    query = "(set-logic QF_LIA)\n" + solver.sexpr() + "(check-sat)\n"
    first = str(solver.check())
    other = cvc5.Solver(cvc5.TermManager())
    other.setOption("tlimit-per", "15000")
    parser = cvc5.InputParser(other)
    parser.setStringInput(cvc5.InputLanguage.SMT_LIB_2_6, query, "obligation")
    answers = []
    while True:
        cmd = parser.nextCommand()
        if cmd.isNull():
            break
        result = cmd.invoke(other, parser.getSymbolManager()).strip()
        if result:
            answers.append(result)
    if first != expected or answers != [expected]:
        raise ValueError(f"Expected {expected}, got Z3 {first} and cvc5 {answers}")
    return query


class Campaign:
    def __init__(self, output=None):
        self.results = {}
        self.output = output

    def _query(self, name, conditions, expected):
        try:
            text = dual(conditions, expected)
        except Exception as exc:
            raise ValueError(f"{name}: {exc}") from exc
        if self.output:
            Path(self.output, name + ".smt2").write_bytes(text.encode())
        return {"sha256": sha256(text.encode()).hexdigest(), "z3": expected, "cvc5": expected}

    def prove(self, label, assumptions, claim):
        if not re.fullmatch(r"[a-z][a-z0-9.-]+", label) or label in self.results:
            raise ValueError(f"Invalid or repeated identifier {label}")
        if not z3.is_bool(claim) or z3.is_true(claim) or z3.is_false(claim):
            raise ValueError(f"{label}: expected a symbolic proposition")
        self.results[label] = {
            "premises": self._query(label + ".premises", assumptions, "sat"),
            "negation": self._query(label + ".negation", [*assumptions, z3.Not(claim)], "unsat"),
        }
