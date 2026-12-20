'use client';

import type { ReactNode } from 'react';
import RunnerQueuePage from '@/features/runner-queue/RunnerQueuePage';
import { workspaceQueueScope } from '@/features/runner-queue/utils/queueScopes';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';

// The runs of every team's projects. The list is the layout, as in a project.
export default function Layout({ children }: { children: ReactNode }) {
  const workspace = useCurrentWorkspace();
  return (
    workspace && (
      <RunnerQueuePage scope={workspaceQueueScope(workspace)}>{children}</RunnerQueuePage>
    )
  );
}
