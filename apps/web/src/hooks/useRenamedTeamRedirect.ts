'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTeamsQuery } from '@/services/teams.service';

// A Home page whose path names a team, alone (/-/docs/team/ops) or in a project ref
// (/-/notes/ops.MKT/5), sends the team's previous slug on to the same page under its current
// one. True while the teams load or the page moves, so the page does not treat the path as gone.
export function useRenamedTeamRedirect(segment: string | null): boolean {
  const router = useRouter();
  const pathname = usePathname();
  const teams = useTeamsQuery().data;
  const teamRef = segment?.split('.')[0];
  const renamed = teams?.find((team) => team.previousSlug === teamRef);

  useEffect(() => {
    if (!renamed || !segment || !teamRef) return;
    const segments = pathname.split('/');
    const at = segments.lastIndexOf(encodeURIComponent(segment));
    if (at < 0) return;
    segments[at] = encodeURIComponent(renamed.ref + segment.slice(teamRef.length));
    router.replace(segments.join('/'));
  }, [renamed, segment, teamRef, pathname, router]);

  return segment !== null && (!teams || renamed !== undefined);
}
