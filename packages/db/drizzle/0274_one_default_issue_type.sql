-- The api keeps one default issue type per project. Where a project or a saved template has
-- several, the first by position stays: it is the one the create dialog already picks.
UPDATE "issue_type" AS t
   SET "is_default" = false
 WHERE t."is_default"
   AND EXISTS (
     SELECT 1 FROM "issue_type" f
      WHERE f."project_id" = t."project_id"
        AND f."is_default"
        AND (f."position", f."id") < (t."position", t."id")
   );--> statement-breakpoint
-- The types of a template are stored in position order.
UPDATE "project_template" AS p
   SET "snapshot" = jsonb_set(p."snapshot", '{issueTypes}', (
     SELECT jsonb_agg(
              CASE WHEN x."defaults" > 1 THEN x."type" || '{"isDefault": false}' ELSE x."type" END
              ORDER BY x."n"
            )
       FROM (
         SELECT t."type", t."n",
                count(*) FILTER (WHERE t."type" @> '{"isDefault": true}') OVER (ORDER BY t."n") AS "defaults"
           FROM jsonb_array_elements(p."snapshot" -> 'issueTypes') WITH ORDINALITY AS t("type", "n")
       ) x
   ))
 WHERE jsonb_array_length(
         jsonb_path_query_array(p."snapshot", '$.issueTypes[*] ? (@.isDefault == true)')
       ) > 1;
