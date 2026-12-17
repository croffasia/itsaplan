import { useParams } from 'next/navigation';
import type { Team } from '@/lib/api/endpoints/teams';
import { useTeamsQuery } from '@/services/teams.service';
import { namesTeam } from '@/utils/teamSlug';

// The team the path names (/:workspaceSlug/:teamRef/settings), by its slug, its previous slug
// or its id. Null while the list loads and for a team the account is not in.
export function useRouteTeam(): Team | null {
  const { teamRef } = useParams<{ teamRef?: string }>();
  const { data } = useTeamsQuery();
  if (!teamRef) return null;
  const ref = decodeURIComponent(teamRef);
  return data?.find((team) => namesTeam(team, ref)) ?? null;
}
