-- Who may edit a team's or the workspace's Docs is part of what their screens show, so a change
-- to it moves the space's marker as a page change does.
CREATE FUNCTION rev_document_space() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM bump_document_rev(NULL, OLD."team_id", OLD."workspace_id");
  ELSE
    PERFORM bump_document_rev(NULL, NEW."team_id", NEW."workspace_id");
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER document_space_rev AFTER INSERT OR UPDATE OR DELETE ON "document_space"
  FOR EACH ROW EXECUTE FUNCTION rev_document_space();
--> statement-breakpoint
CREATE FUNCTION rev_document_space_editor() RETURNS trigger AS $$
DECLARE
  space "document_space"%ROWTYPE;
BEGIN
  SELECT * INTO space
  FROM "document_space"
  WHERE "id" = CASE WHEN TG_OP = 'DELETE' THEN OLD."space_id" ELSE NEW."space_id" END;
  IF FOUND THEN
    PERFORM bump_document_rev(NULL, space."team_id", space."workspace_id");
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER document_space_editor_rev AFTER INSERT OR UPDATE OR DELETE ON "document_space_editor"
  FOR EACH ROW EXECUTE FUNCTION rev_document_space_editor();