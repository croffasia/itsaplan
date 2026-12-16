'use client';

import { useParams } from 'next/navigation';
import LegacyRedirect from '@/components/common/LegacyRedirect';
import { workspacePath } from '@/utils/paths';

// A legacy /workspaces/:id/… path opens the workspace's settings at /<slug>/settings/….
export default function Page() {
  const { workspaceId, rest = [] } = useParams<{ workspaceId: string; rest?: string[] }>();

  return (
    <LegacyRedirect
      resolve={({ workspaces }) => {
        const workspace = workspaces.find((entry) => String(entry.id) === workspaceId);
        return workspace && workspacePath(workspace.slug, rest.join('/'));
      }}
    />
  );
}
