import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { InstanceProblem } from '@/lib/api/endpoints/god';
import { cn } from '@/lib/utils';
import SettingsCard from '@/components/common/page/SettingsCard';

const code = (chunks: ReactNode) => (
  <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs" dir="ltr">
    {chunks}
  </code>
);

export default function GodProblemCard({ problem }: { problem: InstanceProblem }) {
  const t = useTranslations('god.problems');
  const critical = problem.severity === 'critical';

  return (
    <SettingsCard className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <TriangleAlert
          aria-hidden
          className={cn('mt-0.5 size-4 shrink-0', critical ? 'text-destructive' : 'text-warning')}
        />
        <div className="min-w-0 space-y-1">
          <h3 className="text-sm font-medium">{t(`${problem.key}.title`)}</h3>
          <p
            className={cn(
              'text-xs font-medium',
              critical ? 'text-destructive-text' : 'text-warning',
            )}
          >
            {t(`severity.${problem.severity}`)}
          </p>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t.rich(`${problem.key}.risk`, { code })}</p>
      <div className="space-y-1">
        <h4 className="text-xs font-medium">{t('howToFix')}</h4>
        <p className="text-sm">{t.rich(`${problem.key}.fix`, { code })}</p>
      </div>
    </SettingsCard>
  );
}
