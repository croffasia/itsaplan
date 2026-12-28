-- A change to the first image on an issue changes its board preview.
DROP TRIGGER issue_attachment_rev ON issue_attachment;--> statement-breakpoint
CREATE TRIGGER issue_attachment_rev AFTER INSERT OR UPDATE OR DELETE ON issue_attachment
  FOR EACH ROW EXECUTE FUNCTION rev_issue_child('issue_id', 'board');
