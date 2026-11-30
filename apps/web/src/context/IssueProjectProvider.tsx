import { useContext, useMemo, type ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { ShellCtx } from '@/context/shellContext';

// On the All projects board the Shell's project is the merged board. What acts on one
// issue sits under its own project here, so its permissions, sections and fields come
// from that project. Without a project the Shell's stays.
export default function IssueProjectProvider({
  project,
  children,
}: {
  project: ProjectDetail | null;
  children: ReactNode;
}) {
  const shell = useContext(ShellCtx);
  const value = useMemo(
    () => (shell && project && shell.project !== project ? { ...shell, project } : shell),
    [shell, project],
  );
  if (!value) return children;
  return <ShellCtx.Provider value={value}>{children}</ShellCtx.Provider>;
}
