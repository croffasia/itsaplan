import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ReleaseIssue } from '@/lib/api/endpoints/releases';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import ProgressBar from '@/components/common/ProgressBar';
import { groupIssues, issueProgress, type ReleaseGrouping } from '../utils/progress';

export default function ReleaseProgress({ issues }: { issues: ReleaseIssue[] }) {
  const t = useTranslations('releases');
  const work = useTranslations('issue');
  const init = useTranslations('initiatives');
  const [by, setBy] = useState<ReleaseGrouping>('project');
  const groups = groupIssues(issues, by);
  const names = {
    project: work('actions.moveProject'),
    status: work('menu.status'),
    cycle: work('fields.cycle'),
    component: t('components'),
  };

  return (
    <section className="flex flex-col gap-3">
      <header className="flex items-center justify-between gap-4">
        <h3 className="text-sm font-medium">{init('detailTabs.progress')}</h3>
        <ProgressBar progress={issueProgress(issues)} barClassName="w-28" />
      </header>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {t('progress')}
        <Select value={by} onValueChange={(value) => setBy(value as ReleaseGrouping)}>
          <SelectTrigger size="sm" aria-label={t('progress')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(names).map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <ul className="grid gap-2">
        {groups.map((group) => (
          <li key={group.key} className="grid grid-cols-2 items-center gap-3 text-sm">
            <span dir="auto" className="wrap-anywhere">
              {group.name ?? (by === 'cycle' ? work('menu.noCycle') : t('noComponent'))}
            </span>
            {by === 'status' ? (
              <span className="text-end text-sm tabular-nums">{group.issues.length}</span>
            ) : (
              <ProgressBar progress={issueProgress(group.issues)} wide />
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('visible')}</p>
    </section>
  );
}
