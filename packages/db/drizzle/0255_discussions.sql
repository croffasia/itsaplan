CREATE TABLE "document_watcher" (
	"document_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"subscribed" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_watcher_document_id_user_id_pk" PRIMARY KEY("document_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "initiative_watcher" (
	"initiative_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"subscribed" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "initiative_watcher_initiative_id_user_id_pk" PRIMARY KEY("initiative_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "notification" DROP CONSTRAINT "notification_target_check";--> statement-breakpoint
ALTER TABLE "notification" DROP CONSTRAINT "notification_project_check";--> statement-breakpoint
ALTER TABLE "agent_run" ADD COLUMN "initiative_id" integer;--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "initiative_id" integer;--> statement-breakpoint
ALTER TABLE "document_watcher" ADD CONSTRAINT "document_watcher_document_id_project_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."project_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_watcher" ADD CONSTRAINT "document_watcher_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "initiative_watcher" ADD CONSTRAINT "initiative_watcher_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "initiative_watcher" ADD CONSTRAINT "initiative_watcher_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_watcher_user_idx" ON "document_watcher" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "initiative_watcher_user_idx" ON "initiative_watcher" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "agent_run" ADD CONSTRAINT "agent_run_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_run_initiative_idx" ON "agent_run" USING btree ("initiative_id") WHERE "agent_run"."initiative_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "notification_initiative_idx" ON "notification" USING btree ("initiative_id") WHERE "notification"."initiative_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_target_check" CHECK (num_nonnulls("notification"."issue_id", "notification"."document_id", "notification"."initiative_id", "notification"."join_request_id") = 1);--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_project_check" CHECK ("notification"."project_id" IS NOT NULL OR "notification"."document_id" IS NOT NULL OR "notification"."initiative_id" IS NOT NULL OR "notification"."join_request_id" IS NOT NULL);--> statement-breakpoint
-- A reaction reaches its issue or initiative through the comment it is on. When the comment
-- is deleted with its reactions, the comment's own trigger moves the scopes. A reaction on an
-- issue comment also moves the issue's initiative, whose discussion shows the comment.
CREATE OR REPLACE FUNCTION rev_activity_reaction() RETURNS trigger AS $$
DECLARE
  r record;
  p integer;
  i integer;
BEGIN
  SELECT a.issue_id, a.initiative_id INTO r
  FROM issue_activity a
  WHERE a.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.activity_id ELSE NEW.activity_id END;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.issue_id IS NOT NULL THEN
    SELECT project_id, initiative_id INTO p, i FROM issue WHERE id = r.issue_id;
    IF p IS NULL THEN RETURN NULL; END IF;
    PERFORM bump_rev('issue:' || r.issue_id, p);
    IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, NULL); END IF;
  ELSE
    PERFORM bump_rev('initiative:' || r.initiative_id, NULL);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE INDEX "issue_activity_initiative_move_idx" ON "issue_activity" USING btree ("created_at") WHERE "issue_activity"."action" = 'initiative';
--> statement-breakpoint
CREATE TABLE "document_comment_reaction" (
	"comment_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_comment_reaction_comment_id_user_id_emoji_pk" PRIMARY KEY("comment_id","user_id","emoji")
);
--> statement-breakpoint
ALTER TABLE "document_comment_reaction" ADD CONSTRAINT "document_comment_reaction_comment_id_document_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."document_comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_comment_reaction" ADD CONSTRAINT "document_comment_reaction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_comment_reaction_user_idx" ON "document_comment_reaction" USING btree ("user_id");--> statement-breakpoint
-- A reaction reaches its page through the comment it is on. When the comment is deleted with its
-- reactions, the comment's own trigger moves the scope.
CREATE FUNCTION rev_document_comment_reaction() RETURNS trigger AS $$
DECLARE
  page record;
BEGIN
  SELECT d."project_id", d."team_id", d."workspace_id" INTO page
  FROM "document_comment" c
  JOIN "project_document" d ON d."id" = c."document_id"
  WHERE c."id" = CASE WHEN TG_OP = 'DELETE' THEN OLD."comment_id" ELSE NEW."comment_id" END;
  IF FOUND THEN
    PERFORM bump_document_rev(page."project_id", page."team_id", page."workspace_id");
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER document_comment_reaction_rev AFTER INSERT OR DELETE ON document_comment_reaction
FOR EACH ROW EXECUTE FUNCTION rev_document_comment_reaction();
--> statement-breakpoint
ALTER TABLE "user_preference" ADD COLUMN "discussion_preview_open" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
CREATE TABLE "document_visit" (
	"document_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"version" integer NOT NULL,
	"visited_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_visit_document_id_user_id_pk" PRIMARY KEY("document_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "document_visit" ADD CONSTRAINT "document_visit_document_id_project_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."project_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_visit" ADD CONSTRAINT "document_visit_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
