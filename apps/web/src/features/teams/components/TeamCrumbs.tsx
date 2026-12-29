'use client';

import type { Team } from '@/lib/api/endpoints/teams';
import { useTeamSections } from '../hooks/useTeamSections';
import TeamsPageCrumbs from './TeamsPageCrumbs';

export default function TeamCrumbs({ team }: { team: Team }) {
  const { active } = useTeamSections(team);
  return <TeamsPageCrumbs place={team.name} section={active?.label} />;
}
