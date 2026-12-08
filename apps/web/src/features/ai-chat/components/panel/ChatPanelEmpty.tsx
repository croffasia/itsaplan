'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useContext } from 'react';
import { ShellCtx } from '@/context/shellContext';
import { useTeamQuery } from '@/services/teams.service';
import { aiAgentPath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/page/EmptyState';

// What the panel shows for a project with no agent: there is nobody to chat with, so
// there is no composer either.
export function ChatPanelEmpty() {
  const t = useTranslations('aiChat');
  const project = useContext(ShellCtx)?.project?.project ?? null;
  const canCreate = useTeamQuery(project?.teamId ?? 0).data?.permissions.ai_agents.create;

  return (
    <div className="flex h-full flex-col">
      <EmptyState title={t('emptyTitle')} description={t('emptyDescription')}>
        {project && canCreate && (
          <Button asChild size="sm">
            <Link href={aiAgentPath(project.ref, 'new')}>{t('createAgent')}</Link>
          </Button>
        )}
      </EmptyState>
    </div>
  );
}
