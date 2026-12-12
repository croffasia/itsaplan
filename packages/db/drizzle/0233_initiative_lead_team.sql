-- An initiative is led by a team: a project initiative takes the team of its project.
DROP INDEX "initiative_global_idx";--> statement-breakpoint
ALTER TABLE "initiative" ADD COLUMN "team_id" integer;--> statement-breakpoint
ALTER TABLE "initiative" ADD CONSTRAINT "initiative_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "initiative_team_idx" ON "initiative" USING btree ("team_id","position");--> statement-breakpoint
CREATE INDEX "initiative_workspace_idx" ON "initiative" USING btree ("workspace_id","position");--> statement-breakpoint

-- A project's initiative is led by the team of its project from now on.
UPDATE "initiative" SET "team_id" = "project"."team_id"
  FROM "project" WHERE "project"."id" = "initiative"."project_id";--> statement-breakpoint

-- An initiative's marker carries no project: who reads it depends on its lead team and the
-- projects of its issues, which the API checks. The marker of an initiative already
-- deleted is not written again.
CREATE OR REPLACE FUNCTION bump_rev(p_scope text, p_project_id integer) RETURNS void AS $$
DECLARE
  owner_id integer := p_project_id;
BEGIN
  IF p_scope LIKE 'initiative:%' THEN
    PERFORM 1 FROM initiative WHERE id = substr(p_scope, 12)::integer;
    IF NOT FOUND THEN RETURN; END IF;
    owner_id := NULL;
  END IF;
  INSERT INTO revision (scope, project_id, rev) VALUES (p_scope, owner_id, 1)
  ON CONFLICT (scope) DO UPDATE SET rev = revision.rev + 1;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- An initiative's name is on the boards of every project it holds issues of. The boards are
-- taken in id order, before the initiative.
CREATE OR REPLACE FUNCTION rev_initiative() RETURNS trigger AS $$
DECLARE
  r initiative%ROWTYPE;
  p integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  FOR p IN SELECT DISTINCT project_id FROM issue WHERE initiative_id = r.id ORDER BY project_id LOOP
    PERFORM bump_rev('board:' || p, p);
  END LOOP;
  IF TG_OP = 'DELETE' THEN
    DELETE FROM revision WHERE scope = 'initiative:' || r.id;
  ELSE
    PERFORM bump_rev('initiative:' || r.id, NULL);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- Labels and files of an initiative show on no board.
CREATE OR REPLACE FUNCTION rev_initiative_child() RETURNS trigger AS $$
DECLARE
  target_id integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_id := (to_jsonb(OLD) ->> TG_ARGV[0])::integer;
  ELSE
    target_id := (to_jsonb(NEW) ->> TG_ARGV[0])::integer;
  END IF;
  PERFORM bump_rev('initiative:' || target_id, NULL);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION rev_activity() RETURNS trigger AS $$
DECLARE
  r issue_activity%ROWTYPE;
  p integer;
  i integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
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

-- A page links to an initiative of its workspace.
CREATE OR REPLACE FUNCTION project_document_initiative_validate_project() RETURNS trigger AS $$
DECLARE
  document_workspace_id integer;
  initiative_workspace_id integer;
BEGIN
  SELECT t.workspace_id INTO document_workspace_id
    FROM project_document d
    JOIN project p ON p.id = d.project_id
    JOIN team t ON t.id = p.team_id
    WHERE d.id = NEW.document_id;
  SELECT workspace_id INTO initiative_workspace_id FROM initiative WHERE id = NEW.initiative_id;
  IF document_workspace_id IS NULL OR initiative_workspace_id IS DISTINCT FROM document_workspace_id THEN
    RAISE EXCEPTION 'A page links to an initiative of its workspace'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A page's link moves the page list of its project and the initiative's own marker.
CREATE OR REPLACE FUNCTION project_document_initiative_rev() RETURNS trigger AS $$
DECLARE
  row_document_id integer;
  row_initiative_id integer;
  row_project_id integer;
BEGIN
  row_document_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.document_id ELSE NEW.document_id END;
  row_initiative_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.initiative_id ELSE NEW.initiative_id END;
  SELECT project_id INTO row_project_id FROM project_document WHERE id = row_document_id;
  IF row_project_id IS NOT NULL THEN
    PERFORM bump_rev('documents:' || row_project_id, row_project_id);
  END IF;
  PERFORM bump_rev('initiative:' || row_initiative_id, NULL);
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

UPDATE "revision" SET "project_id" = NULL WHERE "scope" LIKE 'initiative:%';
