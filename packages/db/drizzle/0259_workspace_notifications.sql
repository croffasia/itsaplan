CREATE TABLE "workspace_notification_setting" (
	"workspace_id" integer PRIMARY KEY NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"redacted" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "user_telegram_account_chat_id_unique";--> statement-breakpoint
ALTER TABLE "user_telegram_account" DROP CONSTRAINT "user_telegram_account_pkey";--> statement-breakpoint
ALTER TABLE "user_telegram_account" ADD COLUMN "bot" text DEFAULT 'instance' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_telegram_account" ADD CONSTRAINT "user_telegram_account_user_id_bot_pk" PRIMARY KEY("user_id","bot");--> statement-breakpoint
ALTER TABLE "workspace_notification_setting" ADD CONSTRAINT "workspace_notification_setting_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_telegram_account_chat_id_unique" ON "user_telegram_account" USING btree ("bot","chat_id") WHERE "user_telegram_account"."chat_id" IS NOT NULL;--> statement-breakpoint
-- A team that sends email through the instance and holds no credentials of its own has nothing
-- to keep here, so it follows its workspace. Its Telegram is not looked at: off was the default.
DELETE FROM "team_notification_setting"
WHERE "redacted"->'system'->>'enabled' = 'true'
	AND "redacted"->'smtp'->>'enabled' = 'false'
	AND "redacted"->'smtp'->>'host' = ''
	AND "redacted"->'smtp'->>'hasPassword' = 'false'
	AND "redacted"->'resend'->>'enabled' = 'false'
	AND "redacted"->'resend'->>'hasApiKey' = 'false'
	AND "redacted"->'telegram'->>'hasBotToken' = 'false';--> statement-breakpoint
-- The settings of a workspace's only team become the workspace's. The team keeps them, until the
-- workspace's owner moves them, in three cases. It has a Telegram bot of its own: people link to a
-- workspace's bot by the id in its token, which is encrypted here. It has a mail account of its
-- own: nothing here records who saved it, and a deleted owner's teams pass to the workspace's
-- owner, so later teams would send through a deleted person's account. Or the settings can belong
-- to somebody else, an owner of the team alone or the deleted account the workspace came from.
INSERT INTO "workspace_notification_setting" ("workspace_id", "ciphertext", "iv", "auth_tag", "redacted", "updated_at")
SELECT t."workspace_id", s."ciphertext", s."iv", s."auth_tag", s."redacted", s."updated_at"
FROM "team_notification_setting" s
JOIN "team" t ON t."id" = s."team_id"
JOIN "workspace" w ON w."id" = t."workspace_id"
WHERE s."redacted"->'telegram'->>'hasBotToken' = 'false'
	AND s."redacted"->'smtp'->>'host' = ''
	AND s."redacted"->'smtp'->>'hasPassword' = 'false'
	AND s."redacted"->'resend'->>'hasApiKey' = 'false'
	AND NOT w."inherited"
	AND NOT EXISTS (SELECT 1 FROM "team" other WHERE other."workspace_id" = t."workspace_id" AND other."id" <> t."id")
	AND NOT EXISTS (
		SELECT "user_id" FROM "team_member" WHERE "team_id" = t."id" AND "role" = 'owner'
		EXCEPT
		SELECT "user_id" FROM "workspace_manager" WHERE "workspace_id" = t."workspace_id" AND "role" = 'owner'
	);--> statement-breakpoint
DELETE FROM "team_notification_setting" s
USING "team" t, "workspace_notification_setting" w
WHERE t."id" = s."team_id" AND w."workspace_id" = t."workspace_id";
