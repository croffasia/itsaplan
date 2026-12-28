'use client';

import { useTranslations } from 'next-intl';
import { WorkspaceSectionExtras } from '@/cloud';
import { useWorkspaceQuery } from '@/services/workspaces.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import SectionPageSkeleton from '@/components/common/skeleton/SectionPageSkeleton';
import WorkspaceDeleteSection from './WorkspaceDeleteSection';
import WorkspaceDetailsCard from './WorkspaceDetailsCard';
import WorkspaceJoinRequestsSection from './WorkspaceJoinRequestsSection';
import WorkspaceRunLimitSection from './WorkspaceRunLimitSection';
import WorkspaceSharingSection from './WorkspaceSharingSection';
import WorkspaceTeamCreationSection from './WorkspaceTeamCreationSection';

// Each setting saves itself. The URL changes in a dialog of its own.
export default function WorkspaceInfoSection({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('teams.workspace');
  const workspace = useWorkspaceQuery(workspaceId).data;

  if (!workspace) return <SectionPageSkeleton rows={2} />;

  return (
    <SectionPageView title={t('general')} description={t('info.description')}>
      <div className="space-y-10">
        <WorkspaceDetailsCard workspace={workspace} />
        <WorkspaceTeamCreationSection workspace={workspace} />
        <WorkspaceRunLimitSection workspace={workspace} />
        <WorkspaceJoinRequestsSection workspace={workspace} />
        <WorkspaceSharingSection workspace={workspace} />
        <WorkspaceSectionExtras slug="general" workspace={workspace} />
        {workspace.role === 'owner' && <WorkspaceDeleteSection workspace={workspace} />}
      </div>
    </SectionPageView>
  );
}
