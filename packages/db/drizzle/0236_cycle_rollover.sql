ALTER TABLE "cycle" ADD COLUMN "rolled_over_at" timestamp with time zone;--> statement-breakpoint

-- Cycles that had ended before the rollover existed keep their issues where they are.
UPDATE "cycle" SET "rolled_over_at" = now()
 WHERE "completed_at" IS NULL AND "end_date" < (now() AT TIME ZONE 'utc')::date;
