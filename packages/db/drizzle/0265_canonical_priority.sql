-- The api takes only urgent, high, medium and low. A value written another way ("High") becomes
-- the one it names, and the "none" of a Plane import becomes empty. An issue or an initiative
-- keeps any other value.
UPDATE "issue"
   SET "priority" = NULLIF(lower(btrim("priority")), 'none')
 WHERE "priority" NOT IN ('urgent', 'high', 'medium', 'low')
   AND lower(btrim("priority")) IN ('urgent', 'high', 'medium', 'low', 'none');--> statement-breakpoint
UPDATE "initiative"
   SET "priority" = NULLIF(lower(btrim("priority")), 'none')
 WHERE "priority" NOT IN ('urgent', 'high', 'medium', 'low')
   AND lower(btrim("priority")) IN ('urgent', 'high', 'medium', 'low', 'none');--> statement-breakpoint
-- An issue made from a template sends the template's priority, so an unknown one is cleared.
UPDATE "issue_template"
   SET "priority" = CASE
         WHEN lower(btrim("priority")) IN ('urgent', 'high', 'medium', 'low')
         THEN lower(btrim("priority"))
       END
 WHERE "priority" NOT IN ('urgent', 'high', 'medium', 'low');--> statement-breakpoint
-- An action with a priority the api refuses cannot be applied.
UPDATE "project_action"
   SET "effect" = jsonb_set("effect", '{priority}', to_jsonb(lower(btrim("effect" ->> 'priority'))))
 WHERE "effect" ->> 'priority' NOT IN ('urgent', 'high', 'medium', 'low')
   AND lower(btrim("effect" ->> 'priority')) IN ('urgent', 'high', 'medium', 'low');
