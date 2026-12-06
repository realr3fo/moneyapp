"""Read the spending sheet without evaluating spreadsheet code."""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
import calendar
import re

from openpyxl import load_workbook

CENT = Decimal("0.01")
NUMBER = r"(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)"
PLAIN_SUM = re.compile(rf"[+-]?{NUMBER}(?:[+-]{NUMBER})*")
TERM_NUMBER = re.compile(rf"[+-]?{NUMBER}")


def cents(value):
    return int(value.quantize(CENT, rounding=ROUND_HALF_UP) * 100)


def sek(value):
    return f"{Decimal(value) / 100:.2f}"


@dataclass(frozen=True)
class Term:
    day: date
    cell: str
    number: int
    sek_cents: int
    comment: str

    @property
    def source(self):
        return f"Sheet1!{self.cell} term {self.number}"


def terms_at(cell):
    if cell.value is None:
        return []
    if cell.data_type == "f":
        formula = re.sub(r"\s+", "", cell.value[1:])
        if not PLAIN_SUM.fullmatch(formula):
            raise ValueError(f"{cell.coordinate}: unsupported spending formula")
        return [Decimal(part) for part in TERM_NUMBER.findall(formula)]
    if isinstance(cell.value, (int, float)) and not isinstance(cell.value, bool):
        return [Decimal(str(cell.value))]
    raise ValueError(f"{cell.coordinate}: expected a number, a plain sum, or a blank")


def read_sheet(path, year, first_month, last_month):
    book = load_workbook(path, data_only=False, read_only=False, keep_links=False)
    try:
        sheet = book["Sheet1"]
        columns = {}
        for cell in sheet[1]:
            label = str(cell.value or "").strip().casefold()
            for month in range(first_month, last_month + 1):
                if label == calendar.month_name[month].casefold():
                    if month in columns:
                        raise ValueError("The workbook has a duplicate selected month")
                    columns[month] = cell.column
        if set(columns) != set(range(first_month, last_month + 1)):
            raise ValueError("A selected month header is missing from row 1")

        result, daily = [], {}
        for month, column in sorted(columns.items()):
            for day in range(1, 32):
                row = day + 1
                day_label = sheet.cell(row, 1).value
                if day_label != day and str(day_label).strip() != str(day):
                    raise ValueError(f"Row {row}: unexpected day label")
                cell = sheet.cell(row, column)
                values = terms_at(cell)
                if day > calendar.monthrange(year, month)[1]:
                    if any(values):
                        raise ValueError(f"{cell.coordinate}: spending on a nonexistent day")
                    continue
                when = date(year, month, day)
                daily[when] = cents(sum(values, Decimal(0)))
                rounded = [cents(value) for value in values]
                if any(value and not amount for value, amount in zip(values, rounded)):
                    raise ValueError(f"{cell.coordinate}: nonzero term rounds to zero cents")
                if sum(rounded) != daily[when]:
                    raise ValueError(f"{cell.coordinate}: term rounding changes the sheet total")
                comment = cell.comment.text if cell.comment else ""
                result.extend(Term(when, cell.coordinate, number, value, comment)
                              for number, value in enumerate(rounded, 1) if value)
        return result, daily
    finally:
        book.close()
