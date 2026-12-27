"""Per-collection induction and ERC721 balance updates for both checkouts.

Model successful, serial updates with no interleaved callbacks. The Minter
chooses consecutive IDs. The Core increments issuance even on replacement,
and reports live supply as issued minus burned. The model assumes the token
being burned exists in the indicated collection. It omits caller permissions,
the enumeration arrays and any external effects.
"""
from z3 import And, Bool, If, Implies, Int, Ints, Not, Or


STRIDE = 10_000_000_000
MAX = 2**256 - 1


def _ledger(cap, issued, burned, live):
    return And(0 <= burned, burned <= issued, issued <= cap, cap <= STRIDE,
               live == issued - burned, 0 <= live, live <= cap)


def obligations(prove):
    # NextGenCore.setCollectionData reserves the same stride for every ID.
    # Keep the addition before the final subtraction in uint256 range.
    col, later, cap, issued, burned, live = Ints("col later cap issued burned live")
    base = col * STRIDE
    high = base + cap - 1
    bounds = [col >= 1, cap >= 0, cap <= STRIDE, base + cap <= MAX]
    state = bounds + [_ledger(cap, issued, burned, live)]
    prove("ledger.initial", bounds, And(_ledger(cap, 0, 0, 0), high >= 0, high <= MAX))
    prove("ledger.disjoint", bounds + [later > col, later * STRIDE <= MAX],
          And(high < later * STRIDE, (high < base) == (cap == 0)))

    # MinterContract.mint and airDropTokens check the last ID before
    # processing each positive batch. Each iteration reads fresh issuance.
    count, step = Ints("count step")
    last = base + issued + count - 1
    batch = state + [count > 0, base + issued + count <= MAX]
    prove("ledger.batch-gate", batch, (last <= high) == (issued + count <= cap))
    token = base + issued + step
    prove("ledger.batch-index", batch + [last <= high, step >= 0, step < count],
          And(token >= base + issued, token <= high, token <= last,
              (token == last) == (step + 1 == count), token / STRIDE == col))
    # Core.mint and airDropTokens each consume one index. The inductive
    # step also covers a single unit of a multi-recipient airdrop.
    prove("ledger.issue", state + [issued < cap],
          And(_ledger(cap, issued + 1, burned, live + 1), base + issued <= high))

    # NextGenCore.burn increments burnAmount only. An old index remains
    # below the next candidate regardless of how many tokens are live.
    old_id = Int("old_id")
    burn = state + [live > 0, base <= old_id, old_id < base + issued]
    prove("ledger.burn", burn,
          And(_ledger(cap, issued, burned + 1, live - 1),
              old_id < base + (live - 1) + (burned + 1), old_id <= high))

    # NextGenCore.burnToMint across two distinct collections.
    other_cap, other_issued, other_burned, other_live = Ints(
        "other_cap other_issued other_burned other_live")
    exchange = burn + [later >= 1, later != col, later * STRIDE + other_cap <= MAX,
                       _ledger(other_cap, other_issued, other_burned, other_live),
                       other_issued < other_cap]
    new_id = later * STRIDE + other_issued
    prove("ledger.exchange", exchange,
          And(new_id != old_id, _ledger(other_cap, other_issued + 1, other_burned, other_live + 1),
              issued - (burned + 1) + other_issued + 1 - other_burned == live + other_live))

    # NextGenCore.setFinalSupply checks a strict delay. Its maximum is
    # inclusive, so even when burns occurred, no fresh ID fits immediately.
    end, delay, now = Ints("end delay now")
    timing = [end >= 0, delay >= 0, end + delay <= MAX, now >= 0, now <= MAX]
    prove("ledger.final-delay", timing,
          (now > end + delay) == And(now > end, now - end >= delay + 1))
    closed = state + timing + [now > end + delay]
    final_max = base + issued - 1
    prove("ledger.final-range", closed,
          And(_ledger(issued, issued, burned, live), final_max <= high, final_max >= 0,
              base + issued > final_max, Implies(issued > 0, final_max >= base)))
    # A zero cap selects the initialization branch on a later permitted
    # setCollectionData call. Do not extend nonzero-cap guarantees to it.
    prove("ledger.empty-close", closed + [issued == 0],
          And(live == 0, burned == 0, final_max == base - 1))

    # An accepted edit on an unfrozen collection. The artistSignature call
    # sets the signed flag, which the edit reads only for an existing cap.
    signed = Bool("signed")
    artist, proposed, requested_cap = Ints("artist proposed requested_cap")
    edit = state + [requested_cap >= 0, requested_cap <= STRIDE, base + requested_cap <= MAX,
                    artist >= 0, artist < 2**160, proposed >= 0, proposed < 2**160]
    next_artist = If(Or(cap == 0, Not(signed)), proposed, artist)
    next_cap = If(cap == 0, requested_cap, cap)
    prove("ledger.edit", edit,
          And(_ledger(next_cap, If(cap == 0, 0, issued), burned, live),
              Implies(cap > 0, next_cap == cap),
              Implies(And(cap > 0, signed), next_artist == artist),
              Implies(Not(signed), next_artist == proposed)))

    # ERC721._mint, _burn and _transfer. For any watched wallet, separate
    # the other tokens it holds from the one changing hands. The arithmetic
    # update must equal the balance reconstructed from the new owner.
    wallet, sender, recipient, others = Ints("wallet sender recipient others")
    accounts = [others >= 0, others < MAX]
    for address in (wallet, sender, recipient):
        accounts.extend([address > 0, address < 2**160])
    debit = If(wallet == sender, 1, 0)
    credit = If(wallet == recipient, 1, 0)
    balance = Int("balance")
    total = Int("total")
    owned = accounts + [balance == others + debit]
    # total counts live tokens across all collections. The watched
    # wallet cannot hold the token when a different wallet owns it.
    prove("ledger.mint-balance", accounts + [balance == others, total >= others, total < MAX],
          And(balance + credit == others + credit, balance + credit <= total + 1,
              total + 1 <= MAX, (balance + credit > balance) == (wallet == recipient)))
    existing = owned + [total > others, total <= MAX]
    prove("ledger.burn-balance", existing,
          And(balance - debit == others, balance - debit >= 0, balance - debit <= total - 1,
              (balance - debit < balance) == (wallet == sender)))
    after = balance - debit + credit
    prove("ledger.transfer", existing,
          And(after == others + credit, after >= 0, after <= total,
              Implies(sender == recipient, after == balance)))
