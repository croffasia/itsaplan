import { useMemo, type ReactNode } from 'react';
import { ProjectAccessCtx, ShellCtx, type ShellContext } from '@/context/shellContext';

export default function ShellProvider({
  value,
  children,
}: {
  value: ShellContext;
  children: ReactNode;
}) {
  const viewer = value.project?.viewer;
  const permissions = value.project?.permissions;
  const access = useMemo(
    () => (viewer && permissions ? { viewer, permissions } : null),
    [viewer, permissions],
  );
  return (
    <ShellCtx.Provider value={value}>
      <ProjectAccessCtx.Provider value={access}>{children}</ProjectAccessCtx.Provider>
    </ShellCtx.Provider>
  );
}
