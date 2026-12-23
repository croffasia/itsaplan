'use client';

import { ArrowUpRight, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { TeamMember } from '@/lib/api/endpoints/teams';
import { formatDate } from '@/utils/dates';
import Avatar from '@/components/common/Avatar';
import { TableCell, TableRow } from '@/components/ui/table';
import MemberProvisionedBadge from '@/components/common/MemberProvisionedBadge';
import RowAction from '@/components/common/RowAction';
import TeamMemberRoleControl from './TeamMemberRoleControl';

// `onOpen` leads to an agent's settings, and to a person's projects for a reader who runs the
// team. `onRemove` is set for a person; a provisioned membership is dropped at the identity
// provider, so its row does not offer it.
export default function TeamMemberRow({
  member,
  teamId,
  viewerRole,
  self,
  onOpen,
  onRemove,
}: {
  member: TeamMember;
  teamId: number;
  viewerRole: TeamMember['role'];
  self: boolean;
  onOpen?: () => void;
  onRemove?: (member: TeamMember) => void;
}) {
  const t = useTranslations('teams.members');
  const tCommon = useTranslations('common');
  const displayName = member.name || member.email;
  const isAgent = member.agentId != null;
  const provisioned = member.source === 'scim' && member.role === 'member';
  const canRemove = onRemove != null && !self && !provisioned && viewerRole === 'owner';

  return (
    <TableRow className={onOpen ? 'cursor-pointer' : 'hover:bg-transparent'} onClick={onOpen}>
      <TableCell className="px-3 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={displayName} image={member.image} className="size-8 shrink-0 text-[11px]" />
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate text-sm font-medium">
              <span className="truncate">{displayName}</span>
              {provisioned && <MemberProvisionedBadge />}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {isAgent ? `@${member.username}` : member.email}
            </p>
          </div>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <TeamMemberRoleControl
          teamId={teamId}
          member={member}
          viewerRole={viewerRole}
          self={self}
        />
      </TableCell>
      <TableCell className="px-3 py-3 text-sm text-muted-foreground">
        {formatDate(member.joinedAt)}
      </TableCell>
      <TableCell className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end">
          {canRemove && (
            <RowAction
              icon={X}
              label={t('removeAction')}
              destructive
              onClick={() => onRemove(member)}
            />
          )}
          {onOpen && <RowAction icon={ArrowUpRight} label={tCommon('open')} onClick={onOpen} />}
        </div>
      </TableCell>
    </TableRow>
  );
}
