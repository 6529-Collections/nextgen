"""Translate selected solc subexpressions, treating named storage reads as inputs."""
from hashlib import sha256
import json
from pathlib import Path

from z3 import And, Ints, IntVal

BASE = Path(__file__).resolve().parents[1]
LIMIT = 2**256 - 1


def digest(path):
    return sha256(path.read_text(encoding="utf8").encode()).hexdigest()


def sources():
    # Bind models even where they abstract an operation instead of translating it.
    names = ("NextGenCore", "NextGenAdmins", "ERC721", "MinterContract", "NextGenAuctions",
             "NFTdelegation", "RandomizerRNG", "RandomizerVRF", "RandomizerNXT",
             "DependencyRegistry", "XRandoms")
    return {str(path.relative_to(BASE.parent).as_posix()): digest(path)
            for tree in (BASE, BASE.parent) for name in names
            for path in [tree / "smart-contracts" / (name + ".sol")]}


def walk(node):
    if isinstance(node, dict):
        yield node
        for child in node.values():
            yield from walk(child)
    elif isinstance(node, list):
        for child in node:
            yield from walk(child)


def one(items, description):
    found = list(items)
    if len(found) != 1:
        raise ValueError(f"Expected one {description}, got {len(found)}")
    return found[0]


class Unit:
    def __init__(self, tree, file, contract):
        self.bounds = []
        key = f"smart-contracts/{file}.sol"
        folder = BASE / ("artifacts" if tree == "hardhat" else "artifacts-root") / key
        ref = json.loads((folder / (contract + ".dbg.json")).read_bytes())
        info = json.loads((folder / ref["buildInfo"]).read_bytes())
        self.content = info["input"]["sources"][key]["content"].encode()
        disk = ((BASE if tree == "hardhat" else BASE.parent) / key).read_bytes()
        if info["solcVersion"] != "0.8.19" or self.content != disk:
            raise ValueError(f"Rebuild {tree} {key} with the pinned compiler")
        nodes = info["output"]["sources"][key]["ast"]["nodes"]
        self.definition = one((n for n in nodes if n.get("nodeType") == "ContractDefinition"
                               and n["name"] == contract), contract)

    def text(self, node):
        start, size, _ = map(int, node["src"].split(":"))
        return self.content[start:start+size].decode()

    def find(self, method, kind, predicate=lambda _: True):
        fn = one((n for n in self.definition["nodes"] if n["nodeType"] == "FunctionDefinition"
                  and n["name"] == method), method)
        return one((n for n in walk(fn["body"]) if n.get("nodeType") == kind and predicate(n)),
                   method + " " + kind)

    def assignment(self, method, lhs):
        node = self.find(method, "Assignment", lambda n: self.text(n["leftHandSide"]) == lhs)
        if node["operator"] != "=":
            raise ValueError("Expected plain assignment")
        return node["rightHandSide"]

    def guard(self, method, message):
        node = self.find(method, "FunctionCall", lambda n: n["expression"].get("name") == "require"
                         and len(n["arguments"]) == 2 and n["arguments"][1].get("value") == message)
        return node["arguments"][0]

    def translate(self, node, leaves):
        # Arithmetic uses mathematical integers on explicitly bounded domains.
        kind = node["nodeType"]
        if kind == "Literal" and node["kind"] == "number" and not node.get("subdenomination"):
            return IntVal(int(node["value"]))
        if kind in {"MemberAccess", "FunctionCall", "IndexAccess", "Identifier"}:
            if node["typeDescriptions"]["typeString"] != "uint256":
                raise ValueError("Expected uint256 input")
            return leaves[self.text(node)]
        if kind == "TupleExpression" and len(node["components"]) == 1:
            return self.translate(node["components"][0], leaves)
        if kind != "BinaryOperation":
            raise ValueError("Unsupported Solidity node " + kind)
        a = self.translate(node["leftExpression"], leaves)
        b = self.translate(node["rightExpression"], leaves)
        result = {"+": lambda: a + b, "-": lambda: a - b, "*": lambda: a * b,
                "<=": lambda: a <= b, ">=": lambda: a >= b, ">": lambda: a > b,
                  "<": lambda: a < b, "&&": lambda: And(a, b)}[node["operator"]]()
        if node["operator"] in {"+", "-", "*"}:
            self.bounds.append(And(result >= 0, result <= LIMIT))
        return result


def obligations(prove):
    for tree in ("hardhat", "root"):
        def check(name, domain, claim):
            # Bounds are goals. Assuming them could hide a reverting intermediate.
            bounds = [bound for unit in (core, mint, auction) for bound in unit.bounds]
            prove("source." + tree + "." + name, domain, And(claim, *bounds))
            for unit in (core, mint, auction):
                unit.bounds.clear()

        core = Unit(tree, "NextGenCore", "NextGenCore")
        mint = Unit(tree, "MinterContract", "NextGenMinterContract")
        auction = Unit(tree, "NextGenAuctions", "NextGenAuctions")
        col, cap, used, burns, amount = Ints("col cap used burns amount")
        stride = 10_000_000_000
        start = col * stride
        ledger = [col >= 1, cap >= used, used >= burns, burns >= 0, cap <= stride,
                  start + cap <= LIMIT]
        prefix = "collectionAdditionalData[_collectionID]."
        lower = core.translate(core.assignment("setCollectionData", prefix + "reservedMinTokensIndex"),
                               {"_collectionID": col})
        upper = core.translate(core.assignment("setCollectionData", prefix + "reservedMaxTokensIndex"),
                               {"_collectionID": col, "_collectionTotalSupply": cap})
        check("range", ledger, And(lower == start, upper + 1 == start + cap))
        live = core.translate(core.find("totalSupplyOfCollection", "Return")["expression"],
                              {prefix + "collectionCirculationSupply": used, "burnAmount[_collectionID]": burns})
        check("live", ledger, And(live >= 0, live + burns == used))
        last = mint.translate(mint.assignment("mint", "collectionTokenMintIndex"),
                              {"gencore.viewTokensIndexMin(col)": lower, "gencore.viewCirSupply(col)": used,
                               "_numberOfTokens": amount})
        fits = mint.translate(mint.guard("mint", "No supply"),
                              {"collectionTokenMintIndex": last, "gencore.viewTokensIndexMax(col)": upper})
        check("batch", ledger + [amount > 0, start + used + amount <= LIMIT],
              fits == (amount <= cap - used))
        value, price = Ints("value price")
        refund = mint.translate(mint.assignment("calculateExcess", "excess"),
                                {"_value": value, "_price": price})
        check("refund", [value >= price, price >= 0, value <= LIMIT], And(refund >= 0, value - refund == price))

        now, begin, end, delta = Ints("now begin end delta")
        times = [begin >= 0, begin <= end, end <= LIMIT, now >= 0, now <= LIMIT]
        for label, inclusive in [("allowlist", False), ("public", True)]:
            field = "collectionPhases[col]." + label
            branch = mint.find("mint", "IfStatement", lambda n: field + "StartTime" in mint.text(n["condition"]))
            active = mint.translate(branch["condition"], {"block.timestamp": now, field + "StartTime": begin,
                                                         field + "EndTime": end})
            check(label, times, active == And(now >= begin, now <= end if inclusive else now < end))
        expiry = auction.find("participateToAuction", "IfStatement",
                              lambda n: "extensionTime" in auction.text(n["condition"]))
        env = {"block.timestamp": now, "endTime": end, "auctionData[colId].extensionTime": delta}
        late = auction.translate(expiry["condition"], env)
        call = one((n for n in walk(expiry["trueBody"]) if n.get("nodeType") == "FunctionCall"
                    and n["expression"].get("memberName") == "updateAuctionEndTime"), "extension")
        window = times + [now <= end, delta >= 0, end + delta <= LIMIT]
        check("late-bid", window, late == (now + delta >= end))
        extended = auction.translate(call["arguments"][1], env)
        check("extension", window + [late], And(extended >= end,
              extended - delta == (end if tree == "root" else now)))
