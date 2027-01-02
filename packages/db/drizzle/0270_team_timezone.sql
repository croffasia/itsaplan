ALTER TABLE "cycle" ADD COLUMN "timezone" text DEFAULT 'UTC' NOT NULL;--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "timezone" text;--> statement-breakpoint
-- An existing team keeps the UTC days its cycles have run on.
UPDATE "team" SET "timezone" = 'UTC';--> statement-breakpoint
-- The report of a cycle created after its end now counts an issue that joined after the end from
-- the start. An issue keeps one such stretch and nothing before it, and none when it was taken off.
-- One that was in another cycle after its last stretch here ended moved on, even if it has no
-- cycle now.
DELETE FROM "issue_cycle" ic USING "cycle" c, "issue" i
 WHERE c."id" = ic."cycle_id"
   AND i."id" = ic."issue_id"
   AND ic."left_at" IS NOT NULL
   AND c."created_at" >= (c."end_date" + 1)::timestamp AT TIME ZONE 'UTC'
   AND CASE WHEN i."cycle_id" IS NULL AND NOT EXISTS (
         SELECT 1 FROM "issue_cycle" other
          WHERE other."issue_id" = ic."issue_id"
            AND other."cycle_id" <> ic."cycle_id"
            AND (other."left_at" IS NULL OR other."left_at" > (
              SELECT max(last."left_at") FROM "issue_cycle" last
               WHERE last."issue_id" = ic."issue_id" AND last."cycle_id" = ic."cycle_id")))
       THEN ic."entered_at" >= (c."end_date" + 1)::timestamp AT TIME ZONE 'UTC'
       ELSE EXISTS (
         SELECT 1 FROM "issue_cycle" later
          WHERE later."issue_id" = ic."issue_id"
            AND later."cycle_id" = ic."cycle_id"
            AND later."id" > ic."id"
            AND later."entered_at" >= (c."end_date" + 1)::timestamp AT TIME ZONE 'UTC')
       END;--> statement-breakpoint
-- An import wrote an issue created after its cycle ended as joining the cycle at its creation. It
-- joined with the import, in the column it was in then.
UPDATE "issue_cycle" ic SET "entered_at" = c."created_at"
  FROM "cycle" c
 WHERE c."id" = ic."cycle_id"
   AND c."created_at" >= (c."end_date" + 1)::timestamp AT TIME ZONE 'UTC'
   AND ic."entered_at" >= (c."end_date" + 1)::timestamp AT TIME ZONE 'UTC'
   AND ic."entered_at" < c."created_at";
