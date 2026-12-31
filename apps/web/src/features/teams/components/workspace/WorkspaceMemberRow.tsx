'use client';

import { ChevronDown } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceMember } from '@/lib/api/endpoints/workspaces';
import Avatar from '@/components/common/Avatar';
import WorkspaceMemberTeamRow from './WorkspaceMemberTeamRow';
import WorkspaceMemberTeamPicker from './WorkspaceMemberTeamPicker';

export default function WorkspaceMemberRow({
  workspaceId,
  member,
  teams,
  self,
  open,
  onToggle,
}: {
  workspaceId: number;
  member: WorkspaceMember;
  teams: Team[];
  self: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('teams');
  const format = useFormatter();
  const name = member.name || member.email;
  const memberships = new Map(member.teams.map((link) => [link.teamId, link]));
  const joined = teams.filter((team) => memberships.has(team.id));
  const destinations = open
    ? teams.filter(
        (team) => (team.role === 'owner' || team.role === 'manager') && !memberships.has(team.id),
      )
    : [];

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-start outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Avatar name={name} image={member.image} className="size-9 text-xs" aria-hidden />
        <span className="grid min-w-0 flex-1 items-center gap-1 sm:grid-cols-2 sm:gap-4">
          <span className="min-w-0">
            <span dir="auto" className="block truncate text-sm font-medium">
              {name}
            </span>
            <span dir="ltr" className="block truncate text-xs text-muted-foreground">
              {member.email}
            </span>
          </span>
          <span dir="auto" className="truncate text-sm text-muted-foreground">
            {joined.length
              ? format.list(
                  joined.map((team) => team.name),
                  { type: 'unit' },
                )
              : t('workspace.members.noTeams')}
          </span>
        </span>
        <ChevronDown className={open ? 'size-4 rotate-180' : 'size-4 text-muted-foreground'} />
      </button>
      {open && (
        <div className="space-y-2 px-4 pb-4 sm:ps-16">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{t('manage.teams')}</h3>
            {destinations.length > 0 && (
              <WorkspaceMemberTeamPicker
                workspaceId={workspaceId}
                member={member}
                teams={destinations}
              />
            )}
          </div>
          {joined.some((team) => team.role === 'member') && (
            <p className="text-xs text-muted-foreground">{t('workspace.members.readOnly')}</p>
          )}
          <ul className="divide-y">
            {joined.map((team) => (
              <WorkspaceMemberTeamRow
                key={team.id}
                team={team}
                member={member}
                membership={memberships.get(team.id)!}
                destinations={destinations}
                self={self}
              />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}
