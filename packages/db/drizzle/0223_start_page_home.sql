ALTER TABLE "user_preference" DROP CONSTRAINT "user_preference_start_page_check";--> statement-breakpoint
ALTER TABLE "user_preference" ALTER COLUMN "start_page" SET DEFAULT 'home';--> statement-breakpoint
ALTER TABLE "user_preference" ADD CONSTRAINT "user_preference_start_page_check" CHECK ("user_preference"."start_page" IN ('home', 'inbox', 'dashboard', 'work-items', 'initiatives'));--> statement-breakpoint
-- A stored start page cannot tell a section the user chose from the old default
-- 'work-items', so every user is moved to the home page.
UPDATE "user_preference" SET "start_page" = 'home';
