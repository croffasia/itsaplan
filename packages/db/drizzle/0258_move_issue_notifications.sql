-- Moves stay within a team, so the workspace and the recipient stay the same.
UPDATE notification AS n
SET project_id = i.project_id
FROM issue AS i
WHERE n.issue_id = i.id AND n.project_id IS DISTINCT FROM i.project_id;
