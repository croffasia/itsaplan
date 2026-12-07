CREATE INDEX "issue_activity_creation_idx" ON "issue_activity" USING btree ("created_at") WHERE "issue_activity"."action" = 'created';--> statement-breakpoint
CREATE INDEX "agent_run_project_created_idx" ON "agent_run" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "webhook_delivery_webhook_created_idx" ON "webhook_delivery" USING btree ("webhook_id","created_at");--> statement-breakpoint
DROP INDEX "agent_run_project_idx";--> statement-breakpoint
DROP INDEX "webhook_delivery_webhook_idx";
