import { useContext, useMemo } from 'react';
import { ShellCtx } from '@/context/shellContext';
import { projectFeatures, type ProjectFeatureSet } from '@/utils/projectFeatures';

// Which optional sections the active project shows and which estimate kinds its
// issues carry, read from the payload the Shell loads. The project's owner, or an
// owner or manager of its team, toggles the sections in Settings -> General; the
// estimate kinds are set in Settings -> Configuration.
//
// A disabled section is hidden, not blocked: the rows behind it stay and show
// again once it is turned back on. Without a project every section reads as off,
// the same way usePermissions grants nothing until the project is there.
export function useProjectFeatures(): ProjectFeatureSet {
  const detail = useContext(ShellCtx)?.project;
  const project = detail?.project ?? null;
  const merged = detail?.merged != null;
  return useMemo(() => projectFeatures(project, merged), [project, merged]);
}
