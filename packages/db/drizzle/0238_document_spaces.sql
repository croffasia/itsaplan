CREATE TABLE "document_space" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"team_id" integer,
	"editors" text DEFAULT 'everyone' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_space_editors_check" CHECK ("document_space"."editors" IN ('everyone', 'selected'))
);
--> statement-breakpoint
CREATE TABLE "document_space_editor" (
	"space_id" integer NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "document_space_editor_space_id_user_id_pk" PRIMARY KEY("space_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "project_document" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "project_document" ADD COLUMN "workspace_id" integer;--> statement-breakpoint
ALTER TABLE "project_document" ADD COLUMN "team_id" integer;--> statement-breakpoint
-- Every page so far is a project page: it takes the team and the workspace of its project.
-- The page history does not take a step for it.
SELECT set_config('app.document_rebalance', 'true', true);--> statement-breakpoint
UPDATE "project_document" d SET "team_id" = p."team_id", "workspace_id" = t."workspace_id"
  FROM "project" p JOIN "team" t ON t."id" = p."team_id"
  WHERE p."id" = d."project_id";--> statement-breakpoint
SELECT set_config('app.document_rebalance', 'false', true);--> statement-breakpoint
ALTER TABLE "project_document" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "document_space" ADD CONSTRAINT "document_space_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_space" ADD CONSTRAINT "document_space_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_space_editor" ADD CONSTRAINT "document_space_editor_space_id_document_space_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."document_space"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_space_editor" ADD CONSTRAINT "document_space_editor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_space_team_unique" ON "document_space" USING btree ("team_id") WHERE "document_space"."team_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "document_space_workspace_unique" ON "document_space" USING btree ("workspace_id") WHERE "document_space"."team_id" IS NULL;--> statement-breakpoint
CREATE INDEX "document_space_editor_user_idx" ON "document_space_editor" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "project_document" ADD CONSTRAINT "project_document_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_document" ADD CONSTRAINT "project_document_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_document_team_tree_idx" ON "project_document" USING btree ("team_id","parent_id","position","id") WHERE "project_document"."project_id" IS NULL;--> statement-breakpoint
CREATE INDEX "project_document_workspace_tree_idx" ON "project_document" USING btree ("workspace_id","parent_id","position","id") WHERE "project_document"."team_id" IS NULL;--> statement-breakpoint
ALTER TABLE "project_document" ADD CONSTRAINT "project_document_space_check" CHECK ("project_document"."project_id" IS NULL OR "project_document"."team_id" IS NOT NULL);--> statement-breakpoint

-- A page takes the team and the workspace of its project, and the workspace of its team.
CREATE FUNCTION project_document_fill_space() RETURNS trigger AS $$
BEGIN
  IF NEW."project_id" IS NOT NULL THEN
    SELECT p."team_id", t."workspace_id" INTO NEW."team_id", NEW."workspace_id"
      FROM "project" p JOIN "team" t ON t."id" = p."team_id"
      WHERE p."id" = NEW."project_id";
  ELSIF NEW."team_id" IS NOT NULL THEN
    SELECT t."workspace_id" INTO NEW."workspace_id" FROM "team" t WHERE t."id" = NEW."team_id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER project_document_fill_space
BEFORE INSERT OR UPDATE OF "project_id", "team_id", "workspace_id" ON "project_document"
FOR EACH ROW EXECUTE FUNCTION project_document_fill_space();
--> statement-breakpoint

-- The markers of a team's and of the workspace's Docs carry no project: who reads them depends on
-- the team and the workspace, which the API checks.
CREATE OR REPLACE FUNCTION bump_rev(p_scope text, p_project_id integer) RETURNS void AS $$
DECLARE
  owner_id integer := p_project_id;
BEGIN
  IF p_scope LIKE 'initiative:%' THEN
    PERFORM 1 FROM initiative WHERE id = substr(p_scope, 12)::integer;
    IF NOT FOUND THEN RETURN; END IF;
    owner_id := NULL;
  ELSIF p_scope LIKE 'team-documents:%' OR p_scope LIKE 'workspace-documents:%' THEN
    owner_id := NULL;
  END IF;
  INSERT INTO revision (scope, project_id, rev) VALUES (p_scope, owner_id, 1)
  ON CONFLICT (scope) DO UPDATE SET rev = revision.rev + 1;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- The marker of the space a page is in.
CREATE FUNCTION bump_document_rev(p_project_id integer, p_team_id integer, p_workspace_id integer)
RETURNS void AS $$
BEGIN
  IF p_project_id IS NOT NULL THEN
    PERFORM bump_rev('documents:' || p_project_id, p_project_id);
  ELSIF p_team_id IS NOT NULL THEN
    PERFORM bump_rev('team-documents:' || p_team_id, NULL);
  ELSE
    PERFORM bump_rev('workspace-documents:' || p_workspace_id, NULL);
  END IF;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- Spaces are taken in one order: projects, then teams, then the workspace, each kind in id order.
CREATE FUNCTION document_space_order(p_project_id integer, p_team_id integer, p_workspace_id integer)
RETURNS integer[] AS $$
  SELECT CASE
    WHEN p_project_id IS NOT NULL THEN ARRAY[0, p_project_id]
    WHEN p_team_id IS NOT NULL THEN ARRAY[1, p_team_id]
    ELSE ARRAY[2, p_workspace_id]
  END;
$$ LANGUAGE sql IMMUTABLE;
--> statement-breakpoint

-- A page moved to another space leaves the Docs of one space and joins another's, so both
-- markers move.
CREATE OR REPLACE FUNCTION rev_document()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.document_rebalance', true) = 'true' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM bump_document_rev(OLD."project_id", OLD."team_id", OLD."workspace_id");
  ELSIF TG_OP = 'UPDATE' AND document_space_order(OLD."project_id", OLD."team_id", OLD."workspace_id")
      <> document_space_order(NEW."project_id", NEW."team_id", NEW."workspace_id") THEN
    IF document_space_order(OLD."project_id", OLD."team_id", OLD."workspace_id")
        < document_space_order(NEW."project_id", NEW."team_id", NEW."workspace_id") THEN
      PERFORM bump_document_rev(OLD."project_id", OLD."team_id", OLD."workspace_id");
      PERFORM bump_document_rev(NEW."project_id", NEW."team_id", NEW."workspace_id");
    ELSE
      PERFORM bump_document_rev(NEW."project_id", NEW."team_id", NEW."workspace_id");
      PERFORM bump_document_rev(OLD."project_id", OLD."team_id", OLD."workspace_id");
    END IF;
  ELSE
    PERFORM bump_document_rev(NEW."project_id", NEW."team_id", NEW."workspace_id");
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION rev_document_child()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  page "project_document"%ROWTYPE;
BEGIN
  SELECT * INTO page
  FROM "project_document"
  WHERE "id" = CASE WHEN TG_OP = 'DELETE' THEN OLD."document_id" ELSE NEW."document_id" END;
  IF FOUND THEN
    PERFORM bump_document_rev(page."project_id", page."team_id", page."workspace_id");
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION rev_document_comment_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM bump_document_rev(moved.project_id, moved.team_id, moved.workspace_id)
  FROM (
    SELECT DISTINCT d."project_id", d."team_id", d."workspace_id"
    FROM "project_document" d
    WHERE d."id" IN (SELECT "document_id" FROM changed)
  ) moved
  ORDER BY document_space_order(moved.project_id, moved.team_id, moved.workspace_id);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- A page links work items of its space: of its project, of its team's projects, or of the
-- workspace's projects.
CREATE OR REPLACE FUNCTION project_document_issue_validate_project() RETURNS trigger AS $$
DECLARE
  page "project_document"%ROWTYPE;
  issue_project_id integer;
  issue_team_id integer;
  issue_workspace_id integer;
BEGIN
  SELECT * INTO page FROM "project_document" WHERE "id" = NEW.document_id;
  SELECT i."project_id", p."team_id", t."workspace_id"
    INTO issue_project_id, issue_team_id, issue_workspace_id
    FROM "issue" i
    JOIN "project" p ON p."id" = i."project_id"
    JOIN "team" t ON t."id" = p."team_id"
    WHERE i."id" = NEW.issue_id;
  IF page."id" IS NULL OR issue_project_id IS NULL
    OR (page."project_id" IS NOT NULL AND page."project_id" <> issue_project_id)
    OR (page."project_id" IS NULL AND page."team_id" IS NOT NULL AND page."team_id" <> issue_team_id)
    OR page."workspace_id" <> issue_workspace_id THEN
    RAISE EXCEPTION 'A page links work items of its own space'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION project_document_issue_rev() RETURNS trigger AS $$
DECLARE
  page "project_document"%ROWTYPE;
  row_issue_id integer;
  issue_project_id integer;
BEGIN
  row_issue_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.issue_id ELSE NEW.issue_id END;
  SELECT * INTO page FROM "project_document"
    WHERE "id" = CASE WHEN TG_OP = 'DELETE' THEN OLD.document_id ELSE NEW.document_id END;
  SELECT "project_id" INTO issue_project_id FROM "issue" WHERE "id" = row_issue_id;
  IF page."id" IS NOT NULL THEN
    PERFORM bump_document_rev(page."project_id", page."team_id", page."workspace_id");
  END IF;
  IF issue_project_id IS NOT NULL THEN
    PERFORM bump_rev('issue:' || row_issue_id, issue_project_id);
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A page links to an initiative of its workspace.
CREATE OR REPLACE FUNCTION project_document_initiative_validate_project() RETURNS trigger AS $$
DECLARE
  document_workspace_id integer;
  initiative_workspace_id integer;
BEGIN
  SELECT "workspace_id" INTO document_workspace_id FROM "project_document" WHERE "id" = NEW.document_id;
  SELECT "workspace_id" INTO initiative_workspace_id FROM "initiative" WHERE "id" = NEW.initiative_id;
  IF document_workspace_id IS NULL OR initiative_workspace_id IS DISTINCT FROM document_workspace_id THEN
    RAISE EXCEPTION 'A page links to an initiative of its workspace'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A page's link moves the Docs of its space and the initiative's own marker.
CREATE OR REPLACE FUNCTION project_document_initiative_rev() RETURNS trigger AS $$
DECLARE
  page "project_document"%ROWTYPE;
  row_initiative_id integer;
BEGIN
  row_initiative_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.initiative_id ELSE NEW.initiative_id END;
  SELECT * INTO page FROM "project_document"
    WHERE "id" = CASE WHEN TG_OP = 'DELETE' THEN OLD.document_id ELSE NEW.document_id END;
  IF page."id" IS NOT NULL THEN
    PERFORM bump_document_rev(page."project_id", page."team_id", page."workspace_id");
  END IF;
  PERFORM bump_rev('initiative:' || row_initiative_id, NULL);
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A deleted team or workspace takes its Docs marker with it, at commit, once every cascade has
-- left its rows (see rev_project_cleanup).
CREATE FUNCTION rev_team_documents_cleanup() RETURNS trigger AS $$
BEGIN
  DELETE FROM revision WHERE scope = 'team-documents:' || OLD.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER team_documents_rev_cleanup AFTER DELETE ON "team"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION rev_team_documents_cleanup();
--> statement-breakpoint
CREATE FUNCTION rev_workspace_documents_cleanup() RETURNS trigger AS $$
BEGIN
  DELETE FROM revision WHERE scope = 'workspace-documents:' || OLD.id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER workspace_documents_rev_cleanup AFTER DELETE ON "workspace"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION rev_workspace_documents_cleanup();
