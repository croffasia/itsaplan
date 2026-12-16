import type { ReactNode } from 'react';
import WorkspaceRoute from '@/components/layout/WorkspaceRoute';

export default function Layout({ children }: { children: ReactNode }) {
  return <WorkspaceRoute>{children}</WorkspaceRoute>;
}
