-- Track project Trash changes in the `trash:<projectId>` revision scope so an open
-- Trash page refreshes when issues, comments or attachments are soft-deleted, restored
-- or purged. Keeps the lock order: board, then trash, then issue, then initiative.
CREATE OR REPLACE FUNCTION rev_issue() RETURNS trigger AS $$
DECLARE
  r issue%ROWTYPE;
  touched_trash boolean;
  lo integer;
  hi integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  touched_trash := r.deleted_at IS NOT NULL;
  IF NOT touched_trash AND TG_OP = 'UPDATE' THEN
    touched_trash := OLD.deleted_at IS NOT NULL;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.project_id <> NEW.project_id THEN
    PERFORM bump_rev('board:' || least(OLD.project_id, NEW.project_id), least(OLD.project_id, NEW.project_id));
    PERFORM bump_rev('board:' || greatest(OLD.project_id, NEW.project_id), greatest(OLD.project_id, NEW.project_id));
    IF touched_trash
      OR EXISTS (SELECT 1 FROM issue_activity WHERE issue_id = r.id AND kind = 'comment' AND deleted_at IS NOT NULL)
      OR EXISTS (SELECT 1 FROM issue_attachment WHERE issue_id = r.id AND deleted_at IS NOT NULL) THEN
      PERFORM bump_rev('trash:' || least(OLD.project_id, NEW.project_id), least(OLD.project_id, NEW.project_id));
      PERFORM bump_rev('trash:' || greatest(OLD.project_id, NEW.project_id), greatest(OLD.project_id, NEW.project_id));
    END IF;
    UPDATE revision SET project_id = NEW.project_id WHERE scope = 'issue:' || r.id;
  ELSE
    PERFORM bump_rev('board:' || r.project_id, r.project_id);
    IF touched_trash THEN
      PERFORM bump_rev('trash:' || r.project_id, r.project_id);
    END IF;
  END IF;
  IF TG_OP = 'DELETE' OR r.deleted_at IS NOT NULL THEN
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

CREATE OR REPLACE FUNCTION rev_activity() RETURNS trigger AS $$
DECLARE
  r issue_activity%ROWTYPE;
  touched_trash boolean;
  p integer;
  i integer;
  issue_deleted_at timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF r.issue_id IS NOT NULL THEN
    SELECT project_id, initiative_id, deleted_at INTO p, i, issue_deleted_at
    FROM issue
    WHERE id = r.issue_id;
    IF p IS NULL THEN RETURN NULL; END IF;
    IF r.kind = 'comment' THEN
      touched_trash := r.deleted_at IS NOT NULL;
      IF NOT touched_trash AND TG_OP = 'UPDATE' THEN
        touched_trash := OLD.deleted_at IS NOT NULL;
      END IF;
      IF touched_trash THEN
        PERFORM bump_rev('trash:' || p, p);
      END IF;
    END IF;
    IF issue_deleted_at IS NOT NULL THEN RETURN NULL; END IF;
    PERFORM bump_rev('issue:' || r.issue_id, p);
    IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, NULL); END IF;
  ELSE
    PERFORM bump_rev('initiative:' || r.initiative_id, NULL);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE FUNCTION rev_issue_attachment() RETURNS trigger AS $$
DECLARE
  r issue_attachment%ROWTYPE;
  touched_trash boolean;
  p integer;
  i integer;
  issue_deleted_at timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  SELECT project_id, initiative_id, deleted_at INTO p, i, issue_deleted_at
  FROM issue
  WHERE id = r.issue_id;
  IF p IS NULL THEN RETURN NULL; END IF;
  IF issue_deleted_at IS NULL THEN PERFORM bump_rev('board:' || p, p); END IF;
  touched_trash := r.deleted_at IS NOT NULL;
  IF NOT touched_trash AND TG_OP = 'UPDATE' THEN
    touched_trash := OLD.deleted_at IS NOT NULL;
  END IF;
  IF touched_trash THEN
    PERFORM bump_rev('trash:' || p, p);
  END IF;
  IF issue_deleted_at IS NOT NULL THEN RETURN NULL; END IF;
  PERFORM bump_rev('issue:' || r.issue_id, p);
  IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, p); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

DROP TRIGGER issue_attachment_rev ON issue_attachment;--> statement-breakpoint
CREATE TRIGGER issue_attachment_rev AFTER INSERT OR UPDATE OR DELETE ON issue_attachment
  FOR EACH ROW EXECUTE FUNCTION rev_issue_attachment();
