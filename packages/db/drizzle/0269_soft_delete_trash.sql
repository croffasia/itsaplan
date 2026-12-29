DROP INDEX "issue_project_active_idx";--> statement-breakpoint
ALTER TABLE "issue" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issue" ADD COLUMN "deleted_by_user_id" text;--> statement-breakpoint
ALTER TABLE "issue" ADD COLUMN "deleted_by_parent_id" integer;--> statement-breakpoint
ALTER TABLE "issue_activity" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issue_activity" ADD COLUMN "deleted_by_user_id" text;--> statement-breakpoint
ALTER TABLE "issue_activity" ADD COLUMN "deleted_with" text;--> statement-breakpoint
ALTER TABLE "issue_attachment" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "issue_attachment" ADD COLUMN "deleted_by_user_id" text;--> statement-breakpoint
ALTER TABLE "issue_attachment" ADD COLUMN "deleted_with_parent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issue" ADD CONSTRAINT "issue_deleted_by_user_id_user_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue" ADD CONSTRAINT "issue_deleted_by_parent_id_issue_id_fk" FOREIGN KEY ("deleted_by_parent_id") REFERENCES "public"."issue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_activity" ADD CONSTRAINT "issue_activity_deleted_by_user_id_user_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_attachment" ADD CONSTRAINT "issue_attachment_deleted_by_user_id_user_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issue_project_deleted_idx" ON "issue" USING btree ("project_id","deleted_at") WHERE "issue"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "issue_deleted_by_parent_idx" ON "issue" USING btree ("deleted_by_parent_id") WHERE "issue"."deleted_by_parent_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "issue_activity_deleted_idx" ON "issue_activity" USING btree ("issue_id","deleted_at") WHERE "issue_activity"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "issue_attachment_deleted_idx" ON "issue_attachment" USING btree ("issue_id","deleted_at") WHERE "issue_attachment"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "issue_project_active_idx" ON "issue" USING btree ("project_id","column_id") WHERE "issue"."archived_at" IS NULL AND "issue"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "issue_activity" ADD CONSTRAINT "issue_activity_deleted_with_check" CHECK ("issue_activity"."deleted_with" IS NULL OR "issue_activity"."deleted_with" IN ('issue', 'comment'));