'use client';

import { useParams } from 'next/navigation';
import LegacyRedirect from '@/components/common/LegacyRedirect';
import { projectPath, teamPath } from '@/utils/paths';

// /acme/ops opens the team's first project, or its settings when it has none it shows.
export default function Page() {
  const { workspaceSlug, teamRef } = useParams<{ workspaceSlug: string; teamRef: string }>();
  const segment = decodeURIComponent(teamRef);

  return (
    <LegacyRedirect
      resolve={({ projects }) => {
        const ofTeam = projects.filter(
          (project) => project.teamRef === segment || String(project.teamId) === segment,
        );
        const first = ofTeam.find((project) => !project.isHidden) ?? ofTeam[0];
        return first
          ? projectPath(first.workspaceSlug, first.ref)
          : teamPath(workspaceSlug, segment);
      }}
    />
  );
}
