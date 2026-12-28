'use client';

import TeamApprovalsSection from '@/features/teams/components/approvals/TeamApprovalsSection';
import { useRouteTeam } from '@/features/teams/hooks/useRouteTeam';

export default function Page() {
  const team = useRouteTeam();
  return team && <TeamApprovalsSection teamId={team.id} />;
}
