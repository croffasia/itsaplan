-- 0119_teams kept this table so the provider settings that lost the merge into the team
-- could be recovered by hand. Nothing reads it, and it still holds the encrypted credentials
-- of every project that had any.
DROP TABLE IF EXISTS "project_notification_setting";
