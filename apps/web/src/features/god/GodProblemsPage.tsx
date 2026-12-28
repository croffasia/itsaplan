'use client';

import { useTranslations } from 'next-intl';
import { useInstanceProblemsQuery } from '@/services/instanceProblems.service';
import { EmptyState } from '@/components/common/page/EmptyState';
import GodSettingsGate from './components/GodSettingsGate';
import GodProblemCard from './components/problems/GodProblemCard';

export default function GodProblemsPage() {
  const t = useTranslations('god.problems');
  const query = useInstanceProblemsQuery();

  return (
    <GodSettingsGate slug="problems" data={query.data} page>
      {(problems) =>
        problems.length === 0 ? (
          <EmptyState title={t('noneTitle')} description={t('noneDescription')} />
        ) : (
          <div className="space-y-8">
            <p className="text-sm text-muted-foreground">{t('intro')}</p>
            {problems.map((problem) => (
              <GodProblemCard key={problem.key} problem={problem} />
            ))}
          </div>
        )
      }
    </GodSettingsGate>
  );
}
