'use client';

import ReleasesPage from '@/features/releases/ReleasesPage';
import { useRouteTeam } from '@/features/teams/hooks/useRouteTeam';

export default function Page() {
  const team = useRouteTeam();
  return team && <ReleasesPage key={team.id} teamId={team.id} />;
}
