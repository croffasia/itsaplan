'use client';

import { useTranslations } from 'next-intl';
import type { JoinableWorkspace } from '@/lib/api/endpoints/joinRequests';
import type { InviteGroup } from '../utils/groupInvites';
import JoinInviteRow from './JoinInviteRow';
import JoinWorkspaceRow from './JoinWorkspaceRow';

// The workspaces with invitations, each over its invitations, then the ones to ask to join.
export default function JoinStartList({
  groups,
  skipped,
  onToggleInvite,
  workspaces,
  asked,
  onToggleWorkspace,
  busy,
}: {
  groups: InviteGroup[];
  skipped: Set<string>;
  onToggleInvite: (token: string, checked: boolean) => void;
  workspaces: JoinableWorkspace[];
  asked: Map<number, JoinableWorkspace>;
  onToggleWorkspace: (workspace: JoinableWorkspace, checked: boolean) => void;
  busy: boolean;
}) {
  const t = useTranslations('invite.start');
  return (
    <ul aria-label={t('workspaces')} className="mt-3">
      {groups.map((group) => (
        <JoinWorkspaceRow
          key={`invited-${group.id}`}
          name={group.name}
          color={group.color}
          image={group.image}
          checked={group.invites.some((invite) => !skipped.has(invite.token))}
          label={group.name}
        >
          {group.invites.map((invite) => (
            <JoinInviteRow
              key={invite.token}
              invite={invite}
              checked={!skipped.has(invite.token)}
              disabled={busy}
              onCheckedChange={(checked) => onToggleInvite(invite.token, checked)}
            />
          ))}
        </JoinWorkspaceRow>
      ))}
      {workspaces.map((workspace) =>
        workspace.requested ? (
          <JoinWorkspaceRow
            key={workspace.id}
            name={workspace.name}
            color={workspace.color}
            image={workspace.image}
            checked
            label={workspace.name}
            status={t('requested')}
          />
        ) : (
          <JoinWorkspaceRow
            key={workspace.id}
            name={workspace.name}
            color={workspace.color}
            image={workspace.image}
            checked={asked.has(workspace.id)}
            label={t('askLabel', { name: workspace.name })}
            status={asked.has(workspace.id) ? t('askToJoin') : undefined}
            disabled={busy}
            onCheckedChange={(checked) => onToggleWorkspace(workspace, checked)}
          />
        ),
      )}
    </ul>
  );
}
