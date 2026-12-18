ALTER TABLE "agent_trace" ADD COLUMN "requested_by_user_id" text;--> statement-breakpoint
-- The traces of runs that still exist take their person from the run.
UPDATE "agent_trace" t SET "requested_by_user_id" = r."requested_by_user_id"
  FROM "agent_run" r
 WHERE r."id" = t."run_id" AND r."requested_by_user_id" IS NOT NULL;
