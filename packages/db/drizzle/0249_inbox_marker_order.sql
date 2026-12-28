-- One statement can tell several people at once (a comment to its watchers, mentions on a page,
-- marking everything read), and a row trigger moves their inbox markers in the order of the rows.
-- Two such statements could then each hold a marker the other waits for. The statement trigger
-- moves each marker once, in one order: projects before workspaces, each kind by id, then by user.
-- A row that moves with its page to another space moves the inbox it left and the one it joined.
CREATE OR REPLACE FUNCTION rev_inbox() RETURNS trigger AS $$
DECLARE
  projects integer[];
  workspaces integer[];
  users text[];
  m record;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT array_agg(project_id), array_agg(workspace_id), array_agg(user_id)
    INTO projects, workspaces, users FROM new_rows;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT array_agg(project_id), array_agg(workspace_id), array_agg(user_id)
    INTO projects, workspaces, users FROM old_rows;
  ELSE
    SELECT array_agg(project_id), array_agg(workspace_id), array_agg(user_id)
    INTO projects, workspaces, users
    FROM (
      SELECT project_id, workspace_id, user_id FROM old_rows
      UNION ALL
      SELECT project_id, workspace_id, user_id FROM new_rows
    ) AS both_sides;
  END IF;
  FOR m IN
    SELECT project_id, workspace_id, user_id
    FROM (
      SELECT DISTINCT project_id, workspace_id, user_id
      FROM unnest(projects, workspaces, users) AS changed(project_id, workspace_id, user_id)
    ) AS markers
    ORDER BY project_id IS NULL, coalesce(project_id, workspace_id), user_id
  LOOP
    PERFORM bump_inbox_rev(m.project_id, m.workspace_id, m.user_id);
  END LOOP;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER notification_rev ON notification;--> statement-breakpoint
CREATE TRIGGER notification_rev_insert AFTER INSERT ON notification
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION rev_inbox();--> statement-breakpoint
CREATE TRIGGER notification_rev_update AFTER UPDATE ON notification
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION rev_inbox();--> statement-breakpoint
CREATE TRIGGER notification_rev_delete AFTER DELETE ON notification
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION rev_inbox();
