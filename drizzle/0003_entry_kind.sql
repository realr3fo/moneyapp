CREATE TYPE entry_kind AS ENUM ('expense', 'income');
--> statement-breakpoint
ALTER TABLE entries ADD COLUMN kind entry_kind NOT NULL DEFAULT 'expense';
