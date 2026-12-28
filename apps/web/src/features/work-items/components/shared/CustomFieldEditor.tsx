import { CircleDashed } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { Issue, IssueFieldValueInput } from '@/lib/api/endpoints/issues';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { Checkbox } from '@/components/ui/checkbox';
import { colorDot } from '@/components/common/fields/colorDot';
import DatePill from '@/components/common/fields/DatePill';
import DateTimePill from '@/components/common/fields/DateTimePill';
import PopoverPick from '@/components/common/fields/PopoverPick';
import MemberSelect from '@/components/common/fields/MemberSelect';
import { CellButton } from './CellButton';
import { CustomFieldPopover } from './CustomFieldPopover';

// The editor of one custom field, opened from `trigger`: the issue panel's own, or for a
// select the picker the other fields use.
export function CustomFieldEditor({
  field,
  issue,
  project,
  trigger,
  onChange,
}: {
  field: CustomField;
  issue: Issue;
  project: ProjectScaffold;
  trigger: ReactNode;
  onChange: (value: IssueFieldValueInput) => void;
}) {
  const t = useTranslations('issue.customFields');
  const entry = issue.fieldValues.find((v) => v.fieldId === field.id);
  const raw = entry?.value ?? null;

  switch (field.fieldType) {
    case 'boolean':
      return (
        <Checkbox
          checked={raw === true}
          onCheckedChange={(checked) => onChange({ value: checked === true })}
        />
      );
    case 'member':
      return (
        <MemberSelect
          assignees={project.assignees}
          scope={field.memberScope ?? 'all'}
          value={typeof raw === 'string' ? raw : null}
          onChange={(userId) => onChange({ value: userId })}
          trigger={trigger}
        />
      );
    case 'multi_member':
      return (
        <MemberSelect
          assignees={project.assignees}
          scope={field.memberScope ?? 'all'}
          values={entry?.userIds ?? []}
          onValuesChange={(userIds) => onChange({ userIds })}
          trigger={trigger}
        />
      );
    case 'date':
      return (
        <DatePill
          value={typeof raw === 'string' ? raw : null}
          onChange={(v) => onChange({ value: v })}
          trigger={trigger}
        />
      );
    case 'datetime':
    case 'datetime_range':
      return (
        <DateTimePill
          value={typeof raw === 'string' ? raw : null}
          valueEnd={entry?.valueEnd ?? null}
          range={field.fieldType === 'datetime_range'}
          onChange={(v, valueEnd) => onChange({ value: v, valueEnd })}
          trigger={trigger}
        />
      );
    case 'select':
    case 'multi_select': {
      const single = field.fieldType === 'select';
      const selected = entry?.optionIds ?? [];
      return (
        <PopoverPick
          trigger={trigger}
          inputPlaceholder={t('pickOption')}
          emptyText={t('noOptions')}
          closeOnSelect={single}
          items={[
            ...(single
              ? [
                  {
                    key: 'none',
                    search: t('noOption'),
                    icon: <CircleDashed />,
                    label: t('noOption'),
                    selected: selected.length === 0,
                    onSelect: () => onChange({ optionIds: [] }),
                  },
                ]
              : []),
            ...field.options.map((o) => ({
              key: String(o.id),
              search: o.value,
              icon: colorDot(o.color),
              label: o.value,
              selected: selected.includes(o.id),
              onSelect: () => {
                const on = selected.includes(o.id);
                if (single && on) return;
                if (single) onChange({ optionIds: [o.id] });
                else
                  onChange({
                    optionIds: on ? selected.filter((id) => id !== o.id) : [...selected, o.id],
                  });
              },
            })),
          ]}
        />
      );
    }
    // Shown only, never edited in a cell.
    case 'markdown':
      return trigger;
    case 'text':
    case 'number':
    case 'url':
      // A url cell shows its address as text: the link to open it is in the
      // editor, since a link cannot sit inside the button.
      return (
        <CustomFieldPopover
          trigger={
            field.fieldType === 'url' && typeof raw === 'string' && raw !== '' ? (
              <CellButton>
                <span className="truncate text-xs text-muted-foreground">{raw}</span>
              </CellButton>
            ) : (
              trigger
            )
          }
          name={field.name}
          fieldType={field.fieldType}
          value={raw as string | number | null}
          onSave={(value) => onChange({ value })}
        />
      );
  }
}
