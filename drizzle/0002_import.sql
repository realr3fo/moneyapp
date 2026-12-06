ALTER TABLE import_batches ADD COLUMN fingerprint text;
--> statement-breakpoint
CREATE UNIQUE INDEX import_batches_fingerprint_key ON import_batches(fingerprint);
--> statement-breakpoint
ALTER TABLE monthly_figures ADD COLUMN import_created boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE import_figure_changes (
  id serial PRIMARY KEY,
  batch_id uuid NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  month date NOT NULL,
  field text NOT NULL CHECK (field IN ('rent','investments','income','splitwise')),
  previous_value numeric(18,2) NOT NULL
);
--> statement-breakpoint
CREATE INDEX import_figure_changes_month_field_idx ON import_figure_changes(month, field, id);
