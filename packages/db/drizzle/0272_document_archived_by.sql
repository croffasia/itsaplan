ALTER TABLE "project_document" ADD COLUMN "archived_by_user_id" text;--> statement-breakpoint
ALTER TABLE "project_document" ADD CONSTRAINT "project_document_archived_by_user_id_user_id_fk" FOREIGN KEY ("archived_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Before this column the archive list named the last writer of an archived page, so that is the
-- best guess for the pages archived already. The backfill adds no page history and no version.
SELECT set_config('app.document_rebalance', 'true', true);--> statement-breakpoint
UPDATE "project_document" SET "archived_by_user_id" = "updated_by_user_id" WHERE "archived_at" IS NOT NULL;--> statement-breakpoint
SELECT set_config('app.document_rebalance', 'false', true);