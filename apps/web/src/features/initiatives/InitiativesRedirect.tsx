'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useShell } from '@/context/shellContext';
import { initiativesViewPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { readInitiativesView } from './utils/initiativesView';

// What the initiatives list path opens: the layout last used in this project, with the query
// string `search`, such as the statuses a legacy status tab path stands for. The replace keeps
// the path out of the history, so Back leaves the section instead of redirecting again.
//
// This has to run on the client: the remembered layout is in localStorage, which the server
// render cannot read.
export default function InitiativesRedirect({ search = '' }: { search?: string }) {
  const { project } = useShell();
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const projectKey = project?.project.ref ?? null;

  useEffect(() => {
    if (!projectKey) return;
    router.replace(
      `${initiativesViewPath(ws, projectKey, readInitiativesView(projectKey))}${search}`,
    );
  }, [ws, projectKey, router, search]);

  return null;
}
