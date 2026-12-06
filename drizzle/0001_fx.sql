ALTER TABLE entries ALTER COLUMN amount_sek DROP NOT NULL, ALTER COLUMN fx_rate DROP NOT NULL;
--> statement-breakpoint
UPDATE entries SET amount_sek = NULL, fx_rate = NULL, fx_rate_date = NULL WHERE rate_status = 'pending';
--> statement-breakpoint
ALTER TABLE fx_rates ADD COLUMN rate_date date;
--> statement-breakpoint
-- Cache rows from before effective dates were recorded must be fetched again.
DELETE FROM fx_rates WHERE rate_date IS NULL;
--> statement-breakpoint
ALTER TABLE fx_rates ALTER COLUMN rate_date SET NOT NULL;
