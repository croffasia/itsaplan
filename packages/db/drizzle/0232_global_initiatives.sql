-- An initiative belongs to its workspace and, unless it is global, to one of its projects.
ALTER TABLE "initiative" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "revision" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "initiative" ADD COLUMN "workspace_id" integer;--> statement-breakpoint
UPDATE "initiative" SET "workspace_id" = "team"."workspace_id"
  FROM "project" JOIN "team" ON "team"."id" = "project"."team_id"
  WHERE "project"."id" = "initiative"."project_id";--> statement-breakpoint
ALTER TABLE "initiative" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "initiative" ADD CONSTRAINT "initiative_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "initiative_global_idx" ON "initiative" USING btree ("workspace_id","position") WHERE "initiative"."project_id" IS NULL;--> statement-breakpoint

-- An initiative's marker carries the initiative's own project, none for a global one,
-- whichever write moved it: an issue's trigger passes the issue's project. The marker of an
-- initiative already deleted is not written again.
CREATE OR REPLACE FUNCTION bump_rev(p_scope text, p_project_id integer) RETURNS void AS $$
DECLARE
  owner_id integer := p_project_id;
BEGIN
  IF p_scope LIKE 'initiative:%' THEN
    SELECT project_id INTO owner_id FROM initiative WHERE id = substr(p_scope, 12)::integer;
    IF NOT FOUND THEN RETURN; END IF;
  END IF;
  INSERT INTO revision (scope, project_id, rev) VALUES (p_scope, owner_id, 1)
  ON CONFLICT (scope) DO UPDATE SET rev = revision.rev + 1;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A global initiative's name is on the boards of every project it holds issues of. The
-- boards are taken in id order, before the initiative.
CREATE OR REPLACE FUNCTION rev_initiative() RETURNS trigger AS $$
DECLARE
  r initiative%ROWTYPE;
  p integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  -- Each issue on the board carries the name of its initiative, so a rename has to
  -- move the board marker too.
  IF r.project_id IS NOT NULL THEN
    PERFORM bump_rev('board:' || r.project_id, r.project_id);
  ELSE
    FOR p IN SELECT DISTINCT project_id FROM issue WHERE initiative_id = r.id ORDER BY project_id LOOP
      PERFORM bump_rev('board:' || p, p);
    END LOOP;
  END IF;
  IF TG_OP = 'DELETE' THEN
    DELETE FROM revision WHERE scope = 'initiative:' || r.id;
  ELSE
    PERFORM bump_rev('initiative:' || r.id, r.project_id);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- Labels and files of a global initiative show on no board.
CREATE OR REPLACE FUNCTION rev_initiative_child() RETURNS trigger AS $$
DECLARE
  target_id integer;
  p integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_id := (to_jsonb(OLD) ->> TG_ARGV[0])::integer;
  ELSE
    target_id := (to_jsonb(NEW) ->> TG_ARGV[0])::integer;
  END IF;
  SELECT project_id INTO p FROM initiative WHERE id = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p IS NOT NULL THEN PERFORM bump_rev('board:' || p, p); END IF;
  PERFORM bump_rev('initiative:' || target_id, p);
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
    IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, p); END IF;
  ELSE
    SELECT project_id INTO p FROM initiative WHERE id = r.initiative_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    PERFORM bump_rev('initiative:' || r.initiative_id, p);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

-- A page links to an initiative of its own project, or to a global one of its workspace.
CREATE OR REPLACE FUNCTION project_document_initiative_validate_project() RETURNS trigger AS $$
DECLARE
  document_project_id integer;
  document_workspace_id integer;
  initiative_project_id integer;
  initiative_workspace_id integer;
BEGIN
  SELECT d.project_id, t.workspace_id INTO document_project_id, document_workspace_id
    FROM project_document d
    JOIN project p ON p.id = d.project_id
    JOIN team t ON t.id = p.team_id
    WHERE d.id = NEW.document_id;
  SELECT project_id, workspace_id INTO initiative_project_id, initiative_workspace_id
    FROM initiative WHERE id = NEW.initiative_id;
  IF document_project_id IS NULL OR initiative_workspace_id IS NULL
    OR initiative_project_id IS DISTINCT FROM document_project_id
      AND (initiative_project_id IS NOT NULL OR initiative_workspace_id <> document_workspace_id) THEN
    RAISE EXCEPTION 'A page links to an initiative of its project or of its workspace'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
