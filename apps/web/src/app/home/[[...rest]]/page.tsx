'use client';

import { useParams } from 'next/navigation';
import LegacyRedirect from '@/components/common/LegacyRedirect';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { homePath, homeSectionPath } from '@/utils/paths';

// A legacy /home/… path opens the current workspace's Home (/acme, /acme/-/inbox).
export default function Page() {
  const { rest = [] } = useParams<{ rest?: string[] }>();
  const { data: workspaces } = useWorkspacesQuery();
  const workspace = useCurrentWorkspace();

  // The current workspace is known only once the preferences load, which can be after the lists.
  return (
    <LegacyRedirect
      waiting={!workspace && workspaces?.length !== 0}
      resolve={() =>
        workspace &&
        (rest.length ? homeSectionPath(workspace.slug, rest.join('/')) : homePath(workspace.slug))
      }
    />
  );
}
