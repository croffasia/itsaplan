import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  listInvites,
  createInvite,
  sendInviteEmail,
  renewInvite,
  deleteInvite,
} from '@/lib/api/endpoints/invites';
import {
  type MemberListParams,
  type MemberRole,
  listMembers,
  listMemberCandidates,
  addMember,
  removeMember,
  setMemberRole,
  setMemberDescription,
} from '@/lib/api/endpoints/members';
import { qk } from '@/services/queryKeys';

// One page of the project's members. The window runs on the server, so the page
// never holds every member of the project; the previous page stays on screen while
// the next one loads.
export function useMembersQuery(projectKey: string | null, params: MemberListParams) {
  return useQuery({
    queryKey: qk.memberPage(projectKey ?? '', params),
    queryFn: () => listMembers(projectKey!, params),
    enabled: projectKey != null,
    placeholderData: keepPreviousData,
  });
}

// The team members who are not in the project yet. Only fetched while the dialog
// that adds one is open.
export function useMemberCandidatesQuery(projectKey: string, enabled = true) {
  return useQuery({
    queryKey: qk.memberCandidates(projectKey),
    queryFn: () => listMemberCandidates(projectKey),
    enabled,
  });
}

// Puts a member of the project's team in the project. Someone outside the team is
// invited by email instead.
export function useAddMember(projectKey: string) {
  const t = useTranslations('members');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { userId: string; role: MemberRole; roleId?: number | null }) =>
      addMember(projectKey, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.members(projectKey) });
      qc.invalidateQueries({ queryKey: qk.anyTeam });
      toast.success(t('added'));
    },
    // The add dialog shows why the person was refused under its picker, so opt out
    // of the global error toast.
    meta: { suppressErrorToast: true },
  });
}

// A project that refuses the person does not undo the ones that took them.
export function useAddToProjects() {
  const t = useTranslations('teams.memberProjects');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      projectKeys,
      ...input
    }: {
      projectKeys: string[];
      userId: string;
      role: MemberRole;
      roleId?: number | null;
    }) => {
      const results = await Promise.allSettled(projectKeys.map((key) => addMember(key, input)));
      const refused = results.find((result) => result.status === 'rejected');
      if (refused) throw refused.reason;
    },
    onSuccess: (_data, { projectKeys }) => {
      toast.success(t('added', { count: projectKeys.length }));
    },
    onSettled: (_data, _error, { projectKeys }) => {
      for (const key of projectKeys) void qc.invalidateQueries({ queryKey: qk.members(key) });
      void qc.invalidateQueries({ queryKey: qk.anyTeam });
    },
  });
}

export function useRemoveMember(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => removeMember(projectKey, userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.members(projectKey) });
      qc.invalidateQueries({ queryKey: qk.anyTeam });
    },
  });
}

// Set a member's role. role 'owner' promotes to owner; role 'member' assigns a custom
// role by roleId (null resets to the default role).
export function useSetMemberRole(projectKey: string) {
  const t = useTranslations('members');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      role,
      roleId,
    }: {
      userId: string;
      role: MemberRole;
      roleId?: number | null;
    }) => setMemberRole(projectKey, userId, { role, roleId }),
    onSuccess: (_data, { role }) => {
      qc.invalidateQueries({ queryKey: qk.members(projectKey) });
      qc.invalidateQueries({ queryKey: qk.anyTeam });
      toast.success(t(role === 'owner' ? 'promoted' : 'roleUpdated'));
    },
  });
}

// Set what a member does in the project.
export function useSetMemberDescription(projectKey: string) {
  const t = useTranslations('members');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, description }: { userId: string; description: string }) =>
      setMemberDescription(projectKey, userId, description),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.members(projectKey) });
      qc.invalidateQueries({ queryKey: qk.anyTeam });
      toast.success(t('descriptionUpdated'));
    },
  });
}

// Listing invites needs member invite read on the API; pass enabled=false for anyone
// without it so the list query does not fire a request that would 403.
export function useInvitesQuery(projectKey: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.invites(projectKey ?? ''),
    queryFn: () => listInvites(projectKey!),
    enabled: projectKey != null && enabled,
  });
}

export function useCreateInvite(projectKey: string) {
  const t = useTranslations('members.invites');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; role: MemberRole; roleId?: number | null }) =>
      createInvite(projectKey, input),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: qk.invites(projectKey) });
      if (result.emailQueued) toast.success(t('emailQueued'));
      else if (result.emailFailed) toast.error(t('emailFailed'));
      else toast.info(t('emailUnavailable'));
    },
    // As with useAddMember: the add dialog owns the error UI.
    meta: { suppressErrorToast: true },
  });
}

export function useSendInviteEmail(projectKey: string) {
  const t = useTranslations('members.invites');
  return useMutation({
    mutationFn: (inviteId: number) => sendInviteEmail(projectKey, inviteId),
    onSuccess: (result) => {
      if (result.emailQueued) toast.success(t('emailQueued'));
      else toast.info(t('resendUnavailable'));
    },
  });
}

export function useRenewInvite(projectKey: string) {
  const t = useTranslations('members.invites');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: number) => renewInvite(projectKey, inviteId),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: qk.invites(projectKey) });
      if (result.emailQueued) toast.success(t('renewed'));
      else if (result.emailFailed) toast.error(t('renewedEmailFailed'));
      else toast.info(t('renewedNoEmail'));
    },
  });
}

export function useDeleteInvite(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: number) => deleteInvite(projectKey, inviteId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.invites(projectKey) }),
  });
}
