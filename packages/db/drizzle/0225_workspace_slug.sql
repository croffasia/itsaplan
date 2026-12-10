ALTER TABLE "user_preference" ADD COLUMN "last_workspace_id" integer;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "slug" text;--> statement-breakpoint
-- Every workspace gets a slug made from its name the way slugStem makes one, or 'workspace'
-- when the name has no Latin letter. A slug that is invalid, reserved, or already a team's or
-- an earlier workspace's takes the workspace id as a suffix, then a counter, until it is
-- free. The stem is cut so the suffix fits in the 40 characters a slug may have.
DO $$
DECLARE
  w record;
  stem text;
  candidate text;
  suffix text;
  n integer;
BEGIN
  FOR w IN SELECT id, name FROM "workspace" ORDER BY id LOOP
    stem := rtrim(left(regexp_replace(regexp_replace(lower(w.name), '[^a-z0-9]+', '-', 'g'), '^[^a-z]+', ''), 36), '-');
    IF stem = '' THEN
      stem := 'workspace';
    END IF;
    candidate := stem;
    n := 0;
    WHILE candidate !~ '^[a-z][a-z0-9-]{0,38}[a-z0-9]$'
      OR candidate IN ('account', 'api', 'discord', 'docs', 'forgot-password', 'god', 'home',
        'invite', 'issue', 'login', 'media', 'oauth', 'project', 'protected-media', 'register',
        'reset-password', 'settings', 'share', 'slack', 'workspaces')
      OR EXISTS (SELECT 1 FROM "team" WHERE "team"."slug" = candidate)
      OR EXISTS (SELECT 1 FROM "workspace" WHERE "workspace"."slug" = candidate)
    LOOP
      n := n + 1;
      suffix := '-' || w.id || CASE WHEN n > 1 THEN '-' || n ELSE '' END;
      candidate := rtrim(left(stem, 40 - length(suffix)), '-') || suffix;
    END LOOP;
    UPDATE "workspace" SET "slug" = candidate WHERE id = w.id;
  END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "workspace" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
-- The web app keeps opening the workspace of the project each user was in last.
UPDATE "user_preference" SET "last_workspace_id" = "team"."workspace_id"
  FROM "project" JOIN "team" ON "team"."id" = "project"."team_id"
  WHERE "project"."id" = "user_preference"."last_project_id";--> statement-breakpoint
ALTER TABLE "user_preference" ADD CONSTRAINT "user_preference_last_workspace_id_workspace_id_fk" FOREIGN KEY ("last_workspace_id") REFERENCES "public"."workspace"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_slug_unique" UNIQUE("slug");
