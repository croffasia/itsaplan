-- The status timeline and the cycle reports read an issue's open stretches. Every issue
-- without an open column stretch gets one in the column it is in now, from its creation,
-- or from the end of its last stretch when that is later. Rows that exist are kept, so
-- the statement can run again.
INSERT INTO "issue_status" ("issue_id", "column_id", "column_name", "state_type", "entered_at")
SELECT i."id", c."id", c."name", c."state_type",
       greatest(i."created_at",
                (SELECT max(s."left_at") FROM "issue_status" s WHERE s."issue_id" = i."id"))
  FROM "issue" i
  JOIN "project_column" c ON c."id" = i."column_id"
 WHERE NOT EXISTS (
         SELECT 1 FROM "issue_status" s WHERE s."issue_id" = i."id" AND s."left_at" IS NULL)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Every issue on a cycle without an open stretch of that cycle gets one. It starts at the
-- cycle's start, or at the issue's creation when that is later: an issue that existed
-- before the cycle started counts as planned, one created later as added.
INSERT INTO "issue_cycle" ("issue_id", "cycle_id", "entered_at")
SELECT i."id", i."cycle_id",
       greatest(i."created_at", cy."start_date"::timestamp AT TIME ZONE 'utc')
  FROM "issue" i
  JOIN "cycle" cy ON cy."id" = i."cycle_id"
 WHERE NOT EXISTS (
         SELECT 1 FROM "issue_cycle" ic
          WHERE ic."issue_id" = i."id" AND ic."cycle_id" = i."cycle_id" AND ic."left_at" IS NULL)
ON CONFLICT DO NOTHING;
