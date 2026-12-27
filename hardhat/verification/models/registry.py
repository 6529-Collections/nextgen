"""Delegation, administrative grants and asynchronous bookkeeping in both trees.

Model successful serial writes at logical mapping keys. Array claims cover
the filter and removal loops given complete input lists. They do not prove
the list construction. Requests use distinct IDs and independent callbacks
from the assigned provider. Provider outputs are opaque nonzero values.
"""
from z3 import And, Bools, If, Implies, Ints, Not, Or


MAX = 2**256 - 1


def _expiry(prove):
    # NFTdelegation.retrieveActiveDelegations and retrieveActiveDelegators
    # compact active entries at the front. Track occupied slots rather than
    # array length. At the earlier date exactly 'lost' extra slots qualify.
    early, late, expiry, size = Ints("early late expiry size")
    i, before, after, lost = Ints("i before after lost")
    dates = [0 <= early, early <= late, late <= MAX, 0 <= size, size <= MAX]

    def prefix(scanned, old, new, removed):
        return And(0 <= new, new <= old, old <= scanned, scanned <= size,
                   removed == old - new)

    prove("registry.filter-empty", dates, prefix(0, 0, 0, 0))
    step = dates + [prefix(i, before, after, lost), i < size, expiry >= 0, expiry <= MAX]
    old_next = before + If(expiry > early, 1, 0)
    new_next = after + If(expiry > late, 1, 0)
    lost_next = lost + If(And(early < expiry, expiry <= late), 1, 0)
    prove("registry.filter-step", step,
          And(prefix(i + 1, old_next, new_next, lost_next), before < size, after < size))


def _delegations(prove):
    # NFTdelegation.registerDelegationAddress reads useCaseCounter. Only
    # updateUseCaseCounter advances it. Each of the four locks must be clear.
    code, counter = Ints("code counter")
    locked = Or(*Bools("global_lock collection_lock specific_lock all_collections_lock"))

    def can_add(limit):
        return And(code > 0, code <= limit, Not(locked))

    prove("registry.use-case-growth", [999 <= counter, counter < MAX, 0 <= code, code <= MAX],
          can_add(counter + 1) == Or(can_add(counter), And(code == counter + 1, Not(locked))))

    # Count occurrences of this pair for the chosen collection and use case.
    # Other pairs can occupy the remainder of each directional index.
    out, incoming, records = Ints("out incoming records")
    other_out, other_in = Ints("other_out other_in")
    lengths = [records >= 0, other_out >= 0, other_in >= 0,
               out == other_out + records, incoming == other_in + records,
               out < MAX, incoming < MAX]
    removed = records + 1
    prove("registry.append-revoke", lengths,
          And(out + 1 <= MAX, incoming + 1 <= MAX, removed <= MAX,
              out + 1 - removed == other_out, incoming + 1 - removed == other_in))

    # revokeDelegationAddress removes matching positions in descending
    # order. With 'done' pops, the next position has at least 'done'
    # original entries above it. Every earlier match remains in range.
    n, done, pos, earlier = Ints("n done pos earlier")
    last = n - done - 1
    pop = [n <= MAX, done >= 0, pos >= 0, n - 1 - pos >= done]
    prove("registry.pop-index", pop,
          And(0 <= last, last < n, pos <= last,
              Implies(And(0 <= earlier, earlier < pos), n - 1 - earlier >= done + 1)))

    # Follow any two surviving occurrences through the swap, even if
    # their values coincide. Their positions remain distinct after pop.
    x, y = Ints("x y")

    def survivor(q):
        return And(0 <= q, q <= last, q != pos)

    def moved(q):
        return If(q == last, pos, q)

    prove("registry.pop-survivors", pop + [survivor(x), survivor(y), x != y],
          And(moved(x) != moved(y), moved(x) >= 0, moved(x) < last,
              Implies(x < pos, moved(x) == x)))

    # checkConsolidationStatus tests stored grants, including mixed scopes.
    # retrieveGlobalStatusOfDelegation checks presence, not active dates.
    ab, ba, all_ab, all_ba = Bools("ab ba all_ab all_ba")
    branches = Or(And(ab, ba), And(ab, all_ba), And(ba, all_ab), And(all_ab, all_ba))
    prove("registry.consolidation", [],
          branches == And(Or(ab, all_ab), Or(ba, all_ba)))


def _grants(prove):
    # NextGenAdmins.AdminRequired checks owner/global. The Core uses
    # FunctionAdminRequired and CollectionAdminRequired at the point of use.
    owner, writer_global, same_wallet = Bools("owner writer_global same_wallet")
    global_role, function, collection = Bools("global_role function collection")
    selected, status = Bools("selected status")
    writer = Or(owner, writer_global)
    # An accumulated batch matches this selector if any entry matches it.
    prior, current = Bools("prior current")

    def write(old, hit):
        return If(And(writer, same_wallet, hit), status, old)

    prove("registry.batch-step", [],
          write(write(function, prior), current) == write(function, Or(prior, current)))
    # Revoke a selector grant. A caller loses access to this collection
    # exactly when that grant was the only path and the write reaches it.
    was = Or(global_role, function, collection)
    now = Or(global_role, write(function, selected), collection)
    prove("registry.selector-revoke", [Not(status)],
          And(was, Not(now)) == And(writer, same_wallet, selected, function,
                                     Not(global_role), Not(collection)))
    scope, target = Ints("scope target")
    scoped = write(collection, scope == target)
    prove("registry.collection-grant",
          [target > 0, target <= MAX, scope > 0, scope <= MAX, status],
          Or(global_role, function, scoped) ==
          Or(was, And(writer, same_wallet, scope == target)))


def _requests(prove):
    # RandomizerVRF and RandomizerRNG: calculateTokenHash records collection,
    # requestRandomWords records both directions, fulfillRandomWords reads
    # request -> token -> collection. Two tokens can share a collection.
    t1, t2, r1, r2, c1, c2 = Ints("t1 t2 r1 r2 c1 c2")
    bounds = [And(0 <= n, n <= MAX) for n in (t1, t2, r1, r2, c1, c2)]
    pair = bounds + [t1 != t2, r1 != r2]

    def read(key, a, b, first, second):
        return If(key == b, second, If(key == a, first, 0))

    def token(req):
        return read(req, r1, r2, t1, t2)

    req, = Ints("req")
    routed = token(req)
    prove("registry.route", pair + [Or(req == r1, req == r2)],
          And(read(routed, t1, t2, r1, r2) == req,
              read(routed, t1, t2, c1, c2) == If(req == r1, c1, c2)))

    # NextGenCore.setTokenHash requires an empty slot. Evaluate a slot at
    # any token ID q after either order of the two successful deliveries.
    q, old, v1, v2 = Ints("q old v1 v2")
    pending = pair + [0 <= q, q <= MAX, 0 <= old, old <= MAX,
                      Implies(Or(q == t1, q == t2), old == 0),
                      0 < v1, v1 <= MAX, 0 < v2, v2 <= MAX]

    def put(slot, request, result):
        return If(And(q == token(request), slot == 0), result, slot)

    forward = put(put(old, r1, v1), r2, v2)
    reverse = put(put(old, r2, v2), r1, v1)
    prove("registry.callback-order", pending,
          And(forward == reverse, forward == If(q == t1, v1, If(q == t2, v2, old))))
    prove("registry.callback-filled", pending + [q == t1],
          And(put(old, r2, v2) == 0, reverse != 0, put(reverse, r1, v2) == v1))


def obligations(prove):
    _expiry(prove)
    _delegations(prove)
    _grants(prove)
    _requests(prove)
