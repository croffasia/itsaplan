-- A role that does not read work items neither changes nor deletes them, and holds nothing of
-- the sections that show them. A cell counts as granted only when it holds JSON true, as
-- normalizePermissions reads it.
UPDATE "team_role"
   SET "permissions" = "permissions" || jsonb_build_object(
         'work_items', COALESCE("permissions" -> 'work_items', '{}') || '{"edit": false, "delete": false}',
         'views', closed.cells, 'cycles', closed.cells, 'team_cycles', closed.cells, 'dashboards', closed.cells)
  FROM (SELECT '{"read": false, "create": false, "edit": false, "delete": false}'::jsonb AS cells) closed
 WHERE COALESCE("permissions" #> '{work_items,read}', 'false') <> 'true';
