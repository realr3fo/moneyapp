#!/usr/bin/env python3
"""Generate moneyapp's dated CSV and local-only audit files."""
from argparse import ArgumentParser
from collections import Counter, defaultdict
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from tempfile import TemporaryDirectory
import calendar
import csv
import os
import sys

from descriptions import labels
from matching import assign
from statements import historical_rates, parse_statements
from workbook import cents, read_sheet, sek

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
CURRENCIES = {"SEK", "EUR", "USD", "PLN", "IDR", "SAR"}
MATCH_TYPES = ("exact", "fuzzy", "sum", "shared", "none")
ENTRY_FIELDS = ("date", "amount", "currency", "description", "amount_sek", "fx_rate", "note", "rate_status")
FOUR_PLACES = Decimal("0.0001")
RATE_PLACES = Decimal("0.0000000001")


def decimal_text(value):
    fixed = format(value, "f")
    return fixed.rstrip("0").rstrip(".") if "." in fixed else fixed


def export_entry(term, candidate, ambiguous, transactions):
    matched = [transactions[index] for index in candidate.transactions] if candidate else []
    merchant_labels = list(dict.fromkeys(row.label for row in matched if row.label))
    comment_labels = labels(term.comment)
    description = " / ".join((merchant_labels or comment_labels)[:3]) or "unmatched"
    amount = Decimal(term.sek_cents) / 100
    currency, rate, status, adjustments = "SEK", Decimal(1), "ready", []
    kind = candidate.kind if candidate else "none"

    if matched:
        codes = {row.currency for row in matched}
        if len(codes) == 1 and codes != {"SEK"} and next(iter(codes)) in CURRENCIES:
            original = sum((row.amount for row in matched), Decimal(0))
            if kind == "shared":
                original /= 2
            original = original.quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)
            override = (amount / original).quantize(RATE_PLACES, rounding=ROUND_HALF_UP) if original else Decimal(0)
            if original >= FOUR_PLACES and 0 < override < Decimal("1e8"):
                amount, currency, rate, status = original, next(iter(codes)), override, "manual"
            else:
                adjustments.append("Original amount or rate exceeds app precision")
        elif len(codes) > 1:
            adjustments.append("Mixed-currency group kept in SEK")
        elif not codes <= CURRENCIES:
            adjustments.append("Unsupported original currency kept in SEK")

    confidence = "none"
    if candidate:
        if ambiguous or kind in {"sum", "shared"} or adjustments or candidate.relative_error > 0.03:
            confidence = "low"
        elif kind == "fuzzy" or candidate.lag or description == "unmatched":
            confidence = "medium"
        else:
            confidence = "high"
    notes = [term.source, kind, f"confidence {confidence}"]
    if ambiguous:
        notes.append("competing global assignment")
    notes.extend(adjustments)
    return {
        "date": term.day.isoformat(), "amount": decimal_text(amount), "currency": currency,
        "description": description, "amount_sek": sek(term.sek_cents), "fx_rate": decimal_text(rate),
        "note": " · ".join(notes), "rate_status": status,
    }, confidence


def csv_file(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def report_text(expected_month, actual_month, statistics, transactions, review, assignment_count, candidate_count, no_labels):
    ignored = Counter(row.ignored for row in transactions if row.ignored)
    missing = sum(row.rate_missing for row in transactions)
    lines = [
        "# Spending reconciliation", "",
        "The workbook determines every entry date and SEK amount. The statement rows supply supporting details.", "",
        "| Month | Workbook SEK | Output SEK | Difference SEK | Exact | Fuzzy | Sum | Shared | Unmatched |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for month, expected in sorted(expected_month.items()):
        actual = actual_month[month]
        counts = " | ".join(str(statistics[month][kind]) for kind in MATCH_TYPES)
        lines.append(f"| {month} | {sek(expected)} | {sek(actual)} | {sek(actual - expected)} | {counts} |")
    counts = " | ".join(str(sum(values[kind] for values in statistics.values())) for kind in MATCH_TYPES)
    lines += [
        f"| **Total** | **{sek(sum(expected_month.values()))}** | **{sek(sum(actual_month.values()))}** | **0.00** | {counts} |",
        "", f"Every valid day in the selected months reconciled to the cent. The optimizer considered {candidate_count:,} candidates and matched {assignment_count:,} workbook terms.",
        "", "## Assumptions", "",
        "- Only the requested month columns and day rows are included. Summary rows and other months are excluded.",
        "- Workbook literals and plain sum terms use decimal arithmetic and half-up cent rounding. Signs and term order are preserved.",
        "- Bank transaction dates take precedence over posting dates. The match window is three days on either side.",
        "- Exact SEK debits match to the cent. Comparisons involving foreign original amounts allow up to 5% variation. Statement SEK amounts take precedence over the historical Frankfurter quote. Currencies outside the ECB-based feed use the extended Frankfurter feed.",
        "- Original amounts use the purchase principal when the statement identifies it. Wise account debits already include any embedded fee. Revolut’s separately recorded fee does not become an extra workbook entry.",
        "- A shared match allocates half of the original bank amount, rounded to the app’s precision. Same-currency sums use the combined original amount. Mixed or unsupported currencies stay in SEK.",
        "- Global matching ranks direct matches above combinations and shared expenses. A competing near-optimal assignment, a combination, or a shared expense requires review.",
        "- Descriptions use locally recognized merchants or spending purposes. Ambiguous names, account references, and raw memo text are left out.",
        "- Statement references identify a source in filename sort order and the physical CSV line where the record ends. Splitwise ledger entries are excluded from matching and appear in the bank review file.",
        "", "## Bank rows excluded or without an FX quote", "",
        "| Reason | Rows |", "|---|---:|",
    ]
    for reason, count in sorted(ignored.items()):
        lines.append(f"| {reason} | {count} |")
    lines += [
        f"| Historical SEK quote unavailable | {missing} |",
        "", "Individual excluded rows and unused debits are in `unmatched_bank_transactions.csv`.",
        f"{no_labels} matched terms lacked a safe merchant or purpose label and retained the description `unmatched`.",
        "", "## Low-confidence matches", "",
        "| Date | Workbook term | SEK | Type | Description | Statement rows | Max lag | Difference | Review reason |",
        "|---|---|---:|---|---|---|---:|---:|---|",
    ]
    for term, entry, match, rows, reason in review:
        lines.append(
            f"| {term.day.isoformat()} | {term.source} | {entry['amount_sek']} | {match.kind} | {entry['description']} "
            f"| {', '.join(row.ref for row in rows)} | {match.lag} days | {100 * match.relative_error:.1f}% | {reason} |"
        )
    if not review:
        lines.append("| — | — | — | — | — | — | — | — | No low-confidence matches |")
    lines += ["", "Terms without a bank match are in `unmatched_excel_terms.csv`.", ""]
    return "\n".join(lines)


def run(args):
    terms, expected_day = read_sheet(args.workbook, args.year, args.first_month, args.last_month)
    first, last = min(expected_day), max(expected_day)
    start, end = first - timedelta(days=3), last + timedelta(days=3)
    transactions = parse_statements(args.statements, args.mappings, start, end)
    historical_rates(transactions, start, end, args.cache)
    selected, ambiguous, candidates = assign(terms, transactions)

    imported, unmatched, review = [], [], []
    expected_month, actual_month = Counter(), Counter()
    actual_day, statistics = Counter(), defaultdict(Counter)
    used_rows = set()
    no_labels = 0
    for day, expected in expected_day.items():
        expected_month[day.strftime("%Y-%m")] += expected
    for index, term in enumerate(terms):
        match = selected.get(index)
        entry, confidence = export_entry(term, match, index in ambiguous, transactions)
        imported.append(entry)
        parsed = cents(Decimal(entry["amount_sek"]))
        actual_day[date.fromisoformat(entry["date"])] += parsed
        month = entry["date"][:7]
        actual_month[month] += parsed
        statistics[month][match.kind if match else "none"] += 1
        if not match:
            unmatched.append({key: entry[key] for key in ("date", "amount_sek", "description", "note")})
            continue
        used_rows.update(match.transactions)
        no_labels += entry["description"] == "unmatched"
        if confidence == "low":
            reason = "Competing global assignment" if index in ambiguous else "Review matched amounts"
            review.append((term, entry, match, [transactions[row] for row in match.transactions], reason))

    if len(imported) != len(terms) or len(used_rows) != sum(len(item.transactions) for item in selected.values()):
        raise RuntimeError("Workbook term counts or bank-row uniqueness check failed")
    if any(actual_day[day] != expected for day, expected in expected_day.items()) or actual_day.keys() - expected_day.keys():
        raise RuntimeError("Daily reconciliation differs from the workbook")
    if actual_month != expected_month:
        raise RuntimeError("Monthly reconciliation differs from the workbook")

    bank_rows = []
    for index, row in enumerate(transactions):
        if index in used_rows:
            continue
        bank_rows.append({
            "reference": row.ref, "account": row.account, "date": row.day.isoformat(),
            "amount": decimal_text(row.amount), "currency": row.currency, "sign": row.sign,
            "sek_amount": "" if row.sek_cents is None else sek(row.sek_cents),
            "merchant_or_purpose": row.label,
            "reason": row.ignored or ("Historical SEK quote unavailable" if row.rate_missing else "Unused debit"),
        })
    if len(used_rows) + len(bank_rows) != len(transactions):
        raise RuntimeError("Statement row partition check failed")

    args.out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.out) as temp:
        target = Path(temp)
        csv_file(target / "import.csv", ENTRY_FIELDS, imported)
        csv_file(target / "unmatched_excel_terms.csv", ("date", "amount_sek", "description", "note"), unmatched)
        csv_file(target / "unmatched_bank_transactions.csv",
                 ("reference", "account", "date", "amount", "currency", "sign", "sek_amount", "merchant_or_purpose", "reason"),
                 bank_rows)
        (target / "report.md").write_text(
            report_text(expected_month, actual_month, statistics, transactions, review, len(selected), candidates, no_labels),
            encoding="utf-8",
        )
        for path in target.iterdir():
            path.replace(args.out / path.name)
    print(f"{len(terms)} entries. {len(selected)} matched. {len(unmatched)} unmatched. "
          f"{len(review)} low-confidence. {len(transactions)} statement rows. "
          f"{len(expected_day)} dates and {len(expected_month)} months reconciled. "
          f"{sum(row.rate_missing for row in transactions)} missing SEK quotes.")


def main():
    parser = ArgumentParser(description=__doc__)
    default_book = REPO / "data/money_spend.xlsx"
    if not default_book.exists():
        default_book = REPO / "data/money spend.xlsx"
    parser.add_argument("--workbook", type=Path, default=default_book)
    parser.add_argument("--statements", type=Path, default=REPO / "data/statements")
    parser.add_argument("--mappings", type=Path, default=HERE / "mappings")
    parser.add_argument("--out", type=Path, default=REPO / "data/out")
    parser.add_argument("--cache", type=Path, default=REPO / "data/.fx-cache")
    parser.add_argument("--year", type=int, default=2026)
    parser.add_argument("--first-month", type=int, choices=range(1, 13), default=5)
    parser.add_argument("--last-month", type=int, choices=range(1, 13), default=11)
    args = parser.parse_args()
    if args.first_month > args.last_month:
        parser.error("first month must be no later than last month")
    os.umask(0o077)
    try:
        run(args)
    except (OSError, KeyError) as error:
        # Filesystem and lookup exceptions often include filenames or raw cells.
        sys.exit(f"Reconciliation failed during input/output ({type(error).__name__})")
    except (ValueError, RuntimeError) as error:
        sys.exit(f"Reconciliation failed: {error}")


if __name__ == "__main__":
    main()
