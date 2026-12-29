import { useEffect, useRef } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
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

type RefusalKey =
  | 'add.alreadyMember'
  | 'add.alreadyInTeam'
  | 'add.alreadyInvited'
  | 'add.domainNotAllowed'
  | 'add.refused';

const REFUSAL_KEY = new Map<string, RefusalKey>([
  ['ALREADY_PROJECT_MEMBER', 'add.alreadyMember'],
  ['ALREADY_TEAM_MEMBER', 'add.alreadyInTeam'],
  ['INVITE_ALREADY_PENDING', 'add.alreadyInvited'],
  ['EMAIL_DOMAIN_NOT_ALLOWED', 'add.domainNotAllowed'],
]);

// Puts people in the project under one role: a member of its team joins straight away,
// an address is invited. A refusal does not undo the others, so the result holds one
// outcome for each target, in their order.
export function useAddMembers(projectKey: string) {
  const t = useTranslations('members');
  const qc = useQueryClient();
  // When the dialog unmounts before the requests settle, it can no longer list
  // refused people inline, so onSuccess toasts them instead.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return useMutation({
    mutationFn: async ({
      targets,
      ...input
    }: {
      targets: ({ userId: string; email: string } | { email: string })[];
      role: MemberRole;
      roleId?: number | null;
    }) => {
      const results = await Promise.allSettled(
        targets.map((target) =>
          'userId' in target
            ? addMember(projectKey, { userId: target.userId, ...input })
            : createInvite(projectKey, { email: target.email, ...input }),
        ),
      );
      return results.map((result, i) => {
        if (result.status === 'fulfilled') {
          return { ok: true as const, invite: result.value ?? null };
        }
        const code = result.reason instanceof ApiError ? (result.reason.code ?? '') : '';
        return {
          ok: false as const,
          refusal: t(REFUSAL_KEY.get(code) ?? 'add.refused', { email: targets[i].email }),
        };
      });
    },
    onSuccess: (outcomes) => {
      void qc.invalidateQueries({ queryKey: qk.members(projectKey) });
      void qc.invalidateQueries({ queryKey: qk.invites(projectKey) });
      void qc.invalidateQueries({ queryKey: qk.anyTeam });

      const accepted = outcomes.filter((one) => one.ok);
      const invites = accepted.flatMap((one) => (one.invite ? [one.invite] : []));
      const added = accepted.length - invites.length;
      const queued = invites.filter((one) => one.emailQueued).length;
      const failed = invites.filter((one) => one.emailFailed).length;
      const unavailable = invites.length - queued - failed;
      if (added > 0) toast.success(t('added', { count: added }));
      if (queued > 0) toast.success(t('invites.emailQueued', { count: queued }));
      if (failed > 0) toast.error(t('invites.emailFailed', { count: failed }));
      if (unavailable > 0) toast.info(t('invites.emailUnavailable', { count: unavailable }));

      if (!mounted.current) {
        const refusals = outcomes.flatMap((one) => (one.ok ? [] : [one.refusal]));
        if (refusals.length === 1) {
          toast.error(refusals[0]);
        } else if (refusals.length > 1) {
          toast.error(t('add.refusedCount', { count: refusals.length }), {
            description: refusals.join('\n'),
            descriptionClassName: 'whitespace-pre-line',
          });
        }
      }
    },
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

// Invites are owner-only on the API; pass enabled=false for a non-owner so the
// list query does not fire a request that would 403.
export function useInvitesQuery(projectKey: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.invites(projectKey ?? ''),
    queryFn: () => listInvites(projectKey!),
    enabled: projectKey != null && enabled,
  });
}

export function useSendInviteEmail(projectKey: string) {
  const t = useTranslations('members.invites');
  return useMutation({
    mutationFn: (inviteId: number) => sendInviteEmail(projectKey, inviteId),
    onSuccess: (result) => {
      if (result.emailQueued) toast.success(t('emailQueued', { count: 1 }));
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
