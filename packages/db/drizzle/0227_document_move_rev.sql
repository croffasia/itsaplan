-- A page moved to another project leaves the Docs of one project and joins another's, so both
-- scopes move, in id order like rev_issue.
CREATE OR REPLACE FUNCTION rev_document()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.document_rebalance', true) = 'true' THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM bump_rev('documents:' || OLD."project_id", OLD."project_id");
  ELSIF TG_OP = 'UPDATE' AND OLD."project_id" <> NEW."project_id" THEN
    PERFORM bump_rev('documents:' || least(OLD."project_id", NEW."project_id"), least(OLD."project_id", NEW."project_id"));
    PERFORM bump_rev('documents:' || greatest(OLD."project_id", NEW."project_id"), greatest(OLD."project_id", NEW."project_id"));
  ELSE
    PERFORM bump_rev('documents:' || NEW."project_id", NEW."project_id");
  END IF;
  RETURN NULL;
END;
$$;
