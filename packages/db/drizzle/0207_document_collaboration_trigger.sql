-- One save moves the anchors of many comments in one statement; the page's scope moves once per
-- statement.
DROP TRIGGER document_comment_rev ON document_comment;
--> statement-breakpoint
CREATE TRIGGER document_comment_rev AFTER INSERT OR DELETE ON document_comment
FOR EACH ROW EXECUTE FUNCTION rev_document_child();
--> statement-breakpoint
CREATE FUNCTION rev_document_comment_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM bump_rev('documents:' || moved.project_id, moved.project_id)
  FROM (
    SELECT DISTINCT d."project_id"
    FROM "project_document" d
    WHERE d."id" IN (SELECT "document_id" FROM changed)
  ) moved
  ORDER BY moved.project_id;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER document_comment_rev_update AFTER UPDATE ON document_comment
REFERENCING NEW TABLE AS changed
FOR EACH STATEMENT EXECUTE FUNCTION rev_document_comment_update();
--> statement-breakpoint
-- A session whose copy of the text no longer matches its page has already been refused by every
-- save; it ends here, before the copy goes.
DELETE FROM "document_collaboration" c
USING "project_document" d
WHERE d."id" = c."document_id" AND d."content_json" IS DISTINCT FROM c."content_json";
--> statement-breakpoint
ALTER TABLE "document_collaboration" DROP COLUMN "content_json";
--> statement-breakpoint
-- The session edits the page's own text. A write of that text from anywhere but the editor ends
-- the session, so open editors rejoin from the new text.
CREATE FUNCTION end_document_collaboration()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.document_collaboration', true) IS DISTINCT FROM 'true' THEN
    DELETE FROM "document_collaboration" WHERE "document_id" = NEW."id";
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER project_document_collaboration_end
AFTER UPDATE OF content_json ON project_document
FOR EACH ROW
WHEN (OLD.content_json IS DISTINCT FROM NEW.content_json)
EXECUTE FUNCTION end_document_collaboration();
