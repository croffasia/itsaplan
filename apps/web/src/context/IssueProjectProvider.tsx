import { useContext, useMemo, type ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { ShellCtx } from '@/context/shellContext';
import ShellProvider from '@/context/ShellProvider';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { projectPlace } from '@/utils/dialogPlace';

// On a board the Shell's project is several projects merged. What acts on one issue sits
// under the issue's own project here, so its permissions, sections and fields come from
// that project, and its dialogs name it.
export default function IssueProjectProvider({
  project,
  children,
}: {
  project: ProjectDetail;
  children: ReactNode;
}) {
  const shell = useContext(ShellCtx);
  const value = useMemo(
    () => (shell && shell.project !== project ? { ...shell, project } : shell),
    [shell, project],
  );
  if (!value) return children;
  return (
    <ShellProvider value={value}>
      <DialogPlaceProvider value={projectPlace(project.project)}>{children}</DialogPlaceProvider>
    </ShellProvider>
  );
}
