CREATE INDEX "issue_title_trgm_idx" ON "issue" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "issue_description_trgm_idx" ON "issue" USING gin ("description" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "issue_activity_comment_trgm_idx" ON "issue_activity" USING gin ("body" gin_trgm_ops) WHERE "issue_activity"."kind" = 'comment';--> statement-breakpoint
CREATE INDEX "issue_field_value_text_trgm_idx" ON "issue_field_value" USING gin ("value_text" gin_trgm_ops);