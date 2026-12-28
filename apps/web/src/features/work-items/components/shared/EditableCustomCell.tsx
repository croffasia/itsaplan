import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { Issue, IssueFieldValueInput } from '@/lib/api/endpoints/issues';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { type Maps } from '@/utils/project';
import { TableCustomCell } from '../table/TableCustomCell';
import { CellButton } from './CellButton';
import { CellEditor } from './CellEditor';
import { CustomFieldEditor } from './CustomFieldEditor';

// One custom field cell. It reads like a Table cell; when the issue can be edited
// and its type holds the field, a click opens the field's editor. A markdown field
// is shown only.
export function EditableCustomCell({
  field,
  issue,
  project,
  maps,
  readOnly,
  onChange,
}: {
  field: CustomField;
  issue: Issue;
  project: ProjectScaffold;
  maps: Maps;
  readOnly: boolean;
  onChange: (value: IssueFieldValueInput) => void;
}) {
  const value = <TableCustomCell field={field} issue={issue} maps={maps} />;
  if (
    readOnly ||
    field.fieldType === 'markdown' ||
    (field.issueTypeId != null && field.issueTypeId !== issue.typeId)
  ) {
    return value;
  }
  return (
    <CellEditor>
      <CustomFieldEditor
        field={field}
        issue={issue}
        project={project}
        trigger={<CellButton>{value}</CellButton>}
        onChange={onChange}
      />
    </CellEditor>
  );
}
