-- A page below a private page opens to its parent's owner and members, its own owner left out. On
-- an instance that upgraded to 2.0 or 2.1, 0229 reached a private page under a public page under a
-- private page twice and gave the pages below it the members of both walks. Each page below a
-- private page keeps only the members its parent's audience holds, the parent's members cut the
-- same way first. Nobody is added: a person 0229 took off a page stays off.
SELECT set_config('app.document_rebalance', 'true', true);
--> statement-breakpoint
CREATE TEMP TABLE document_member_excess ON COMMIT DROP AS
WITH RECURSIVE
  shared AS (
    SELECT document_id, array_agg(user_id) AS ids
    FROM project_document_member
    GROUP BY document_id
  ),
  walk AS (
    SELECT
      page.id,
      array_remove(ARRAY[page.owner_user_id] || coalesce(shared.ids, '{}'::text[]), NULL) AS audience,
      '{}'::text[] AS excess
    FROM project_document page
    LEFT JOIN shared ON shared.document_id = page.id
    LEFT JOIN project_document parent ON parent.id = page.parent_id
    WHERE page.is_private AND (parent.id IS NULL OR NOT parent.is_private)
    UNION ALL
    SELECT
      child.id,
      array_remove(ARRAY[child.owner_user_id] || sets.kept, NULL),
      ARRAY(SELECT user_id FROM unnest(mine.own) AS own(user_id) WHERE user_id <> ALL (sets.kept))
    FROM walk
    JOIN project_document child ON child.parent_id = walk.id AND child.is_private
    CROSS JOIN LATERAL (
      SELECT coalesce((SELECT ids FROM shared WHERE document_id = child.id), '{}'::text[]) AS own
    ) mine
    CROSS JOIN LATERAL (
      SELECT ARRAY(
        SELECT user_id FROM unnest(mine.own) AS own(user_id) WHERE user_id = ANY (walk.audience)
      ) AS kept
    ) sets
  )
SELECT id, excess FROM walk WHERE cardinality(excess) > 0;
--> statement-breakpoint
DELETE FROM project_document_member member
USING document_member_excess excess
WHERE excess.id = member.document_id AND member.user_id = ANY (excess.excess);
--> statement-breakpoint
DROP TABLE document_member_excess;
--> statement-breakpoint
SELECT set_config('app.document_rebalance', 'false', true);
