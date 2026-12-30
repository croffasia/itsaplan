import { CirclePlay } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import type { CycleRef } from '@/lib/api/endpoints/issues';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { cyclePath } from '@/utils/paths';
import { Pill } from '@/components/common/fields/Pill';
import ReadOnlyPill from '@/components/common/fields/ReadOnlyPill';
import CycleHistoryBadge from '@/components/common/fields/CycleHistoryBadge';
import CycleSelect from '@/components/common/fields/CycleSelect';
import LinkedPill from './LinkedPill';

export default function IssueCycleProperty({
  project,
  issueId,
  value,
  onChange,
  readOnly,
  defaultOpen,
}: {
  project: ProjectScaffold;
  issueId: number;
  value: CycleRef | null;
  onChange: (cycle: CycleRef | null) => void;
  readOnly?: boolean;
  defaultOpen: boolean;
}) {
  const { can } = usePermissions(project);
  const t = useTranslations('issue.cycleSelect');
  const { workspaceSlug, ref } = project.project;
  const href = value && can('cycles', 'read') ? cyclePath(workspaceSlug, ref, value.id) : null;

  // Read-only shows the cycle from the issue itself, avoiding the authenticated
  // cycles query the editable select runs.
  if (readOnly) {
    return (
      <LinkedPill href={href} label={t('open')}>
        <ReadOnlyPill>
          <Pill active={!!value}>
            <CirclePlay />
            <span className="truncate">{value?.name ?? t('label')}</span>
          </Pill>
        </ReadOnlyPill>
      </LinkedPill>
    );
  }
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <LinkedPill href={href} label={t('open')}>
        <CycleSelect projectKey={ref} value={value} onChange={onChange} defaultOpen={defaultOpen} />
      </LinkedPill>
      <CycleHistoryBadge issueId={issueId} />
    </div>
  );
}
