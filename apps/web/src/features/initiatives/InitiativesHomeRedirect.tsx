'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeInitiativesViewPath } from '@/utils/paths';
import { readInitiativesView } from './utils/initiativesView';

// What Home's initiatives path opens: the layout last used under this workspace's Home. The
// replace keeps the path out of the history, so Back leaves the section instead of
// redirecting again.
export default function InitiativesHomeRedirect() {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id;

  useEffect(() => {
    if (workspaceId == null) return;
    router.replace(homeInitiativesViewPath(ws, readInitiativesView(`workspace:${workspaceId}`)));
  }, [ws, workspaceId, router]);

  return null;
}
