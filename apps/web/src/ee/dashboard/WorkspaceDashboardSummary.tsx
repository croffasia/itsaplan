import { useTranslations } from 'next-intl';
import { formatSize } from '@/utils/fileSize';
import type { WorkspaceDashboard } from './useWorkspaceDashboard';

const COUNTS = ['teams', 'projects', 'people', 'agents'] as const;

export default function WorkspaceDashboardSummary({
  summary,
}: {
  summary: WorkspaceDashboard['summary'];
}) {
  const t = useTranslations('sections.previews.dashboard.summary');
  const totals = [
    { key: 'openIssues', value: String(summary.openIssues) },
    { key: 'storage', value: formatSize(summary.storageBytes) },
  ] as const;

  return (
    <div className="flex flex-wrap gap-y-4 rounded-xl bg-muted/50 py-4">
      <div className="grid min-w-0 flex-[4_1_440px] grid-cols-4 gap-4 px-6">
        {COUNTS.map((key) => (
          <div key={key} className="min-w-0 space-y-1">
            <p className="text-2xl font-semibold tabular-nums">{summary[key]}</p>
            <p className="truncate text-sm text-muted-foreground">{t(key)}</p>
          </div>
        ))}
      </div>
      <div className="grid min-w-0 flex-[2_1_240px] grid-cols-2 gap-4 border-s border-border/60 px-6">
        {totals.map((total) => (
          <div key={total.key} className="min-w-0 space-y-1">
            <p className="text-2xl font-semibold tabular-nums">{total.value}</p>
            <p className="truncate text-sm text-muted-foreground">{t(total.key)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
