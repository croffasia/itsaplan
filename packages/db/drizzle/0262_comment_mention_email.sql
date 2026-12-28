-- A mention in a comment has an email of its own. The text an instance wrote for a mention was for
-- both.
UPDATE "app_setting"
   SET "value" = jsonb_set("value", '{texts,commentMentioned}', "value" #> '{texts,mentioned}')
 WHERE "key" = 'email_templates'
   AND "value" #> '{texts,mentioned}' IS NOT NULL
   AND "value" #> '{texts,commentMentioned}' IS NULL;
