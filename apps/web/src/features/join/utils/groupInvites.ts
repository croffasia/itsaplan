import type { ReceivedInvite } from '@/lib/api/endpoints/invites';

export interface InviteGroup {
  id: number;
  name: string;
  color: string | null;
  image: string | null;
  invites: ReceivedInvite[];
}

// The invitations under the workspace each one is to, in the order they arrive.
export function groupInvites(invites: ReceivedInvite[]): InviteGroup[] {
  const groups = new Map<number, InviteGroup>();
  for (const invite of invites) {
    const group = groups.get(invite.workspaceId) ?? {
      id: invite.workspaceId,
      name: invite.workspaceName ?? invite.teamName,
      color: invite.workspaceColor,
      image: invite.workspaceImage,
      invites: [],
    };
    group.invites.push(invite);
    groups.set(invite.workspaceId, group);
  }
  return [...groups.values()];
}
