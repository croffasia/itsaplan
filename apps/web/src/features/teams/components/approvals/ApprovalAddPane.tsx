import { useTranslations } from 'next-intl';
import type { ToolIntegrationEntry } from '../../hooks/useAddTools';
import type { ApprovalGroup } from '../../utils/approvalActions';
import { toolSections } from '../../utils/toolCatalog';
import { ToolSectionList } from '../agent-tools/ToolSectionList';
import ApprovalActionIcon from './ApprovalActionIcon';

export default function ApprovalAddPane({
  entry,
  group,
  selected,
  onToggle,
}: {
  entry: ToolIntegrationEntry;
  group: ApprovalGroup;
  selected: string[];
  onToggle: (actions: string[], on: boolean) => void;
}) {
  const t = useTranslations('approvals.actions');
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex items-center gap-3 px-4 pt-5 pb-3 sm:px-6">
        <ApprovalActionIcon group={group} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">{group.label}</h3>
          <p className="text-xs text-subtle-foreground">
            {t('count', { count: entry.tools.length })}
          </p>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2 sm:px-4">
        {toolSections(entry.tools).map((section) => (
          <ToolSectionList
            key={section.group ?? ''}
            section={section}
            selectable
            added={entry.added}
            selected={selected}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}
