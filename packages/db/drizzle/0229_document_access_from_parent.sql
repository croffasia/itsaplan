-- Below a private page every page is private and opens to everyone who opens that page: the
-- parent's owner and members, the subpage's own owner left out. The walk starts only at private
-- pages with no private page above them, so a page is reached once and takes one audience.
-- Rebalance mode keeps these changes out of page history, as the API does when it passes access
-- down.
SELECT set_config('app.document_rebalance', 'true', true);
--> statement-breakpoint
CREATE TEMP TABLE document_access_plan ON COMMIT DROP AS
WITH RECURSIVE
  shared AS (
    SELECT document_id, array_agg(user_id) AS ids
    FROM project_document_member
    GROUP BY document_id
  ),
  below_private AS (
    SELECT child.id
    FROM project_document page
    JOIN project_document child ON child.parent_id = page.id
    WHERE page.is_private
    UNION
    SELECT child.id
    FROM below_private below
    JOIN project_document child ON child.parent_id = below.id
  ),
  walk AS (
    SELECT
      page.id,
      array_remove(ARRAY[page.owner_user_id] || coalesce(shared.ids, '{}'::text[]), NULL) AS audience,
      false AS was_public,
      '{}'::text[] AS inherited,
      true AS same
    FROM project_document page
    LEFT JOIN shared ON shared.document_id = page.id
    WHERE page.is_private AND page.id NOT IN (SELECT id FROM below_private)
    UNION ALL
    SELECT
      child.id,
      array_remove(walk.audience || child.owner_user_id, NULL),
      NOT child.is_private,
      sets.inherited,
      child.is_private AND sets.own <@ sets.inherited AND sets.inherited <@ sets.own
    FROM walk
    JOIN project_document child ON child.parent_id = walk.id
    CROSS JOIN LATERAL (
      SELECT
        coalesce((SELECT ids FROM shared WHERE document_id = child.id), '{}'::text[]) AS own,
        array_remove(walk.audience, child.owner_user_id) AS inherited
    ) sets
  )
SELECT id, was_public, inherited FROM walk WHERE NOT same;
--> statement-breakpoint
UPDATE project_document page
SET
  is_private = true,
  share_token = NULL,
  share_expires_at = NULL,
  share_include_children = false,
  share_include_issues = false
FROM document_access_plan plan
WHERE plan.id = page.id AND plan.was_public;
--> statement-breakpoint
DELETE FROM project_document_member member
USING document_access_plan plan
WHERE plan.id = member.document_id;
--> statement-breakpoint
INSERT INTO project_document_member (document_id, user_id)
SELECT DISTINCT plan.id, member.user_id
FROM document_access_plan plan
CROSS JOIN LATERAL unnest(plan.inherited) AS member(user_id)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DROP TABLE document_access_plan;
--> statement-breakpoint
SELECT set_config('app.document_rebalance', 'false', true);
