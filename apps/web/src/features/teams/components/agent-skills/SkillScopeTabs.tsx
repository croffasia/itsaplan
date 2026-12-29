import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { SkillScope } from '@/lib/api/endpoints/agentSkills';
import TabCount from '@/components/common/TabCount';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

// The team's own skills and those its workspace shares, as the tabs of the team's library.
// `children` sits at the end of their line.
export default function SkillScopeTabs({
  value,
  counts,
  onChange,
  children,
}: {
  value: SkillScope;
  counts: Record<SkillScope, number | undefined>;
  onChange: (scope: SkillScope) => void;
  children?: ReactNode;
}) {
  const t = useTranslations('teams');
  return (
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <Tabs value={value} onValueChange={(next) => onChange(next as SkillScope)}>
        <TabsList variant="line" className="w-auto border-b-0">
          <TabsTrigger value="team">
            {t('sections.groups.team')}
            <TabCount count={counts.team} />
          </TabsTrigger>
          <TabsTrigger value="workspace">
            {t('workspace.settingsGroups.workspace')}
            <TabCount count={counts.workspace} />
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {children}
    </div>
  );
}
