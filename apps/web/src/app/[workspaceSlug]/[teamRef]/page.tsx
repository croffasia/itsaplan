'use client';

import { useParams } from 'next/navigation';
import LegacyRedirect from '@/components/common/LegacyRedirect';
import { projectPath, teamPath } from '@/utils/paths';

// /acme/ops opens the team's first shown project, else its first hidden one, else its settings.
export default function Page() {
  const { workspaceSlug, teamRef } = useParams<{ workspaceSlug: string; teamRef: string }>();
  const segment = decodeURIComponent(teamRef);

  return (
    <LegacyRedirect
      resolve={({ projects, teams }) => {
        const renamed = teams.find((team) => team.previousSlug === segment);
        const ofTeam = projects.filter(
          (project) =>
            project.teamRef === segment ||
            String(project.teamId) === segment ||
            project.teamId === renamed?.id,
        );
        const first = ofTeam.find((project) => !project.isHidden) ?? ofTeam[0];
        return first
          ? projectPath(first.workspaceSlug, first.ref)
          : teamPath(workspaceSlug, segment);
      }}
    />
  );
}
