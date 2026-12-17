ALTER TABLE "workspace" ADD COLUMN "inherited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- A workspace the instance owner (the first god, as releaseWorkspaces picks) came to own
-- after it was made passed to them from a deleted account; one they made themselves has its
-- owner row from the moment it was made.
UPDATE "workspace" SET "inherited" = true
FROM "workspace_manager"
WHERE "workspace_manager"."workspace_id" = "workspace"."id"
  AND "workspace_manager"."role" = 'owner'
  AND "workspace_manager"."user_id" = (
    SELECT "id" FROM "user" WHERE "role" = 'god' ORDER BY "created_at" LIMIT 1
  )
  AND "workspace_manager"."created_at" > "workspace"."created_at" + interval '1 minute';
