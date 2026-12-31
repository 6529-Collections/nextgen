"""Local auction and primary payout rules for both checkout variants.

Model sequential calls with unchanged settings and successful transfers to
external recipients. Ignore gas, callbacks, unrelated inflows and withdrawals.
Amounts, bids, products and timestamps are uint256. Arithmetic on totals and
cross-multiplied comparisons in the specifications uses mathematical integers.
"""

from z3 import And, Bool, If, Implies, Ints, Not, Or


MAX = 2**256 - 1


def _words(*values):
    return [And(x >= 0, x <= MAX) for x in values]


def _windows(prove):
    # MinterContract.mintAndAuction and NextGenAuctions.participateToAuction.
    # Assume active auctions. Root stores a start, Hardhat takes a deadline.
    now, start, end, extension = Ints("now start end extension")
    dates = _words(now, start, end)
    root_bid = And(start <= now, now <= end)
    after_end = now > end
    prove("settlement.root-window", dates + [end == start + 600],
          And(root_bid == And(now - start >= 0, now - start <= 600),
              after_end == (now - start >= 601)))
    # For Hardhat, start denotes the mint timestamp, not a stored start.
    prove("settlement.hardhat-window", dates + [end >= start + 600, now >= start],
          And(Implies(now - start <= 600, now <= end),
              Implies(after_end, now - start >= 601)))

    # Each updateAuctionEndTime stores the supplied value. Only the taken
    # addition must fit. A bid exactly at end - extension triggers the update.
    active = _words(now, end, extension) + [now <= end]
    late = end - now <= extension
    hardhat = If(late, now + extension, end)
    root = If(late, end + extension, end)
    prove("settlement.hardhat-extension", active + [hardhat <= MAX],
          And(hardhat >= end, hardhat - now >= extension,
              (hardhat > end) == (end - now < extension)))
    prove("settlement.root-extension", active + [root <= MAX],
          And(root >= end, root - now >= extension,
              (root > end) == And(late, extension > 0)))
    prove("settlement.extension-gap", active + [root <= MAX, hardhat <= MAX],
          And(root - hardhat == If(late, end - now, 0),
              root - hardhat <= extension))


def _bids(prove):
    # NextGenAuctions.participateToAuction. The percentage product stands
    # for any fitting high * incrPercent, including zero. It need not be
    # divisible by high, so the checked domain includes every actual product.
    high, product, offer, opening = Ints("high product offer opening")
    minimum = high + product / 100
    rebid = _words(high, product, offer) + [high > 0]
    prove("settlement.increment-fits", rebid,
          (minimum <= MAX) == (product < 100 * (MAX - high + 1)))
    prove("settlement.rounded-acceptance", rebid + [minimum <= MAX],
          And((offer >= minimum) == (100 * offer + 99 >= 100 * high + product),
              (minimum > high) == (product >= 100)))

    # Induction step for one auction in a shared escrow. Before a claim, the
    # high bid is the liability. Other auctions' funds must remain available.
    cash, reserved = Ints("cash reserved")
    accepted = _words(high, offer, opening, product, cash, reserved) + [
        cash == reserved + high, cash + offer <= MAX,
        offer >= If(high == 0, opening, minimum),
    ]
    refund = If(high == 0, 0, high)
    new_cash = cash + offer - refund
    prove("settlement.escrow-replacement", accepted,
          And(new_cash == reserved + offer, new_cash >= cash,
              Implies(high > 0, new_cash - cash >= product / 100)))

    # NextGenAuctions.claimAuction pays the high bid and sets the flag.
    # The highest bid remains recorded after the auction pays out.
    now, end = Ints("now end")
    claimed = Bool("claimed")
    claim = And(now > end, high > 0, Not(claimed))
    flag = Or(claimed, claim)
    after = cash - If(claim, high, 0)
    escrow = _words(now, end, high, cash, reserved) + [
        cash == reserved + If(claimed, 0, high),
    ]
    prove("settlement.escrow-claim", escrow,
          And(after >= reserved, after == reserved + If(flag, 0, high),
              Implies(claim, after == reserved)))
    later, later_end = Ints("later later_end")
    second = And(later > later_end, high > 0, Not(flag))
    prove("settlement.single-claim", escrow + _words(later, later_end) + [later >= now],
          And(Not(And(now <= end, claim)), Not(And(claim, second))))


def _payouts(prove):
    # MinterContract.payArtist sends three artist and two team amounts.
    # It requires the three approved and two team percentages to sum to 100.
    # Each product must fit separately. The contract never computes their sum.
    amount, balance = Ints("amount balance")
    products = Ints("artist1 artist2 artist3 team1 team2")
    split = _words(amount, *products) + [amount > 0, sum(products) == 100 * amount]
    prove("settlement.split-capacity", split, amount <= MAX // 20)
    payouts = [p / 100 for p in products]
    for group, indices in [("artist", slice(0, 3)), ("team", slice(3, 5))]:
        subtotal = sum(products[indices])
        paid = sum(payouts[indices])
        # Independent rounding costs at most k - 1 wei relative to a
        # single rounded payment of the same group's combined share.
        prove("settlement." + group + "-rounding", split,
              And(paid <= subtotal / 100,
                  subtotal / 100 - paid <= len(products[indices]) - 1))
    funded = split + _words(balance) + [balance >= amount]
    reserve = balance - amount
    prove("settlement.prefix-solvency", funded,
          And(*(balance - sum(payouts[:i]) >= reserve + payouts[i] for i in range(5))))
    retained = balance - sum(payouts) - reserve
    remainders = [p - 100 * y for p, y in zip(products, payouts)]
    prove("settlement.residual", funded,
          And(100 * retained == sum(remainders),
              (retained == 0) == And(*(r == 0 for r in remainders))))


def obligations(prove):
    _windows(prove)
    _bids(prove)
    _payouts(prove)
