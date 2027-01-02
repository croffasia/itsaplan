-- The api stores options only for a select or a multi-select. A field of another type could be
-- created with them, and nothing but a change of its type, which clears its values, removed them.
-- An option some issue holds stays: deleting it would delete what the issue holds.
DELETE FROM "custom_field_option" AS o
 USING "custom_field" f
 WHERE f."id" = o."field_id"
   AND f."field_type" NOT IN ('select', 'multi_select')
   AND NOT EXISTS (SELECT 1 FROM "issue_field_option" i WHERE i."option_id" = o."id");--> statement-breakpoint
UPDATE "project_template" AS p
   SET "snapshot" = jsonb_set(p."snapshot", '{customFields}', (
     SELECT jsonb_agg(
              CASE
                WHEN t."field" ->> 'fieldType' IN ('select', 'multi_select') THEN t."field"
                ELSE t."field" || '{"options": []}'
              END
              ORDER BY t."n"
            )
       FROM jsonb_array_elements(p."snapshot" -> 'customFields') WITH ORDINALITY AS t("field", "n")
   ))
 WHERE jsonb_path_exists(
         p."snapshot",
         '$.customFields[*] ? (@.fieldType != "select" && @.fieldType != "multi_select").options[*]'
       );
