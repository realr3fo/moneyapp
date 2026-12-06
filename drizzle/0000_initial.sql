CREATE TABLE IF NOT EXISTS import_batches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), filename text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now(), entry_count integer NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS fx_rates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), date date NOT NULL, currency varchar(3) NOT NULL, rate numeric(18,10) NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT fx_rates_date_currency_key UNIQUE(date,currency));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS monthly_figures (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), month date NOT NULL, rent numeric(18,2) NOT NULL DEFAULT 8750, investments numeric(18,2) NOT NULL DEFAULT 0, income numeric(18,2) NOT NULL DEFAULT 0, splitwise numeric(18,2) NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT monthly_figures_month_key UNIQUE(month));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), date date NOT NULL, amount numeric(18,4) NOT NULL, currency varchar(3) NOT NULL DEFAULT 'SEK', description text NOT NULL, amount_sek numeric(18,4) NOT NULL, fx_rate numeric(18,10) NOT NULL, fx_rate_date date, rate_status varchar(12) NOT NULL DEFAULT 'ready', note text, import_batch_id uuid REFERENCES import_batches(id), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS entries_date_idx ON entries(date);
