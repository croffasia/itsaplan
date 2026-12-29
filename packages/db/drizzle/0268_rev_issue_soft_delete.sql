-- Soft-deleting an issue drops its issue:<id> revision marker (matching a hard delete)
-- and child triggers ignore rows whose issue is soft-deleted so cascaded comment and
-- attachment updates do not recreate the marker.
CREATE OR REPLACE FUNCTION rev_issue() RETURNS trigger AS $$
DECLARE
  r issue%ROWTYPE;
  lo integer;
  hi integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.project_id <> NEW.project_id THEN
    PERFORM bump_rev('board:' || least(OLD.project_id, NEW.project_id), least(OLD.project_id, NEW.project_id));
    PERFORM bump_rev('board:' || greatest(OLD.project_id, NEW.project_id), greatest(OLD.project_id, NEW.project_id));
    UPDATE revision SET project_id = NEW.project_id WHERE scope = 'issue:' || r.id;
  ELSE
    PERFORM bump_rev('board:' || r.project_id, r.project_id);
  END IF;
  IF TG_OP = 'DELETE' OR NEW.deleted_at IS NOT NULL THEN
    DELETE FROM revision WHERE scope = 'issue:' || r.id;
  ELSE
    PERFORM bump_rev('issue:' || r.id, r.project_id);
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.initiative_id IS DISTINCT FROM NEW.initiative_id THEN
    lo := least(OLD.initiative_id, NEW.initiative_id);
    hi := greatest(OLD.initiative_id, NEW.initiative_id);
  ELSE
    lo := r.initiative_id;
  END IF;
  IF lo IS NOT NULL THEN PERFORM bump_rev('initiative:' || lo, r.project_id); END IF;
  IF hi IS NOT NULL AND hi <> lo THEN PERFORM bump_rev('initiative:' || hi, r.project_id); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION rev_issue_child() RETURNS trigger AS $$
DECLARE
  target_id integer;
  p integer;
  i integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    target_id := (to_jsonb(OLD) ->> TG_ARGV[0])::integer;
  ELSE
    target_id := (to_jsonb(NEW) ->> TG_ARGV[0])::integer;
  END IF;
  SELECT project_id, initiative_id INTO p, i
  FROM issue
  WHERE id = target_id AND deleted_at IS NULL;
  IF p IS NULL THEN RETURN NULL; END IF;
  IF TG_ARGV[1] = 'board' THEN PERFORM bump_rev('board:' || p, p); END IF;
  PERFORM bump_rev('issue:' || target_id, p);
  IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, p); END IF;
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
    SELECT project_id, initiative_id INTO p, i
    FROM issue
    WHERE id = r.issue_id AND deleted_at IS NULL;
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
    SELECT project_id, initiative_id INTO p, i
    FROM issue
    WHERE id = r.issue_id AND deleted_at IS NULL;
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

CREATE OR REPLACE FUNCTION rev_checklist_item() RETURNS trigger AS $$
DECLARE
  checklist_id integer;
  target_id integer;
  p integer;
  i integer;
BEGIN
  IF TG_OP = 'DELETE' THEN checklist_id := OLD.checklist_id; ELSE checklist_id := NEW.checklist_id; END IF;
  SELECT c.issue_id, s.project_id, s.initiative_id INTO target_id, p, i
  FROM issue_checklist c JOIN issue s ON s.id = c.issue_id
  WHERE c.id = checklist_id AND s.deleted_at IS NULL;
  IF p IS NULL THEN RETURN NULL; END IF;
  PERFORM bump_rev('board:' || p, p);
  PERFORM bump_rev('issue:' || target_id, p);
  IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, p); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION rev_issue_development_check() RETURNS trigger AS $$
DECLARE
  link_id integer;
  target_id integer;
  p integer;
  i integer;
BEGIN
  IF TG_OP = 'DELETE' THEN link_id := OLD.development_link_id; ELSE link_id := NEW.development_link_id; END IF;
  SELECT l.issue_id, s.project_id, s.initiative_id INTO target_id, p, i
  FROM issue_development_link l JOIN issue s ON s.id = l.issue_id
  WHERE l.id = link_id AND s.deleted_at IS NULL;
  IF p IS NULL THEN RETURN NULL; END IF;
  PERFORM bump_rev('issue:' || target_id, p);
  IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, p); END IF;
  RETURN NULL;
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
  SELECT "project_id" INTO issue_project_id FROM "issue"
    WHERE "id" = row_issue_id AND "deleted_at" IS NULL;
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

DELETE FROM revision r
USING issue i
WHERE r.scope = 'issue:' || i.id
  AND i.deleted_at IS NOT NULL;
