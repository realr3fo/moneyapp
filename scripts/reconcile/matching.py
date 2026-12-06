"""Globally assign each workbook term and each transaction at most once."""
from bisect import bisect_left, bisect_right
from collections import defaultdict
from dataclasses import dataclass

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import coo_matrix

from descriptions import normalized


@dataclass(frozen=True)
class Candidate:
    term: int
    transactions: tuple[int, ...]
    kind: str
    score: int
    relative_error: float
    lag: int


def candidates_for(terms, transactions):
    by_day = defaultdict(list)
    for index, row in enumerate(transactions):
        if not row.ignored and row.sek_cents is not None and row.sek_cents > 0:
            by_day[row.day.toordinal()].append(index)

    def evaluate(term_index, indices, kind, divisor=1):
        term = terms[term_index]
        rows = [transactions[index] for index in indices]
        total = sum(row.sek_cents for row in rows)
        target = term.sek_cents * divisor
        error = abs(total - target)
        foreign = any(row.currency != "SEK" for row in rows)
        if foreign and error * 100 > target * 5:
            return
        if not foreign and error > divisor - 1:
            return
        if kind == "direct":
            kind = "exact" if error == 0 else "fuzzy"
        base = {"exact": 145, "fuzzy": 116, "sum": 89 if len(indices) == 2 else 77, "shared": 74}[kind]
        days = [abs((row.day - term.day).days) for row in rows]
        hint = set(word for word in normalized(term.comment).split() if len(word) >= 4)
        match_words = set(" ".join(row.context for row in rows).split())
        context = min(9, 3 * len(hint & match_words))
        exact_sek = 5 if not foreign and kind == "exact" else 0
        score = base + context + exact_sek - max(days) * 7 - sum(days) + int(0.5 - 500 * error / target)
        if score > 0:
            return Candidate(term_index, tuple(sorted(indices)), kind, score, error / target, max(days))

    for term_index, term in enumerate(terms):
        target = term.sek_cents
        if target <= 0:
            continue
        day = term.day.toordinal()
        nearby = [index for ordinal in range(day - 3, day + 4) for index in by_day[ordinal]]
        for index in nearby:
            for kind, divisor in (("direct", 1), ("shared", 2)):
                candidate = evaluate(term_index, (index,), kind, divisor)
                if candidate:
                    yield candidate

        # Ordered sums let us search the tolerance window with binary search.
        low, high = (target * 95 + 99) // 100, target * 105 // 100
        ordered = sorted((transactions[index].sek_cents, index) for index in nearby
                         if transactions[index].sek_cents < high)
        amounts = [amount for amount, _ in ordered]
        for first, (amount, index) in enumerate(ordered):
            if amount * 2 > high:
                break
            for second in range(bisect_left(amounts, low - amount, first + 1),
                                bisect_right(amounts, high - amount, first + 1)):
                candidate = evaluate(term_index, (index, ordered[second][1]), "sum")
                if candidate:
                    yield candidate
            for second in range(first + 1, len(ordered) - 1):
                subtotal = amount + amounts[second]
                if subtotal + amounts[second + 1] > high:
                    break
                for third in range(bisect_left(amounts, low - subtotal, second + 1),
                                   bisect_right(amounts, high - subtotal, second + 1)):
                    candidate = evaluate(term_index, (index, ordered[second][1], ordered[third][1]), "sum")
                    if candidate:
                        yield candidate


def assign(terms, transactions):
    candidates = sorted(candidates_for(terms, transactions),
                        key=lambda item: (item.term, -item.score, item.kind, item.transactions))
    if not candidates:
        return {}, set(), 0

    # Constraints span a candidate's term and its one to three bank rows.
    # Sorted input and deterministic HiGHS settings select a reproducible optimum.
    keys = [(item.term, *(len(terms) + row for row in item.transactions)) for item in candidates]
    rows = [row for group in keys for row in group]
    cols = [column for column, group in enumerate(keys) for _ in group]
    matrix = coo_matrix((np.ones(len(rows)), (rows, cols)),
                        shape=(len(terms) + len(transactions), len(candidates))).tocsc()
    constraint = LinearConstraint(matrix, 0, 1)
    scores = np.array([item.score for item in candidates], dtype=float)
    binary = np.ones(len(candidates))

    def solve(upper):
        result = milp(-scores, integrality=binary, bounds=Bounds(0, upper),
                      constraints=constraint, options={"mip_rel_gap": 0.0})
        if not result.success:
            raise RuntimeError(f"Global matching failed to prove an optimum (status {result.status})")
        return result

    optimum = solve(binary)
    chosen = [index for index, value in enumerate(optimum.x) if value > 0.5]
    by_key = defaultdict(set)
    for index, group in enumerate(keys):
        for key in group:
            by_key[key].add(index)

    # Re-solving the relevant competition measures actual objective loss,
    # including swaps between terms. Far weaker alternatives remain low-review
    # only when the chosen evidence is already weak.
    ambiguous = set()
    for index in chosen:
        item = candidates[index]
        competitors = set().union(*(by_key[key] for key in keys[index])) - {index}
        if any(candidates[other].score >= item.score - 8 for other in competitors):
            upper = binary.copy()
            upper[index] = 0
            alternate = solve(upper)
            if round(alternate.fun - optimum.fun) <= 5:
                ambiguous.add(item.term)

    selected = {candidates[index].term: candidates[index] for index in chosen}
    used = [row for item in selected.values() for row in item.transactions]
    if len(set(used)) != len(used) or len(selected) != len(chosen):
        raise RuntimeError("Matching produced a duplicate term or bank row")
    return selected, ambiguous, len(candidates)
