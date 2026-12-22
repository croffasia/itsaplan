-- Extend only the original allowlist from 0046. An empty list means unrestricted.
UPDATE "app_setting"
SET "value" = jsonb_insert("value", '{attachmentMimeTypes,-1}', '"text/html"'::jsonb, true),
    "updated_at" = now()
WHERE "key" = 'storage'
  AND "value"->'attachmentMimeTypes' = '[
    "image/*",
    "video/*",
    "application/pdf",
    "text/plain",
    "text/csv",
    "text/markdown",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.oasis.opendocument.spreadsheet",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.oasis.opendocument.presentation"
  ]'::jsonb;
