-- Move board, issue and initiative markers when a worklog row changes so open
-- boards stay current across tabs and external clients.
CREATE TRIGGER issue_worklog_rev AFTER INSERT OR UPDATE OR DELETE ON issue_worklog
  FOR EACH ROW EXECUTE FUNCTION rev_issue_child('issue_id', 'board');
