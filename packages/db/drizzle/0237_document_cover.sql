ALTER TABLE "project_document" ADD COLUMN "cover" text;--> statement-breakpoint
ALTER TABLE "project_document" ADD COLUMN "cover_position" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "project_document_revision" ADD COLUMN "cover" text;--> statement-breakpoint
ALTER TABLE "project_document_revision" ADD COLUMN "cover_position" integer DEFAULT 50 NOT NULL;--> statement-breakpoint

-- The page snapshot also holds the cover, so a restored version brings its cover back.
CREATE OR REPLACE FUNCTION capture_project_document_revision()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  actor_id text := COALESCE(NEW."updated_by_user_id", NEW."created_by_user_id");
  previous_revision "project_document_revision"%ROWTYPE;
  preceding_revision "project_document_revision"%ROWTYPE;
  coalesce_edit boolean := false;
  previous_is_content_edit boolean := false;
BEGIN
  IF current_setting('app.document_rebalance', true) = 'true' THEN
    RETURN NEW;
  END IF;

  -- Ignore same-version physical maintenance only when the snapshot payload is
  -- unchanged. Project copy deliberately rewrites parent/content at version 1,
  -- and those updates must still replace the seeded revision.
  IF TG_OP = 'UPDATE'
    AND NEW."version" = OLD."version"
    AND ROW(
      NEW."parent_id", NEW."title", NEW."content", NEW."content_json",
      NEW."icon", NEW."cover", NEW."cover_position", NEW."metadata", NEW."full_width", NEW."is_private",
      NEW."is_locked", NEW."archived_at", NEW."position", NEW."owner_user_id"
    ) IS NOT DISTINCT FROM ROW(
      OLD."parent_id", OLD."title", OLD."content", OLD."content_json",
      OLD."icon", OLD."cover", OLD."cover_position", OLD."metadata", OLD."full_width", OLD."is_private",
      OLD."is_locked", OLD."archived_at", OLD."position", OLD."owner_user_id"
    )
  THEN
    RETURN NEW;
  END IF;

  SELECT * INTO previous_revision
  FROM "project_document_revision"
  WHERE "document_id" = NEW."id"
  ORDER BY "version" DESC
  LIMIT 1;

  SELECT * INTO preceding_revision
  FROM "project_document_revision"
  WHERE "document_id" = NEW."id"
  ORDER BY "version" DESC
  OFFSET 1
  LIMIT 1;

  IF TG_OP = 'UPDATE' THEN
    coalesce_edit :=
      OLD."parent_id" IS NOT DISTINCT FROM NEW."parent_id"
      AND OLD."icon" IS NOT DISTINCT FROM NEW."icon"
      AND OLD."cover" IS NOT DISTINCT FROM NEW."cover"
      AND OLD."cover_position" IS NOT DISTINCT FROM NEW."cover_position"
      AND OLD."metadata" IS NOT DISTINCT FROM NEW."metadata"
      AND OLD."full_width" IS NOT DISTINCT FROM NEW."full_width"
      AND OLD."is_private" IS NOT DISTINCT FROM NEW."is_private"
      AND OLD."is_locked" IS NOT DISTINCT FROM NEW."is_locked"
      AND OLD."archived_at" IS NOT DISTINCT FROM NEW."archived_at"
      AND OLD."position" IS NOT DISTINCT FROM NEW."position"
      AND OLD."owner_user_id" IS NOT DISTINCT FROM NEW."owner_user_id"
      AND (
        OLD."title" IS DISTINCT FROM NEW."title"
        OR OLD."content" IS DISTINCT FROM NEW."content"
        OR OLD."content_json" IS DISTINCT FROM NEW."content_json"
      );
  END IF;

  IF previous_revision."id" IS NOT NULL AND preceding_revision."id" IS NOT NULL THEN
    previous_is_content_edit :=
      previous_revision."parent_id" IS NOT DISTINCT FROM preceding_revision."parent_id"
      AND previous_revision."icon" IS NOT DISTINCT FROM preceding_revision."icon"
      AND previous_revision."cover" IS NOT DISTINCT FROM preceding_revision."cover"
      AND previous_revision."cover_position" IS NOT DISTINCT FROM preceding_revision."cover_position"
      AND previous_revision."metadata" IS NOT DISTINCT FROM preceding_revision."metadata"
      AND previous_revision."full_width" IS NOT DISTINCT FROM preceding_revision."full_width"
      AND previous_revision."is_private" IS NOT DISTINCT FROM preceding_revision."is_private"
      AND previous_revision."is_locked" IS NOT DISTINCT FROM preceding_revision."is_locked"
      AND previous_revision."archived_at" IS NOT DISTINCT FROM preceding_revision."archived_at"
      AND previous_revision."position" IS NOT DISTINCT FROM preceding_revision."position"
      AND previous_revision."owner_user_id" IS NOT DISTINCT FROM preceding_revision."owner_user_id"
      AND (
        previous_revision."title" IS DISTINCT FROM preceding_revision."title"
        OR previous_revision."content" IS DISTINCT FROM preceding_revision."content"
        OR previous_revision."content_json" IS DISTINCT FROM preceding_revision."content_json"
      );
  END IF;

  IF coalesce_edit
    AND previous_is_content_edit
    AND current_setting('app.document_checkpoint', true) IS DISTINCT FROM 'true'
    AND previous_revision."id" IS NOT NULL
    AND previous_revision."created_by_user_id" IS NOT DISTINCT FROM actor_id
    AND previous_revision."created_at" BETWEEN NEW."updated_at" - interval '10 minutes' AND NEW."updated_at"
  THEN
    UPDATE "project_document_revision" SET
      "version" = NEW."version",
      "parent_id" = NEW."parent_id",
      "title" = NEW."title",
      "content" = NEW."content",
      "content_json" = NEW."content_json",
      "icon" = NEW."icon",
      "cover" = NEW."cover",
      "cover_position" = NEW."cover_position",
      "metadata" = NEW."metadata",
      "full_width" = NEW."full_width",
      "is_private" = NEW."is_private",
      "is_locked" = NEW."is_locked",
      "archived_at" = NEW."archived_at",
      "position" = NEW."position",
      "owner_user_id" = NEW."owner_user_id",
      "created_by_user_id" = actor_id,
      "created_at" = NEW."updated_at"
    WHERE "id" = previous_revision."id";
  ELSE
    INSERT INTO "project_document_revision" (
      "document_id",
      "version",
      "parent_id",
      "title",
      "content",
      "content_json",
      "icon",
      "cover",
      "cover_position",
      "metadata",
      "full_width",
      "is_private",
      "is_locked",
      "archived_at",
      "position",
      "owner_user_id",
      "created_by_user_id",
      "created_at"
    ) VALUES (
      NEW."id",
      NEW."version",
      NEW."parent_id",
      NEW."title",
      NEW."content",
      NEW."content_json",
      NEW."icon",
      NEW."cover",
      NEW."cover_position",
      NEW."metadata",
      NEW."full_width",
      NEW."is_private",
      NEW."is_locked",
      NEW."archived_at",
      NEW."position",
      NEW."owner_user_id",
      actor_id,
      NEW."updated_at"
    )
    ON CONFLICT ("document_id", "version") DO UPDATE SET
      "parent_id" = EXCLUDED."parent_id",
      "title" = EXCLUDED."title",
      "content" = EXCLUDED."content",
      "content_json" = EXCLUDED."content_json",
      "icon" = EXCLUDED."icon",
      "cover" = EXCLUDED."cover",
      "cover_position" = EXCLUDED."cover_position",
      "metadata" = EXCLUDED."metadata",
      "full_width" = EXCLUDED."full_width",
      "is_private" = EXCLUDED."is_private",
      "is_locked" = EXCLUDED."is_locked",
      "archived_at" = EXCLUDED."archived_at",
      "position" = EXCLUDED."position",
      "owner_user_id" = EXCLUDED."owner_user_id",
      "created_by_user_id" = EXCLUDED."created_by_user_id",
      "created_at" = EXCLUDED."created_at";
  END IF;

  DELETE FROM "project_document_revision"
  WHERE "id" IN (
    SELECT "id"
    FROM "project_document_revision"
    WHERE "document_id" = NEW."id"
    ORDER BY "version" DESC
    OFFSET 20
  );
  RETURN NEW;
END;
$$;
