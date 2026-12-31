import {
  keepPreviousData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import {
  type InviteTeamRole,
  listTeamInvites,
  listInviteCandidates,
  createTeamInvite,
  renewTeamInvite,
  sendTeamInviteEmail,
  deleteTeamInvite,
} from '@/lib/api/endpoints/invites';
import type { MemberKind, MemberListParams } from '@/lib/api/endpoints/members';
import { getInviteSearch } from '@/lib/api/endpoints/settings';
import {
  type TeamProjectListParams,
  type Team,
  type TeamRole,
  listTeams,
  getTeam,
  listTeamMembers,
  listTeamMemberProjects,
  listTeamProjects,
  listTeamProjectOptions,
  getTeamProject,
  listTeamProjectMembers,
  updateTeamMcp,
  getTeamProjectDefaults,
  updateTeamProjectDefaults,
  createTeam,
  updateTeam,
  uploadTeamAvatar,
  removeTeamAvatar,
  setTeamMemberRole,
  removeTeamMember,
  deleteTeam,
  leaveTeam,
} from '@/lib/api/endpoints/teams';
import { nextPageParam } from '@/lib/api/core/paging';
import {
  type NotificationSettingsPatch,
  getNotificationSettings,
  removeNotificationSettings,
  setNotificationSettings,
} from '@/lib/api/endpoints/notificationSettings';
import { DEFAULT_PAGE_SIZE } from '@/hooks/usePaging';
import { qk } from '@/services/queryKeys';
import { releaseCachedSlug } from '@/services/slugs.service';

export function useTeamsQuery() {
  return useQuery({ queryKey: qk.teams, queryFn: () => listTeams() });
}

// The team a page is on, out of the list its rail already reads: its name, the
// caller's rank in it and how much it holds. No request of its own.
export function useTeam(teamId: number): Team | null {
  const { data } = useTeamsQuery();
  return data?.find((team) => team.id === teamId) ?? null;
}

// What the caller may do with the resources the team holds. Read on its own because
// resolving it for a plain member costs a query per team, which the list avoids.
export function useTeamQuery(teamId: number) {
  return useQuery({ queryKey: qk.team(teamId), queryFn: () => getTeam(teamId) });
}

// One page of a team's members. The search and the window run on the server, so the
// section holds a page rather than every member of the team. The previous page stays
// on screen while the next one loads.
export function useTeamMembersQuery(teamId: number, params: MemberListParams) {
  return useQuery({
    queryKey: qk.teamMembers(teamId, params),
    queryFn: () => listTeamMembers(teamId, params),
    placeholderData: keepPreviousData,
  });
}

export function useTeamMemberProjectsQuery(teamId: number, userId: string) {
  return useQuery({
    queryKey: qk.teamMemberProjects(teamId, userId),
    queryFn: () => listTeamMemberProjects(teamId, userId),
  });
}

// One page of the projects the team owns. The search and the window run on the
// server, so the section never loads every project of the team; the previous page
// stays on screen while the next one loads.
export function useTeamProjectsQuery(teamId: number, params: TeamProjectListParams) {
  return useQuery({
    queryKey: qk.teamProjects(teamId, params),
    queryFn: () => listTeamProjects(teamId, params),
    placeholderData: keepPreviousData,
  });
}

// Every project the reader has in the team, for the pickers and switches that act on all
// of them rather than on a page. Null skips the request.
export function useTeamProjectOptionsQuery(teamId: number | null) {
  return useQuery({
    queryKey: qk.teamProjectOptions(teamId ?? 0),
    queryFn: () => listTeamProjectOptions(teamId!),
    enabled: teamId != null,
  });
}

// One project the team owns. Fetched when the project's row is opened, so a team
// with many projects loads no stats it does not show.
export function useTeamProjectQuery(teamId: number, projectId: number) {
  return useQuery({
    queryKey: qk.teamProject(teamId, projectId),
    queryFn: () => getTeamProject(teamId, projectId),
  });
}

// That project's members, a page at a time, read as "show more": the panel appends
// each page to the ones before it. The search and the window run on the server, so
// the panel never loads every member of the project.
export function useTeamProjectMembersQuery(
  teamId: number,
  projectId: number,
  filters: { search?: string; kind: MemberKind },
  pageSize = DEFAULT_PAGE_SIZE,
) {
  return useInfiniteQuery({
    queryKey: qk.teamProjectMembers(teamId, projectId, { ...filters, pageSize }),
    queryFn: ({ pageParam }) =>
      listTeamProjectMembers(teamId, projectId, { ...filters, page: pageParam, pageSize }),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
  });
}

// The team's MCP switch and which of its projects the reach covers, written by an
// owner or a manager.
export function useUpdateTeamMcp(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: {
      enabled?: boolean;
      projects?: { projectId: number; enabled: boolean }[];
    }) => updateTeamMcp(teamId, patch),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.teams });
      void qc.invalidateQueries({ queryKey: qk.anyTeamProjects(teamId) });
      void qc.invalidateQueries({ queryKey: qk.projects });
      // A project's own MCP page reads the state off the project scaffold, which is
      // cached per project key.
      void qc.invalidateQueries({ queryKey: qk.anyProject });
    },
  });
}

export function useTeamProjectDefaultsQuery(teamId: number | null) {
  return useQuery({
    queryKey: qk.teamProjectDefaults(teamId ?? 0),
    queryFn: () => getTeamProjectDefaults(teamId!),
    enabled: teamId != null,
  });
}

// Every write of one team's defaults shares this key, so each switch can wait on the others:
// a write sends the whole list.
export const teamProjectDefaultsMutationKey = (teamId: number) =>
  ['team-project-defaults', teamId] as const;

export function useUpdateTeamProjectDefaults(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: teamProjectDefaultsMutationKey(teamId),
    mutationFn: (defaultAgentIds: number[]) => updateTeamProjectDefaults(teamId, defaultAgentIds),
    onSuccess: (defaults) => {
      qc.setQueryData(qk.teamProjectDefaults(teamId), defaults);
      void qc.invalidateQueries({ queryKey: qk.workspaceAiAgents });
    },
  });
}

export function useCreateTeam() {
  const qc = useQueryClient();
  const uploadAvatar = useMutation({
    mutationFn: ({ teamId, file }: { teamId: number; file: File }) =>
      uploadTeamAvatar(teamId, file),
  });
  return useMutation({
    mutationFn: async ({
      avatar,
      ...input
    }: Parameters<typeof createTeam>[0] & { avatar: File | null }) => {
      const team = await createTeam(input);
      if (!avatar) return team;
      // The team exists by now, so a failed upload is toasted and does not fail the creation.
      const uploaded = await uploadAvatar
        .mutateAsync({ teamId: team.id, file: avatar })
        .catch(() => null);
      return uploaded ? { ...team, image: uploaded.image } : team;
    },
    onSuccess: (team) => {
      if (team.slug) releaseCachedSlug(qc, team.slug);
      // Put the team in the cached list right away so the switcher shows it before
      // the refetch lands; it has no projects yet, so the project list stays.
      qc.setQueryData<Team[]>(qk.teams, (prev) => (prev ? [...prev, team] : [team]));
      void qc.invalidateQueries({ queryKey: qk.teams });
      // The access names the teams an agent can be created in.
      void qc.invalidateQueries({ queryKey: qk.agentAccess(team.workspaceId) });
    },
  });
}

// AvatarUpload runs these calls as its own mutations, which toast the result. The project
// list carries the team's image for the marks drawn from a project.
export function useTeamAvatar(teamId: number) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.teams }),
      qc.invalidateQueries({ queryKey: qk.team(teamId) }),
      qc.invalidateQueries({ queryKey: qk.projects }),
    ]);
  return {
    upload: async (file: File) => {
      await uploadTeamAvatar(teamId, file);
      await refresh();
    },
    remove: async () => {
      await removeTeamAvatar(teamId);
      await refresh();
    },
  };
}

export function useUpdateTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { teamId: number; name?: string; slug?: string }) =>
      updateTeam(input.teamId, { name: input.name, slug: input.slug }),
    onSuccess: (team) => {
      if (team.slug) releaseCachedSlug(qc, team.slug);
      // The caller moves to the new slug right away; a list still holding the old one
      // would not find the team on that path.
      qc.setQueryData<Team[]>(qk.teams, (prev) =>
        prev?.map((entry) => (entry.id === team.id ? team : entry)),
      );
      void qc.invalidateQueries({ queryKey: qk.teams });
      void qc.invalidateQueries({ queryKey: qk.team(team.id) });
      // The project list carries the team's name, which the switcher groups by, and
      // its ref, which every project path starts with. The favorites link by that ref.
      void qc.invalidateQueries({ queryKey: qk.projects });
      void qc.invalidateQueries({ queryKey: qk.anyFavorites });
    },
  });
}

// The rank a member holds in the team, written by an owner or a manager. The whole
// team subtree carries it — its member pages and the leads on its detail — and the
// team list carries how many owners it has.
export function useSetTeamMemberRole(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { userId: string; role: TeamRole }) =>
      setTeamMemberRole(teamId, input.userId, input.role),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.team(teamId) });
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}

// Moving or removing a member also revokes invites they sent and clears auto-assignments.
export function invalidateRemovedTeamMember(qc: QueryClient, teamId: number) {
  void qc.invalidateQueries({ queryKey: qk.team(teamId) });
  void qc.invalidateQueries({ queryKey: qk.teamInvites(teamId) });
  void qc.invalidateQueries({ queryKey: qk.anyInvites });
  void qc.invalidateQueries({ queryKey: qk.anyRoleUsage });
  void qc.invalidateQueries({ queryKey: qk.anyProject });
}

export function useRemoveTeamMember(teamId: number, workspaceId: number | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => removeTeamMember(teamId, userId),
    onSuccess: () => {
      invalidateRemovedTeamMember(qc, teamId);
      void qc.invalidateQueries({ queryKey: qk.teams });
      void qc.invalidateQueries({ queryKey: qk.anyMembers });
      // Only people in a team can become workspace admins.
      if (workspaceId != null)
        void qc.invalidateQueries({ queryKey: qk.workspaceManagers(workspaceId) });
    },
  });
}

export function useDeleteTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (teamId: number) => deleteTeam(teamId),
    onSuccess: (_result, teamId) => {
      qc.setQueryData<Team[]>(qk.teams, (prev) => prev?.filter((t) => t.id !== teamId));
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}

// Leaving a team takes the caller's projects in it with them, so the project list is
// refreshed along with the teams.
export function useLeaveTeam() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (teamId: number) => leaveTeam(teamId),
    onSuccess: (_result, teamId) => {
      qc.setQueryData<Team[]>(qk.teams, (prev) => prev?.filter((t) => t.id !== teamId));
      void qc.invalidateQueries({ queryKey: qk.teams });
      void qc.invalidateQueries({ queryKey: qk.projects });
    },
  });
}

// The invites of a team: the ones into the team itself and the ones into its
// projects. Only an owner or a manager may read them, so pass enabled=false for a
// plain member to keep the request from 403-ing.
export function useTeamInvitesQuery(teamId: number, enabled = true) {
  return useQuery({
    queryKey: qk.teamInvites(teamId),
    queryFn: () => listTeamInvites(teamId),
    enabled,
  });
}

export function useInviteSearchQuery() {
  return useQuery({ queryKey: qk.inviteSearch, queryFn: () => getInviteSearch() });
}

// The API answers only a search of at least 2 characters.
export function useInviteCandidatesQuery(teamId: number, search: string) {
  return useQuery({
    queryKey: qk.inviteCandidates(teamId, search),
    queryFn: () => listInviteCandidates(teamId, search),
    enabled: search.length >= 2,
    placeholderData: keepPreviousData,
  });
}

// The invite dialog shows the reason under its address field, so this mutation opts
// out of the global error toast.
export function useCreateTeamInvite(teamId: number) {
  const t = useTranslations('members.invites');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; role: InviteTeamRole }) => createTeamInvite(teamId, input),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: qk.teamInvites(teamId) });
      if (result.emailQueued) toast.success(t('emailQueued', { count: 1 }));
      else if (result.emailFailed) toast.error(t('emailFailed', { count: 1 }));
      else toast.info(t('emailUnavailable', { count: 1 }));
    },
    meta: { suppressErrorToast: true },
  });
}

export function useSendTeamInviteEmail(teamId: number) {
  const t = useTranslations('members.invites');
  return useMutation({
    mutationFn: (inviteId: number) => sendTeamInviteEmail(teamId, inviteId),
    onSuccess: (result) => {
      if (result.emailQueued) toast.success(t('emailQueued', { count: 1 }));
      else toast.info(t('resendUnavailable'));
    },
  });
}

export function useRenewTeamInvite(teamId: number) {
  const t = useTranslations('members.invites');
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: number) => renewTeamInvite(teamId, inviteId),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: qk.teamInvites(teamId) });
      if (result.emailQueued) toast.success(t('renewed'));
      else if (result.emailFailed) toast.error(t('renewedEmailFailed'));
      else toast.info(t('renewedNoEmail'));
    },
  });
}

export function useDeleteTeamInvite(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteId: number) => deleteTeamInvite(teamId, inviteId),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.teamInvites(teamId) }),
  });
}

// The team's notification provider credentials, read and changed by its owner alone,
// so pass null for anyone else to skip the request. A write returns the redacted
// result, which replaces the cache directly.
export function useNotificationSettingsQuery(teamId: number | null) {
  return useQuery({
    queryKey: qk.notificationSettings(teamId ?? 0),
    queryFn: () => getNotificationSettings(teamId!),
    enabled: teamId != null,
  });
}

export function useUpdateNotificationSettings(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NotificationSettingsPatch) => setNotificationSettings(teamId, input),
    onSuccess: (data) => qc.setQueryData(qk.notificationSettings(teamId), data),
  });
}

// The team list says which teams have settings of their own, and the members may now be
// written to by another bot.
export function useRemoveNotificationSettings(team: Team) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => removeNotificationSettings(team.id),
    onSuccess: async () => {
      void qc.invalidateQueries({ queryKey: qk.workspaceNotifications(team.workspaceId) });
      void qc.invalidateQueries({ queryKey: qk.telegramAccounts });
      void qc.invalidateQueries({ queryKey: qk.notificationPreferences });
      await qc.invalidateQueries({ queryKey: qk.teams });
      qc.removeQueries({ queryKey: qk.notificationSettings(team.id) });
    },
  });
}
