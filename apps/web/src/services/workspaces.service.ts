import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addWorkspaceAdmin,
  addWorkspaceMemberTeam,
  createWorkspaceScimToken,
  deleteWorkspace,
  getWorkspace,
  getWorkspaceScim,
  listWorkspaceManagerCandidates,
  listWorkspaceManagers,
  listWorkspaceMembers,
  listWorkspaceProjectOptions,
  listWorkspaceScimGroups,
  listWorkspaces,
  removeWorkspaceAdmin,
  removeWorkspaceAvatar,
  setWorkspaceScimGroupMappings,
  updateWorkspace,
  uploadWorkspaceAvatar,
  type WorkspaceManager,
  type WorkspaceMemberParams,
  type WorkspaceMemberTeamInput,
  type WorkspacePatch,
  type WorkspaceSummary,
  updateWorkspaceScim,
  getWorkspaceSlackSettings,
  updateWorkspaceSlackSettings,
  type WorkspaceSlackSettingsPatch,
  getWorkspaceDiscordSettings,
  updateWorkspaceDiscordSettings,
  type WorkspaceDiscordSettingsPatch,
} from '@/lib/api/endpoints/workspaces';
import {
  getWorkspaceNotificationSettings,
  moveNotificationSettings,
  setWorkspaceNotificationSettings,
  type NotificationSettingsPatch,
  type WorkspaceNotificationSettings,
} from '@/lib/api/endpoints/notificationSettings';
import { qk } from '@/services/queryKeys';
import { invalidateRemovedTeamMember } from '@/services/teams.service';
import { releaseCachedSlug } from '@/services/slugs.service';

export function useWorkspacesQuery() {
  return useQuery({ queryKey: qk.workspaces, queryFn: () => listWorkspaces() });
}

export function useWorkspaceQuery(workspaceId: number) {
  return useQuery({
    queryKey: qk.workspace(workspaceId),
    queryFn: () => getWorkspace(workspaceId),
  });
}

export function useUpdateWorkspace(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: WorkspacePatch) => updateWorkspace(workspaceId, patch),
    onSuccess: (workspace, patch) => {
      if (patch.slug) releaseCachedSlug(qc, workspace.slug);
      qc.setQueryData(qk.workspace(workspaceId), workspace);
      // At once, so a page moved to a new slug finds the workspace before the list is read again.
      qc.setQueryData<WorkspaceSummary[]>(qk.workspaces, (list) =>
        list?.map((one) =>
          one.id === workspaceId
            ? {
                ...one,
                slug: workspace.slug,
                previousSlug: workspace.previousSlug,
                name: workspace.name,
                color: workspace.color,
              }
            : one,
        ),
      );
      void qc.invalidateQueries({ queryKey: qk.workspaces });
      const responderIds = patch.joinRequestResponderIds;
      if (responderIds) {
        qc.setQueryData<WorkspaceManager[]>(qk.workspaceManagers(workspaceId), (list) =>
          list?.map((one) => ({ ...one, answersJoinRequests: responderIds.includes(one.userId) })),
        );
      }
      // Teams and projects carry the slug in their links. Read again even where no page
      // shows them now, so the next page that does gets no link to the old slug.
      if (patch.slug) {
        void qc.invalidateQueries({ queryKey: qk.teams, refetchType: 'all' });
        void qc.invalidateQueries({ queryKey: qk.projects, refetchType: 'all' });
      }
    },
  });
}

// AvatarUpload runs these calls as its own mutations, which toast the result.
export function useWorkspaceAvatar(workspaceId: number) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.workspace(workspaceId) }),
      qc.invalidateQueries({ queryKey: qk.workspaces }),
    ]);
  return {
    upload: async (file: File) => {
      await uploadWorkspaceAvatar(workspaceId, file);
      await refresh();
    },
    remove: async () => {
      await removeWorkspaceAvatar(workspaceId);
      await refresh();
    },
  };
}

// Its teams go with it, so the team list changes as well as the workspace list.
export function useDeleteWorkspace(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteWorkspace(workspaceId),
    onSuccess: () => {
      qc.removeQueries({ queryKey: qk.workspace(workspaceId) });
      void qc.invalidateQueries({ queryKey: qk.workspaces });
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}

export function useWorkspaceMembersQuery(workspaceId: number, params: WorkspaceMemberParams) {
  return useQuery({
    queryKey: qk.workspaceMembers(workspaceId, params),
    queryFn: () => listWorkspaceMembers(workspaceId, params),
  });
}

export function useAddWorkspaceMemberTeam(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: WorkspaceMemberTeamInput) => addWorkspaceMemberTeam(workspaceId, input),
    onSuccess: (_, { teamId, fromTeamId }) => {
      void qc.invalidateQueries({ queryKey: qk.teams });
      void qc.invalidateQueries({ queryKey: qk.team(teamId) });
      void qc.invalidateQueries({ queryKey: qk.teamInvites(teamId) });
      if (fromTeamId != null) invalidateRemovedTeamMember(qc, fromTeamId);
      // Project pickers list people from their team, including newly added members.
      void qc.invalidateQueries({ queryKey: qk.anyMembers });
      void qc.invalidateQueries({ queryKey: qk.workspace(workspaceId) });
    },
  });
}

export function useWorkspaceManagersQuery(workspaceId: number) {
  return useQuery({
    queryKey: qk.workspaceManagers(workspaceId),
    queryFn: () => listWorkspaceManagers(workspaceId),
  });
}

export function useWorkspaceManagerCandidatesQuery(workspaceId: number, search: string) {
  return useQuery({
    queryKey: qk.workspaceManagerCandidates(workspaceId, search),
    queryFn: () => listWorkspaceManagerCandidates(workspaceId, search),
    placeholderData: keepPreviousData,
  });
}

// The manager list, the candidates and the counter on the workspace all change with it.
function useManagerMutation<T>(workspaceId: number, write: (userId: string) => Promise<T>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.workspace(workspaceId) });
      // An admin with no team leaves the directory when their grant ends.
      void qc.invalidateQueries({ queryKey: qk.workspaceMembers(workspaceId) });
    },
  });
}

export function useAddWorkspaceAdmin(workspaceId: number) {
  return useManagerMutation(workspaceId, (userId) => addWorkspaceAdmin(workspaceId, userId));
}

export function useRemoveWorkspaceAdmin(workspaceId: number) {
  return useManagerMutation(workspaceId, (userId) => removeWorkspaceAdmin(workspaceId, userId));
}

// SCIM provisioning: the token an identity provider authenticates with, and what the
// groups it pushes grant. A workspace's, or the instance's in god mode for null.
export function useWorkspaceScimQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.scim(workspaceId),
    queryFn: () => getWorkspaceScim(workspaceId),
  });
}

export function useUpdateWorkspaceScim(workspaceId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { enabled: boolean }) => updateWorkspaceScim(workspaceId, patch),
    onSuccess: (data) => qc.setQueryData(qk.scim(workspaceId), data),
  });
}

export function useCreateWorkspaceScimToken(workspaceId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => createWorkspaceScimToken(workspaceId),
    // The response is the token itself, not the settings, so the redacted view has
    // to be refetched for its new prefix.
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.scim(workspaceId), exact: true }),
  });
}

export function useWorkspaceScimGroupsQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.scimGroups(workspaceId),
    queryFn: () => listWorkspaceScimGroups(workspaceId),
  });
}

export function useSetWorkspaceScimGroupMappings(workspaceId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      groupId: string;
      mappings: { projectId: number; role: 'owner' | 'member'; roleId: number | null }[];
    }) => setWorkspaceScimGroupMappings(workspaceId, input.groupId, input.mappings),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.scimGroups(workspaceId) }),
  });
}

// Every project a group may grant, for the group mapping picker.
export function useWorkspaceProjectOptionsQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.scimProjects(workspaceId),
    queryFn: () => listWorkspaceProjectOptions(workspaceId),
  });
}

// The email provider and Telegram bot of the workspace.
export function useWorkspaceNotificationSettingsQuery(workspaceId: number) {
  return useQuery({
    queryKey: qk.workspaceNotifications(workspaceId),
    queryFn: () => getWorkspaceNotificationSettings(workspaceId),
  });
}

// A write changes which bot writes to the members, so their accounts refetch.
function useNotificationSettingsWritten(workspaceId: number) {
  const qc = useQueryClient();
  return (data: WorkspaceNotificationSettings) => {
    qc.setQueryData(qk.workspaceNotifications(workspaceId), data);
    void qc.invalidateQueries({ queryKey: qk.telegramAccounts });
    void qc.invalidateQueries({ queryKey: qk.notificationPreferences });
  };
}

export function useUpdateWorkspaceNotificationSettings(workspaceId: number) {
  const written = useNotificationSettingsWritten(workspaceId);
  return useMutation({
    mutationFn: (patch: NotificationSettingsPatch) =>
      setWorkspaceNotificationSettings(workspaceId, patch),
    onSuccess: written,
  });
}

export function useMoveNotificationSettings(workspaceId: number) {
  const qc = useQueryClient();
  const written = useNotificationSettingsWritten(workspaceId);
  return useMutation({
    mutationFn: (teamId: number) => moveNotificationSettings(workspaceId, teamId),
    onSuccess: (data) => {
      written(data);
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}

// The Slack app the workspace's notifications go through. Saving it changes where the
// projects' Slack notifications go, so the members' accounts refetch.
export function useWorkspaceSlackSettingsQuery(workspaceId: number) {
  return useQuery({
    queryKey: qk.workspaceSlack(workspaceId),
    queryFn: () => getWorkspaceSlackSettings(workspaceId),
  });
}

export function useUpdateWorkspaceSlackSettings(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: WorkspaceSlackSettingsPatch) =>
      updateWorkspaceSlackSettings(workspaceId, patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.workspaceSlack(workspaceId), data);
      void qc.invalidateQueries({ queryKey: qk.slackAccounts });
      void qc.invalidateQueries({ queryKey: qk.notificationPreferences });
    },
  });
}

// The Discord application the workspace's notifications go through, the same way.
export function useWorkspaceDiscordSettingsQuery(workspaceId: number) {
  return useQuery({
    queryKey: qk.workspaceDiscord(workspaceId),
    queryFn: () => getWorkspaceDiscordSettings(workspaceId),
  });
}

export function useUpdateWorkspaceDiscordSettings(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: WorkspaceDiscordSettingsPatch) =>
      updateWorkspaceDiscordSettings(workspaceId, patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.workspaceDiscord(workspaceId), data);
      void qc.invalidateQueries({ queryKey: qk.discordAccount });
      void qc.invalidateQueries({ queryKey: qk.notificationPreferences });
    },
  });
}
