"""Local Minter mint, calculateExcess and getPrice, plus Core.mint counters.

Model serial calls, stable terms and successful refunds with no other writes.
Authorization, proof verification, recipient behavior and gas are out of scope.
Use mathematical integers for the comparisons. Bound intermediate Solidity
results where checked arithmetic matters. Timed examples use the 60-second
period from test/mint.test.js. The rate of 300 is in wei per period.
"""

from z3 import And, If, Implies, Ints, Or


MAX = 2**256 - 1
PERIOD = 60


def _words(*values):
    return [And(v >= 0, v <= MAX) for v in values]


def _phase_and_counters(prove):
    # Minter.mint selects the allowlist first. The public branch includes
    # both endpoints. These claims concern selection before checking eligibility.
    t, a, b, c, d = Ints("now allowStart allowEnd publicStart publicEnd")
    times = _words(t, a, b, c, d)
    phase = If(And(t >= a, t < b), 1, If(And(t >= c, t <= d), 2, 0))
    prove("pricing.contiguous", times + [a <= b, b == c, c <= d],
          And((phase != 0) == And(a <= t, t <= d),
              (phase == 2) == And(b <= t, t <= d)))
    prove("pricing.overlap", times + [a <= c, c < b, b <= d],
          And((phase == 1) == And(a <= t, t < b),
              (phase == 2) == And(b <= t, t <= d)))

    # Use the allowlist principal's count (delegator or sender) and the
    # public sender's count. The recipient never enters either arithmetic test.
    al, public, limit, qty, k = Ints("allowPaid publicPaid allowance quantity processed")
    used = If(phase == 1, al, public)
    order = times + _words(al, public, limit, qty) + [phase != 0, qty > 0, used + qty <= MAX]
    allowed = If(phase == 1, al + qty <= limit,
                 And(qty <= limit, public + qty <= limit))
    prove("pricing.remaining-allowance", order, allowed == (qty <= limit - used))

    # After k successful iterations Core.mint increments only the selected
    # counter. One more iteration preserves the budget for the remaining order.
    al_k = If(phase == 1, al + k, al)
    public_k = If(phase == 2, public + k, public)
    al_next = If(phase == 1, al_k + 1, al_k)
    public_next = If(phase == 1, public_k, public_k + 1)
    selected = If(phase == 1, al_next, public_next)
    prove("pricing.order-step", order + [allowed, k >= 0, k < qty],
          And(selected == used + k + 1, limit - selected >= qty - k - 1,
              Implies(phase == 1, public_next == public),
              Implies(phase == 2, al_next == al)))


def _accounting(prove):
    # Charge abstracts the checked product of the quote and order size.
    # The addition in the collection credit occurs before refund subtraction.
    credit, sent, charge = Ints("credit sent charge")
    refund = sent - charge
    after = credit + sent - refund
    payment = _words(credit, sent, charge) + [sent >= charge, credit + sent <= MAX]
    prove("pricing.refund", payment,
          And(refund >= 0, refund <= sent, after == credit + charge, after <= MAX,
              (after == credit) == (charge == 0)))
    # Fixed quote, same price for both orders. Each checkout uses this
    # fallback outside the descending price window. Selection can still fail.
    price, second = Ints("fixedPrice secondSent")
    prove("pricing.fixed-credit", payment + _words(price, second) +
          [charge == price, second >= price, after + second <= MAX],
          after + second - (second - price) == credit + 2 * price)


def _descending(prove):
    cost, floor, elapsed = Ints("cost floor elapsed")
    window = _words(cost, floor, elapsed) + [floor <= cost]

    def linear(seconds):
        periods = seconds / PERIOD
        raw = If((cost - floor) / 300 >= periods, cost - periods * 300, floor)
        return If(raw > floor, raw, floor)

    # Option 2, positive rate. Compare the division guard to a saturating
    # subtraction and check a whole period step, including the floor crossing.
    quote = linear(elapsed)
    discounted = cost - (elapsed / PERIOD) * 300
    prove("pricing.linear-bounds", window,
          And(quote >= floor, quote <= cost, quote == If(discounted > floor, discounted, floor)))
    later = linear(elapsed + PERIOD)
    prove("pricing.linear-step", window + [elapsed + PERIOD <= MAX],
          And(later == If(quote - floor >= 300, quote - 300, floor),
              later <= quote, quote - later <= 300))

    # Option 2, zero rate. High and low abstract the two ordered quotients
    # cost/(tDiff+1) and cost/(tDiff+2). Division precedes multiplication.
    high, low = Ints("high low")
    bounds = _words(high, low, floor) + [high >= low]
    step = (high - low) / PERIOD
    end = high - (PERIOD - 1) * step
    last_quote = If(end > floor, end, floor)
    next_quote = If(low > floor, low, floor)
    prove("pricing.interpolation-boundary", bounds,
          And(end >= low, end <= high, last_quote >= next_quote,
              last_quote - next_quote <= step + PERIOD - 1))
    # Exact finite disjunction keeps the per-second product linear.
    paid_drop, second = Ints("paidDrop second")
    offsets = Or(*(And(second == i, paid_drop == step * i) for i in range(PERIOD - 1)))
    before = If(high - paid_drop > floor, high - paid_drop, floor)
    after = If(high - paid_drop - step > floor, high - paid_drop - step, floor)
    prove("pricing.interpolation-step", bounds + [offsets],
          And(after >= last_quote, before >= after, before - after <= step))


def _periodic(prove):
    # Option 3, fixed terms, no reset of lastMintDate. Exclusions offset
    # non-sale issues exactly. n counts completed paid mints at this point.
    start, now, issued, excluded = Ints("start now issued excluded")
    n = issued - excluded
    updated = start + PERIOD * n
    previous = If(n == 0, 0, start + PERIOD * (n - 1))
    origin = If(previous == 0, start - PERIOD, previous)
    room = 1 + (now - start) / PERIOD - n
    active = _words(start, now, issued, excluded) + [
        start >= PERIOD, now >= start, n >= 0, now >= origin, updated <= MAX,
    ]
    gate = (now - origin) / PERIOD >= 1
    prove("pricing.periodic-gate", active, gate == (room >= 1))
    prove("pricing.periodic-carry", active + [gate, issued < MAX],
          And(updated <= now, updated > 0, (now - updated) / PERIOD == room - 1,
              ((now - updated) / PERIOD >= 1) == (room >= 2)))

    # The checked product cost * percentage is abstract. For any positive
    # percentage, an increment below one wei rounds down before scaling.
    product, cost = Ints("costTimesRate cost")
    increment = product / 100
    terms = _words(product, cost)
    prove("pricing.periodic-rounding", terms,
          And(increment * 100 <= product, product - increment * 100 < 100,
              (increment == 0) == (product < 100)))
    # At 10%, three issues with one excluded must cost exactly one rounded
    # increment less than the same three issues with no exclusions.
    quote = cost + increment * 3
    prove("pricing.periodic-exclusion", terms + [product == cost * 10, quote <= MAX],
          And(quote - (cost + increment * (3 - 1)) == cost / 10,
              quote == cost + 3 * (cost / 10)))


def obligations(prove):
    _phase_and_counters(prove)
    _accounting(prove)
    _descending(prove)
    _periodic(prove)
