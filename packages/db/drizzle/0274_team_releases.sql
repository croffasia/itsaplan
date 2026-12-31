CREATE TABLE "release_change" (
	"id" serial PRIMARY KEY NOT NULL,
	"release_id" integer NOT NULL,
	"issue_id" integer NOT NULL,
	"action" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"actor_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "release_change_action_check" CHECK ("release_change"."action" IN ('add','remove'))
);
--> statement-breakpoint
CREATE TABLE "release_issue" (
	"release_id" integer NOT NULL,
	"issue_id" integer NOT NULL,
	"components" text[] DEFAULT '{}' NOT NULL,
	CONSTRAINT "release_issue_release_id_issue_id_pk" PRIMARY KEY("release_id","issue_id")
);
--> statement-breakpoint
CREATE TABLE "release_step" (
	"id" serial PRIMARY KEY NOT NULL,
	"release_id" integer NOT NULL,
	"title" text NOT NULL,
	"owner_user_id" text,
	"due_date" date,
	"required_before" text,
	"done" boolean DEFAULT false NOT NULL,
	CONSTRAINT "release_step_stage_check" CHECK ("release_step"."required_before" IN ('qa','ready','rolling_out','released'))
);
--> statement-breakpoint
CREATE TABLE "team_release" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"name" text NOT NULL,
	"target_date" date,
	"lead_user_id" text,
	"stage" text DEFAULT 'planning' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_release_stage_check" CHECK ("team_release"."stage" IN ('planning','qa','ready','rolling_out','released'))
);
--> statement-breakpoint
ALTER TABLE "release_change" ADD CONSTRAINT "release_change_release_id_team_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."team_release"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_change" ADD CONSTRAINT "release_change_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_change" ADD CONSTRAINT "release_change_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_issue" ADD CONSTRAINT "release_issue_release_id_team_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."team_release"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_issue" ADD CONSTRAINT "release_issue_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_step" ADD CONSTRAINT "release_step_release_id_team_release_id_fk" FOREIGN KEY ("release_id") REFERENCES "public"."team_release"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "release_step" ADD CONSTRAINT "release_step_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_release" ADD CONSTRAINT "team_release_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_release" ADD CONSTRAINT "team_release_lead_user_id_user_id_fk" FOREIGN KEY ("lead_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "release_change_release_idx" ON "release_change" USING btree ("release_id","id");--> statement-breakpoint
CREATE INDEX "release_change_issue_idx" ON "release_change" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "release_issue_issue_idx" ON "release_issue" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "release_step_release_idx" ON "release_step" USING btree ("release_id","id");--> statement-breakpoint
CREATE INDEX "team_release_team_idx" ON "team_release" USING btree ("team_id","id");--> statement-breakpoint
-- Each edit, including a checklist or scope change, advances the release version.
CREATE FUNCTION rev_team_release() RETURNS trigger AS $$
DECLARE owner_id integer := COALESCE(NEW.team_id, OLD.team_id);
BEGIN
  IF EXISTS (SELECT 1 FROM team WHERE id = owner_id) THEN
    PERFORM bump_rev('releases:' || owner_id, NULL);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER team_release_rev AFTER INSERT OR UPDATE OR DELETE ON team_release
  FOR EACH ROW EXECUTE FUNCTION rev_team_release();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION rev_team_documents_cleanup() RETURNS trigger AS $$
BEGIN
  DELETE FROM revision
  WHERE scope IN ('team-documents:' || OLD.id, 'team-approvals:' || OLD.id, 'releases:' || OLD.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
