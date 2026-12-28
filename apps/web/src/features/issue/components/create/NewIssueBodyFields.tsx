import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { Assignee } from '@/lib/api/endpoints/projects';
import type { IssueFieldValueInput } from '@/lib/api/endpoints/issues';
import IssueCustomFieldPill from '../fields/IssueCustomFieldPill';

// The body fields that are not markdown, gathered in the "Other" section: a pill
// each is too small to be worth a section of its own.
export default function NewIssueBodyFields({
  defs,
  values,
  assignees,
  onChange,
  onInvalidChange,
}: {
  defs: CustomField[];
  values: Record<number, IssueFieldValueInput>;
  assignees: Assignee[];
  onChange: (id: number, patch: IssueFieldValueInput) => void;
  onInvalidChange: (id: number, invalid: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      {defs.map((def) => (
        <div key={def.id}>
          <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {def.name}
          </h3>
          <IssueCustomFieldPill
            def={def}
            value={values[def.id]}
            assignees={assignees}
            onChange={(v) => onChange(def.id, v)}
            onInvalidChange={(invalid) => onInvalidChange(def.id, invalid)}
          />
        </div>
      ))}
    </div>
  );
}
