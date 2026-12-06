# Reconcile a workbook with statements

From the moneyapp directory, use Python 3.10 or later and install the script dependencies in a local virtual environment.

```sh
python3 -m venv data/.reconcile-venv
data/.reconcile-venv/bin/python -m pip install -r scripts/reconcile/requirements.txt
data/.reconcile-venv/bin/python scripts/reconcile/reconcile.py
```

The defaults read `data/money_spend.xlsx` (or `data/money spend.xlsx`) and `data/statements/`. For a later run, pass `--year`, `--first-month` and `--last-month` as needed. The workbook must have English month headers on `Sheet1` and one row per calendar day. Define unfamiliar statement layouts in `scripts/reconcile/mappings/` using the existing config examples. Only CSVs with one matching layout are accepted.

The script reads workbook formulas with openpyxl and accepts numbers and plain addition or subtraction. It checks every day and month to the cent before writing four files to `data/out/`. The dated `import.csv` is intended for moneyapp’s **Import** preview. Review `report.md` and both review CSVs before confirming. Re-running the script replaces the derived files in place.

Historical FX uses public Frankfurter rate ranges and caches them under `data/.fx-cache/`. Only currencies and public date ranges are sent. The source files, generated files, caches, and local virtual environment stay under the git-ignored `data/` directory.
