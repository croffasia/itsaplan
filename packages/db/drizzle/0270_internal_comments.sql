CREATE TABLE "internal_comment" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"issue_id" integer NOT NULL,
	"author_id" text,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "internal_comment" ADD CONSTRAINT "internal_comment_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_comment" ADD CONSTRAINT "internal_comment_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "internal_comment" ADD CONSTRAINT "internal_comment_author_id_user_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "internal_comment_issue_idx" ON "internal_comment" USING btree ("issue_id","project_id","id");--> statement-breakpoint
UPDATE team_role
SET permissions = jsonb_set(permissions, '{internal_comments}', '{"read":true,"create":true}'::jsonb)
WHERE team_id IS NULL AND is_default
  AND permissions @> '{"work_items":{"read":true,"edit":true}}'::jsonb
  AND NOT permissions ? 'internal_comments';
--> statement-breakpoint
CREATE FUNCTION rev_internal_comment() RETURNS trigger AS $$
DECLARE
  pid integer := COALESCE(NEW.project_id, OLD.project_id);
BEGIN
  IF EXISTS (SELECT 1 FROM project WHERE id = pid) THEN
    PERFORM bump_rev('internalComments:' || pid, pid);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER internal_comment_rev AFTER INSERT OR UPDATE OR DELETE ON internal_comment
  FOR EACH ROW EXECUTE FUNCTION rev_internal_comment();
