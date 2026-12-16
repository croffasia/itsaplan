-- A page of a team or of the workspace belongs to no project, so a notification about one has no
-- project. Every notification names its workspace, which a page's notification is listed under.
ALTER TABLE "notification" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "workspace_id" integer;--> statement-breakpoint

-- The backfill changes nothing a client shows, and firing the trigger per row would bump every
-- inbox of the instance.
ALTER TABLE "notification" DISABLE TRIGGER "notification_rev";--> statement-breakpoint
UPDATE "notification" n SET "workspace_id" = t."workspace_id"
FROM "project" p JOIN "team" t ON t."id" = p."team_id"
WHERE p."id" = n."project_id";--> statement-breakpoint
ALTER TABLE "notification" ENABLE TRIGGER "notification_rev";--> statement-breakpoint

ALTER TABLE "notification" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_workspace_idx" ON "notification" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_project_check" CHECK ("notification"."project_id" IS NOT NULL OR "notification"."document_id" IS NOT NULL);--> statement-breakpoint

-- The inbox marker of a notification: its project's, or the workspace's for a page of a team or
-- of the workspace.
CREATE FUNCTION bump_inbox_rev(p_project_id integer, p_workspace_id integer, p_user_id text)
RETURNS void AS $$
BEGIN
  IF p_project_id IS NOT NULL THEN
    PERFORM bump_rev('inbox:' || p_project_id || ':' || p_user_id, p_project_id);
  ELSE
    PERFORM bump_rev('workspace-inbox:' || p_workspace_id || ':' || p_user_id, NULL);
  END IF;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A notification that moves with its page to another space leaves one inbox and joins another,
-- so both markers move: projects before the workspace, each kind in id order.
CREATE OR REPLACE FUNCTION rev_inbox() RETURNS trigger AS $$
DECLARE
  r notification%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    OLD.project_id IS DISTINCT FROM NEW.project_id OR OLD.workspace_id <> NEW.workspace_id
  ) THEN
    IF ARRAY[(OLD.project_id IS NULL)::integer, coalesce(OLD.project_id, OLD.workspace_id)]
       <= ARRAY[(NEW.project_id IS NULL)::integer, coalesce(NEW.project_id, NEW.workspace_id)] THEN
      PERFORM bump_inbox_rev(OLD.project_id, OLD.workspace_id, NEW.user_id);
      PERFORM bump_inbox_rev(NEW.project_id, NEW.workspace_id, NEW.user_id);
    ELSE
      PERFORM bump_inbox_rev(NEW.project_id, NEW.workspace_id, NEW.user_id);
      PERFORM bump_inbox_rev(OLD.project_id, OLD.workspace_id, NEW.user_id);
    END IF;
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  PERFORM bump_inbox_rev(r.project_id, r.workspace_id, r.user_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A deleted workspace takes its Docs marker and its inbox markers with it.
CREATE OR REPLACE FUNCTION rev_workspace_documents_cleanup() RETURNS trigger AS $$
BEGIN
  DELETE FROM revision
  WHERE scope = 'workspace-documents:' || OLD.id OR scope LIKE 'workspace-inbox:' || OLD.id || ':%';
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
