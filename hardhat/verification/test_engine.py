"""Deliberately bad proofs and manifests must fail."""
import unittest

import z3

from campaign import check_manifest
from engine import Campaign
from source import Unit


class Controls(unittest.TestCase):
    def setUp(self):
        self.x = z3.Int("x")
        self.prove = Campaign().prove

    def test_contradiction(self):
        x = self.x
        with self.assertRaisesRegex(ValueError, "premises.*Z3 unsat.*cvc5.*unsat"):
            self.prove("empty", [x < 0, x >= 0], x == 0)

    def test_false_bound(self):
        x = self.x
        with self.assertRaisesRegex(ValueError, "negation.*Z3 sat.*cvc5.*sat"):
            self.prove("strict", [x >= 0], x > 0)

    def test_duplicate(self):
        x = self.x
        self.prove("valid", [x > 0], x >= 1)
        with self.assertRaisesRegex(ValueError, "repeated"):
            self.prove("valid", [x > 0], x >= 1)

    def test_constant(self):
        with self.assertRaisesRegex(ValueError, "symbolic"):
            self.prove("empty", [], z3.BoolVal(True))

    def test_drift(self):
        manifest = {"sources": {"example": "hash"}, "models": {"file": "hash"}, "claims": ["one"]}
        for key in manifest:
            with self.assertRaisesRegex(ValueError, key):
                check_manifest({**manifest, key: []}, manifest)

    def test_nonlinear(self):
        with self.assertRaisesRegex(ValueError, "Nonlinear"):
            self.prove("product", [], self.x * self.x >= 0)

    def test_intermediate_underflow(self):
        unit = Unit.__new__(Unit)
        unit.bounds = []
        def literal(value):
            return {"nodeType": "Literal", "kind": "number", "value": str(value)}
        def binary(left, op, right):
            return {"nodeType": "BinaryOperation", "operator": op,
                    "leftExpression": left, "rightExpression": right}
        expr = binary(binary(literal(0), "-", literal(1)), "+", literal(1))
        result = unit.translate(expr, {})
        with self.assertRaisesRegex(ValueError, "negation"):
            self.prove("underflow", [], z3.And(result == 0, *unit.bounds))

    def test_unsupported_expression(self):
        with self.assertRaisesRegex(ValueError, "Unsupported"):
            Unit.__new__(Unit).translate({"nodeType": "Conditional"}, {})


if __name__ == "__main__":
    unittest.main()
