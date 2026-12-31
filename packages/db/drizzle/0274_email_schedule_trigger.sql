ALTER TABLE "agent_run" DROP CONSTRAINT "agent_run_trigger_check";--> statement-breakpoint
ALTER TABLE "agent_schedule" DROP CONSTRAINT "agent_schedule_type_check";--> statement-breakpoint
ALTER TABLE "agent_run" ADD COLUMN "email_message_key" text;--> statement-breakpoint
ALTER TABLE "agent_schedule" ADD COLUMN "credential_id" integer;--> statement-breakpoint
ALTER TABLE "agent_schedule" ADD COLUMN "email_uid_validity" text;--> statement-breakpoint
ALTER TABLE "agent_schedule" ADD COLUMN "email_last_uid" bigint;--> statement-breakpoint
ALTER TABLE "agent_schedule" ADD COLUMN "email_next_check_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_schedule" ADD CONSTRAINT "agent_schedule_credential_id_integration_credential_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."integration_credential"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_run_schedule_email_uq" ON "agent_run" USING btree ("schedule_id","email_message_key") WHERE "agent_run"."email_message_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_schedule_email_due_idx" ON "agent_schedule" USING btree ("status","email_next_check_at") WHERE "agent_schedule"."type" = 'email';--> statement-breakpoint
CREATE INDEX "agent_schedule_credential_idx" ON "agent_schedule" USING btree ("credential_id") WHERE "agent_schedule"."credential_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ADD CONSTRAINT "agent_run_trigger_check" CHECK ("agent_run"."trigger" IN ('mention', 'delegation', 'field', 'schedule', 'manual', 'status', 'event', 'api', 'approval', 'email'));--> statement-breakpoint
ALTER TABLE "agent_schedule" ADD CONSTRAINT "agent_schedule_type_check" CHECK (("agent_schedule"."type" = 'cron' AND "agent_schedule"."cron" IS NOT NULL AND "agent_schedule"."next_run_at" IS NOT NULL AND "agent_schedule"."column_id" IS NULL AND "agent_schedule"."credential_id" IS NULL)
        OR ("agent_schedule"."type" = 'status' AND "agent_schedule"."column_id" IS NOT NULL AND "agent_schedule"."cron" IS NULL AND "agent_schedule"."next_run_at" IS NULL AND "agent_schedule"."credential_id" IS NULL)
        OR ("agent_schedule"."type" = 'email' AND "agent_schedule"."credential_id" IS NOT NULL AND "agent_schedule"."cron" IS NULL AND "agent_schedule"."next_run_at" IS NULL AND "agent_schedule"."column_id" IS NULL)
        OR ("agent_schedule"."type" NOT IN ('cron', 'status', 'email') AND "agent_schedule"."cron" IS NULL AND "agent_schedule"."next_run_at" IS NULL AND "agent_schedule"."column_id" IS NULL AND "agent_schedule"."credential_id" IS NULL));