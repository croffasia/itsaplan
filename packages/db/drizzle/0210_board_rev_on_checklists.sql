-- The board carries each issue's checklists, to check a move into a completed column
-- against the project's rule on closed checklists, so a checklist change moves the
-- board marker too.
DROP TRIGGER issue_checklist_rev ON issue_checklist;--> statement-breakpoint
CREATE TRIGGER issue_checklist_rev AFTER INSERT OR UPDATE OR DELETE ON issue_checklist
  FOR EACH ROW EXECUTE FUNCTION rev_issue_child('issue_id', 'board');--> statement-breakpoint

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
  WHERE c.id = checklist_id;
  IF p IS NULL THEN RETURN NULL; END IF;
  PERFORM bump_rev('board:' || p, p);
  PERFORM bump_rev('issue:' || target_id, p);
  IF i IS NOT NULL THEN PERFORM bump_rev('initiative:' || i, p); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
