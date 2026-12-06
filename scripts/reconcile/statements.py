"""Decode known bank layouts and keep source data inside the local process."""
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timedelta, date
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen
import csv
import json
import re

from descriptions import labels, normalized
from workbook import cents


@dataclass
class Transaction:
    ref: str
    account: str
    day: date
    amount: Decimal
    currency: str
    booked: Decimal
    booked_currency: str
    sign: str
    label: str
    context: str
    transfer: bool
    ignored: str
    sek_cents: int | None = None
    rate_missing: bool = False


FX_BASE = "https://api.frankfurter.dev/v1/"
CURRENCY = re.compile(r"[A-Z]{3}")
IGNORE = (
    (r"\b(?:salary|lon(?:eutbetalning)?|payroll|gaji|monthly salary)\b", "Salary or income"),
    (r"\b(?:splitwise|expense settlement|settle(?:ment)? up)\b", "Splitwise settlement"),
    (r"\b(?:refund|aterbetalning|chargeback|returned payment|reversal)\b", "Refund or reversal"),
    (r"\b(?:investments?|fund purchase|fondkop|fondorder|brokerage|avanza|nordnet|wealthsimple|bareksa|bibit|reksadana|stock purchase|securities)\b", "Investment or fund purchase"),
    (r"\b(?:rent|hyra|hyran|bostadshyra|kontrakan|sewa rumah)\b", "Rent"),
    (r"\b(?:own account|own accounts|internal (?:transfer|payment)|egen overforing|eget konto|egna konton|between accounts|rekening sendiri|tabungan sendiri|savings vault|cashback|lonkonto|sparkonto)\b", "Internal transfer or saving"),
)
TRANSFER = re.compile(r"\b(?:transfer|overforing|swish|p2p|bank payment|peer to peer|sending money|money sent|pindah buku)\b")
CARD_TYPES = {"card", "card payment"}


def read_layout(path, configs, source):
    matches = []
    for config in configs:
        selector = config["selector"]
        if selector.get("filename_pattern") and not re.search(selector["filename_pattern"], path.name):
            continue
        try:
            with path.open(encoding=config["encoding"], newline="") as stream:
                reader = csv.reader(stream, delimiter=config["delimiter"])
                for _ in range(selector["header_row"]):
                    next(reader, None)
                header = next(reader, [])
        except UnicodeError:
            continue
        names = [name.strip().lstrip("\ufeff") for name in header]
        if set(selector["required_headers"]) <= set(names):
            matches.append((config, names))
    if len(matches) != 1:
        raise ValueError(f"{source}: {len(matches)} statement mappings matched (expected one)")
    return matches[0]


def decimal(value, config):
    text = value.strip()
    if config["grouping_separator"]:
        text = text.replace(config["grouping_separator"], "")
    if config["decimal_separator"] != ".":
        text = text.replace(config["decimal_separator"], ".")
    if not re.fullmatch(r"[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)", text):
        raise ValueError("invalid statement decimal")
    return Decimal(text)


def ignore_reason(config, get, signed, context):
    for rule in config["ignore"]:
        current = get(rule["field"]).casefold() if "field" in rule else ""
        if (rule.get("always") or ("equals" in rule and current == rule["equals"].casefold())
                or ("unless_equals" in rule and current != rule["unless_equals"].casefold())
                or ("starts_with" in rule and current.startswith(rule["starts_with"].casefold()))):
            return rule["reason"]
    for pattern, reason in IGNORE:
        if re.search(pattern, context):
            return reason
    if signed > 0:
        return "Credit or incoming payment"
    if signed == 0:
        return "Zero-value record"
    return ""


def parse_statements(directory, mapping_dir, range_start, range_end):
    configs = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(mapping_dir.glob("*.json"))]
    files = sorted(path for path in directory.iterdir() if path.is_file() and path.suffix.casefold() == ".csv")
    if not files:
        raise ValueError("No statement CSVs found")
    transactions = []
    for index, path in enumerate(files, 1):
        source = f"S{index:02}"
        config, names = read_layout(path, configs, source)
        account = f"{config['bank']} ({source})"
        with path.open(encoding=config["encoding"], newline="") as stream:
            reader = csv.reader(stream, delimiter=config["delimiter"])
            for _ in range(config["selector"]["header_row"] + 1):
                next(reader, None)
            for record in reader:
                if not any(value.strip() for value in record):
                    continue
                ref = f"{source}:{reader.line_num}"
                fields = dict(zip(names, record))
                def get(role):
                    return fields.get(config["fields"].get(role), "").strip()

                try:
                    when = datetime.strptime(get("date"), config["date_format"]).date()
                    booked = decimal(get("amount"), config)
                    currency = get("currency").upper()
                    if not CURRENCY.fullmatch(currency):
                        raise ValueError("missing or invalid currency")
                    sign = (booked * -config["debit_sign"] if config["debit_sign"] else Decimal(0))
                    kind = normalized(get("type"))
                    context = normalized(" ".join((get("merchant"), get("description"), get("category"), get("type"))))
                    merchant = labels(get("merchant"))
                    label = next(iter(merchant or labels(get("description"), get("category"))), "")
                    ignored = ignore_reason(config, get, sign, context)
                    if when < range_start or when > range_end:
                        ignored = "Outside reconciliation window" + (f" · {ignored}" if ignored else "")
                    original, original_currency = abs(booked), currency
                    exchange_to = get("exchange_currency").upper()
                    exchange_from = get("exchange_from_currency").upper()
                    if (kind in CARD_TYPES and exchange_from == currency and exchange_to != currency
                            and CURRENCY.fullmatch(exchange_to) and get("exchange_amount")):
                        exchanged = abs(decimal(get("exchange_amount"), config))
                        if exchanged:
                            original, original_currency = exchanged, exchange_to
                    if not ignored and original_currency == currency and config.get("original_amount_pattern"):
                        purchase = re.match(config["original_amount_pattern"], get("description"))
                        if purchase:
                            original_config = {
                                "decimal_separator": config["original_amount_decimal_separator"],
                                "grouping_separator": config["original_amount_grouping_separator"],
                            }
                            original, original_currency = decimal(purchase[1], original_config), purchase[2]
                    transactions.append(Transaction(
                        ref, account, when, original, original_currency, abs(booked), currency,
                        "debit" if sign < 0 else "credit" if sign > 0 else "none",
                        label, context, bool(TRANSFER.search(context)), ignored,
                    ))
                except (ArithmeticError, ValueError):
                    raise ValueError(f"{ref} ({config['id']}): invalid date, amount or currency") from None

    # Only flag paired transfers if both bank rows have transfer evidence and
    # a unique opposite amount in a distinct statement account.
    credits = {}
    for row in transactions:
        if row.sign == "credit" and row.transfer:
            credits.setdefault((row.booked, row.booked_currency), []).append(row)
    for row in transactions:
        if row.ignored or not row.transfer:
            continue
        opposite = [item for item in credits.get((row.booked, row.booked_currency), ())
                    if item.account != row.account and abs((item.day - row.day).days) <= 3]
        if len(opposite) == 1:
            row.ignored = "Probable transfer between statement accounts"
            opposite[0].ignored = "Probable transfer between statement accounts"
    return transactions


def historical_rates(transactions, first_day, last_day, cache_dir):
    """Fetch complete public date ranges. Never send transaction text or amounts."""
    needed = {row.booked_currency for row in transactions
              if not row.ignored and row.currency != "SEK" and row.booked_currency != "SEK"}
    needed |= {"PLN", "IDR", "USD", "EUR"}
    query_start = first_day - timedelta(days=10)
    path = cache_dir / f"frankfurter-{query_start.isoformat()}-{last_day.isoformat()}.json"
    try:
        table = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        table = {}

    def fetch(currency):
        period = {"from": query_start.isoformat(), "to": last_day.isoformat()}
        urls = [
            f"{FX_BASE}{period['from']}..{period['to']}?"
            + urlencode({"base": currency, "symbols": "SEK"}),
            "https://api.frankfurter.dev/v2/rates?"
            + urlencode({**period, "base": currency, "quotes": "SEK"}),
        ]
        for url in urls:
            try:
                with urlopen(url, timeout=12) as result:
                    payload = json.load(result, parse_float=str)
                quote_rows = ((row["date"], row["rate"]) for row in payload) if isinstance(payload, list) else (
                    (day, value["SEK"]) for day, value in payload["rates"].items()
                )
                rates = {date.fromisoformat(day).isoformat(): str(Decimal(value))
                         for day, value in quote_rows if Decimal(value) > 0}
                if rates:
                    return currency, rates
            except (OSError, ValueError, ArithmeticError, KeyError):
                continue
        return currency, {}

    missing = needed - table.keys()
    if missing:
        with ThreadPoolExecutor(max_workers=5) as pool:
            for currency, series in pool.map(fetch, sorted(missing)):
                if series:
                    table[currency] = series
        if table and set(table) & missing:
            cache_dir.mkdir(parents=True, exist_ok=True)
            temp = path.with_suffix(".tmp")
            temp.write_text(json.dumps(table, sort_keys=True), encoding="utf-8")
            temp.replace(path)

    dates = {currency: sorted(values) for currency, values in table.items()}
    for row in transactions:
        if row.booked_currency == "SEK":
            row.sek_cents = cents(row.booked)
        elif row.currency == "SEK":
            row.sek_cents = cents(row.amount)
        elif not row.ignored:
            keys = dates.get(row.booked_currency, [])
            position = bisect_right(keys, row.day.isoformat())
            if position:
                rate = Decimal(table[row.booked_currency][keys[position - 1]])
                row.sek_cents = cents(row.booked * rate)
            else:
                row.rate_missing = True
