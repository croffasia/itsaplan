ALTER TABLE "issue" ADD COLUMN "created_by_user_id" text;--> statement-breakpoint
ALTER TABLE "issue" ADD CONSTRAINT "issue_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- An issue made before this column records its author only in its 'created' history entry.
UPDATE "issue" i SET "created_by_user_id" = a."actor_user_id"
FROM (SELECT DISTINCT ON ("issue_id") "issue_id", "actor_user_id" FROM "issue_activity"
      WHERE "action" = 'created' AND "issue_id" IS NOT NULL ORDER BY "issue_id", "id") a
WHERE a."issue_id" = i."id" AND a."actor_user_id" IS NOT NULL;
