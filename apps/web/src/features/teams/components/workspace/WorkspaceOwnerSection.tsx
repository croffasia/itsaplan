'use client';

import type { ComponentType } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useRouteWorkspaceId } from '../../hooks/useRouteWorkspaceId';

// A settings section only the workspace owner opens (useWorkspaceSettingsSections). The api
// refuses its settings to an admin, so an admin who follows a link to it is told who opens it
// instead of waiting on a read that never succeeds.
export default function WorkspaceOwnerSection({
  Section,
}: {
  Section: ComponentType<{ workspaceId: number }>;
}) {
  const t = useTranslations('teams.workspace.ownerOnly');
  const workspaceId = useRouteWorkspaceId();
  const workspace = useWorkspacesQuery().data?.find((entry) => entry.id === workspaceId);
  if (!workspace) return null;
  if (workspace.role !== 'owner') {
    return <EmptyState title={t('title')} description={t('description')} />;
  }
  return <Section workspaceId={workspace.id} />;
}
