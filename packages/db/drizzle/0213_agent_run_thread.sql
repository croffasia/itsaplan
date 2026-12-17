ALTER TABLE "agent_run" ADD COLUMN "thread_id" text;--> statement-breakpoint
UPDATE "agent_run" SET "thread_id" = CASE
  WHEN "issue_id" IS NOT NULL THEN 'issue:' || "issue_id" || ':' || "agent_id"
  WHEN "document_id" IS NOT NULL THEN 'document:' || "document_id" || ':' || "agent_id"
  WHEN "schedule_id" IS NOT NULL THEN 'schedule:' || "schedule_id"
  ELSE 'run:' || "id"
END;--> statement-breakpoint
ALTER TABLE "agent_run" ALTER COLUMN "thread_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ADD COLUMN "continues_thread" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ADD COLUMN "session_id" text;--> statement-breakpoint
CREATE INDEX "agent_run_thread_idx" ON "agent_run" USING btree ("thread_id","agent_id");
