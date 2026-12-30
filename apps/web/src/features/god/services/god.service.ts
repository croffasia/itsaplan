'use client';

import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { StorageSettingsPatch } from '@/lib/api/endpoints/settings';
import type { ProjectDefaults } from '@/lib/api/endpoints/projects';
import { nextPageParam, type PageParams } from '@/lib/api/core/paging';
import { DEFAULT_PAGE_SIZE } from '@/hooks/usePaging';
import {
  type AgentSettings,
  type InstanceAuthSettingsPatch,
  type InstanceEmailSettingsPatch,
  type InstanceGoogleSettingsPatch,
  type InstanceOidcSettingsPatch,
  type InstanceTelegramSettingsPatch,
  type InstanceOnlyOfficeSettingsPatch,
  type InstanceUserKind,
  type EmailDraft,
  type EmailTemplatesBody,
  type SharingSettings,
  type ApiDocsSettings,
  type ApiKeySettingsBody,
  type JobSettingsPatch,
  getInstanceAuthSettings,
  listJoinTargets,
  updateInstanceAuthSettings,
  getInstanceEmailSettings,
  updateInstanceEmailSettings,
  testInstanceEmailSettings,
  getInstanceGoogleSettings,
  updateInstanceGoogleSettings,
  getInstanceOidcSettings,
  updateInstanceOidcSettings,
  getInstanceTelegramSettings,
  getInstanceOnlyOfficeSettings,
  updateInstanceOnlyOfficeSettings,
  getInstanceSlackSettings,
  updateInstanceSlackSettings,
  type InstanceSlackSettingsPatch,
  getInstanceDiscordSettings,
  updateInstanceDiscordSettings,
  type InstanceDiscordSettingsPatch,
  updateInstanceTelegramSettings,
  getInstanceProjectDefaults,
  updateInstanceProjectDefaults,
  getInstanceAgentSettings,
  updateInstanceAgentSettings,
  getEmailTemplates,
  previewEmailDraft,
  testEmailDraft,
  updateEmailTemplates,
  getInstanceSharingSettings,
  updateInstanceSharingSettings,
  getInstanceApiDocsSettings,
  updateInstanceApiDocsSettings,
  getInstanceApiKeySettings,
  updateInstanceApiKeySettings,
  getInstanceEmbedSites,
  updateInstanceEmbedSites,
  getInstanceStorageSettings,
  updateInstanceStorageSettings,
  getInstanceJobSettings,
  updateInstanceJobSettings,
  listInstanceUsers,
  setInstanceUserActive,
  getInstanceUser,
  deleteInstanceUser,
  listInstanceProjects,
  getInstanceProject,
  listInstanceTeams,
  getInstanceTeam,
  listInstanceTeamProjects,
  listInstanceTeamMembers,
  verifyInstanceUserEmail,
  listSystemRoles,
  createSystemRole,
  updateSystemRole,
  deleteSystemRole,
} from '@/lib/api/endpoints/god';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { qk } from '@/services/queryKeys';

// Data hooks for god mode. Every write returns the new state, which replaces the
// cache entry directly — these are single-row settings, so there is nothing else to
// invalidate. The invite list is a list, so its writes refetch it.

// Configuring a sign-in provider decides whether password sign-in may be turned off,
// and changes what the sign-in screen offers.
function invalidateSignInMethods(qc: ReturnType<typeof useQueryClient>): void {
  void qc.invalidateQueries({ queryKey: qk.instanceAuthSettings });
  void qc.invalidateQueries({ queryKey: qk.authConfig });
}

export function useInstanceAuthSettingsQuery(enabled = true) {
  return useQuery({
    queryKey: qk.instanceAuthSettings,
    queryFn: () => getInstanceAuthSettings(),
    enabled,
  });
}

export function useJoinTargetsQuery() {
  return useQuery({ queryKey: qk.joinTargets, queryFn: listJoinTargets });
}

export function useUpdateInstanceAuthSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceAuthSettingsPatch) => updateInstanceAuthSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceAuthSettings, data);
      qc.setQueryData(qk.inviteSearch, { enabled: data.inviteSearch });
    },
  });
}

export function useInstanceEmailSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceEmailSettings,
    queryFn: () => getInstanceEmailSettings(),
  });
}

export function useUpdateInstanceEmailSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceEmailSettingsPatch) => updateInstanceEmailSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceEmailSettings, data);
      // Turning a provider on unlocks the auth options that need outbound mail, and
      // turning it off clears them.
      void qc.invalidateQueries({ queryKey: qk.instanceAuthSettings });
    },
  });
}

export function useTestInstanceEmailSettings() {
  return useMutation({
    mutationFn: (patch: InstanceEmailSettingsPatch) => testInstanceEmailSettings(patch),
  });
}

export function useInstanceGoogleSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceGoogleSettings,
    queryFn: () => getInstanceGoogleSettings(),
  });
}

export function useUpdateInstanceGoogleSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceGoogleSettingsPatch) => updateInstanceGoogleSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceGoogleSettings, data);
      invalidateSignInMethods(qc);
    },
  });
}

// The instance's generic OIDC provider, the second way in besides Google.
export function useInstanceOidcSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceOidcSettings,
    queryFn: () => getInstanceOidcSettings(),
  });
}

export function useUpdateInstanceOidcSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceOidcSettingsPatch) => updateInstanceOidcSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceOidcSettings, data);
      invalidateSignInMethods(qc);
    },
  });
}

// The instance Slack app every workspace sends Slack notifications through unless it set
// one of its own. Saving it changes where the projects' Slack notifications go.
export function useInstanceSlackSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceSlackSettings,
    queryFn: () => getInstanceSlackSettings(),
  });
}

export function useUpdateInstanceSlackSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceSlackSettingsPatch) => updateInstanceSlackSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceSlackSettings, data);
      void qc.invalidateQueries({ queryKey: qk.slackAccounts });
      void qc.invalidateQueries({ queryKey: qk.notificationPreferences });
    },
  });
}

// The instance Discord application, the same way as the Slack app.
export function useInstanceDiscordSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceDiscordSettings,
    queryFn: () => getInstanceDiscordSettings(),
  });
}

export function useUpdateInstanceDiscordSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceDiscordSettingsPatch) => updateInstanceDiscordSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceDiscordSettings, data);
      void qc.invalidateQueries({ queryKey: qk.discordAccount });
      void qc.invalidateQueries({ queryKey: qk.notificationPreferences });
    },
  });
}

// The instance Telegram bot: the bot users link their accounts through, and the
// default sender for Telegram notifications.
export function useInstanceTelegramSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceTelegramSettings,
    queryFn: () => getInstanceTelegramSettings(),
  });
}

export function useUpdateInstanceTelegramSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceTelegramSettingsPatch) => updateInstanceTelegramSettings(patch),
    onSuccess: (data) => qc.setQueryData(qk.instanceTelegramSettings, data),
  });
}

export function useInstanceOnlyOfficeSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceOnlyOfficeSettings,
    queryFn: () => getInstanceOnlyOfficeSettings(),
  });
}

export function useUpdateInstanceOnlyOfficeSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: InstanceOnlyOfficeSettingsPatch) => updateInstanceOnlyOfficeSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceOnlyOfficeSettings, data);
      void qc.invalidateQueries({ queryKey: qk.onlyOfficeOrigins });
    },
  });
}

// What a new project starts with on this instance. Projects that already exist are
// untouched by a change here.
export function useInstanceProjectDefaultsQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.instanceProjectDefaults,
    queryFn: () => getInstanceProjectDefaults(),
    enabled,
  });
}

export function useUpdateInstanceProjectDefaults() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProjectDefaults) => updateInstanceProjectDefaults(body),
    onSuccess: (data) => qc.setQueryData(qk.instanceProjectDefaults, data),
  });
}

export function useInstanceSharingSettingsQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.instanceSharingSettings,
    queryFn: () => getInstanceSharingSettings(),
    enabled,
  });
}

export function useUpdateInstanceSharingSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SharingSettings) => updateInstanceSharingSettings(body),
    onSuccess: (data) => qc.setQueryData(qk.instanceSharingSettings, data),
  });
}

export function useInstanceApiDocsSettingsQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.instanceApiDocsSettings,
    queryFn: () => getInstanceApiDocsSettings(),
    enabled,
  });
}

export function useUpdateInstanceApiDocsSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ApiDocsSettings) => updateInstanceApiDocsSettings(body),
    onSuccess: (data) => qc.setQueryData(qk.instanceApiDocsSettings, data),
  });
}

export function useInstanceApiKeySettingsQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.instanceApiKeySettings,
    queryFn: () => getInstanceApiKeySettings(),
    enabled,
  });
}

export function useUpdateInstanceApiKeySettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ApiKeySettingsBody) => updateInstanceApiKeySettings(body),
    onSuccess: (data) => qc.setQueryData(qk.instanceApiKeySettings, data),
  });
}

export function useEmailTemplatesQuery() {
  return useQuery({
    queryKey: qk.instanceEmailTemplates,
    queryFn: () => getEmailTemplates(),
  });
}

export function useUpdateEmailTemplates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: EmailTemplatesBody) => updateEmailTemplates(body),
    onSuccess: (data) => qc.setQueryData(qk.instanceEmailTemplates, data),
  });
}

// The email as the api renders it, so the preview is what goes out.
export function useEmailPreviewQuery(draft: EmailDraft) {
  return useQuery({
    queryKey: qk.instanceEmailPreview(draft),
    queryFn: () => previewEmailDraft(draft),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

export function useTestEmailDraft() {
  return useMutation({ mutationFn: (draft: EmailDraft) => testEmailDraft(draft) });
}

// What applies to every team's agents: how long their run traces are kept.
export function useInstanceAgentSettingsQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.instanceAgentSettings,
    queryFn: () => getInstanceAgentSettings(),
    enabled,
  });
}

export function useUpdateInstanceAgentSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<AgentSettings>) => updateInstanceAgentSettings(body),
    onSuccess: (data, patch) => {
      qc.setQueryData(qk.instanceAgentSettings, data);
      if (patch.maxModelWaitSeconds != null)
        void qc.invalidateQueries({ queryKey: qk.integrations });
    },
  });
}

// The sites that may frame the public pages.
export function useInstanceEmbedSitesQuery(enabled: boolean) {
  return useQuery({
    queryKey: qk.instanceEmbedSites,
    queryFn: () => getInstanceEmbedSites(),
    enabled,
  });
}

export function useUpdateInstanceEmbedSites() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (origins: string[]) => updateInstanceEmbedSites(origins),
    onSuccess: (data) => qc.setQueryData(qk.instanceEmbedSites, data),
  });
}

// The upload limits: file sizes, accepted attachment types, and the per-project
// storage quota.
export function useInstanceStorageSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceStorageSettings,
    queryFn: () => getInstanceStorageSettings(),
  });
}

export function useUpdateInstanceStorageSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: StorageSettingsPatch) => updateInstanceStorageSettings(patch),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceStorageSettings, data);
      // The upload UI reads the same limits through the open endpoint.
      qc.setQueryData(qk.storageSettings, data);
    },
  });
}

// How the background jobs run: poll intervals, batch sizes, leases and attempts.
export function useInstanceJobSettingsQuery() {
  return useQuery({
    queryKey: qk.instanceJobSettings,
    queryFn: () => getInstanceJobSettings(),
  });
}

export function useUpdateInstanceJobSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: JobSettingsPatch) => updateInstanceJobSettings(patch),
    onSuccess: (data) => qc.setQueryData(qk.instanceJobSettings, data),
  });
}

export interface InstanceUserFilters extends PageParams {
  search: string;
  kind: InstanceUserKind;
}

// One page of the user directory. The filters are part of the key, and the previous
// page stays on screen while the next one loads so the table does not blank out on
// every keystroke or page step.
export function useInstanceUsersQuery(filters: InstanceUserFilters) {
  return useQuery({
    queryKey: qk.instanceUsers(filters),
    queryFn: () => listInstanceUsers({ ...filters, search: filters.search || undefined }),
    placeholderData: keepPreviousData,
  });
}

// One account with its project access. The detail panel mounts only while a user is
// selected, so there is no unselected state to fetch for.
export function useInstanceUserQuery(userId: string) {
  return useQuery({
    queryKey: qk.instanceUser(userId),
    queryFn: () => getInstanceUser(userId),
  });
}

export function useDeleteInstanceUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: deleteInstanceUser,
    onSuccess: (_data, userId) => {
      qc.removeQueries({ queryKey: qk.instanceUser(userId) });
      void qc.invalidateQueries({ queryKey: qk.anyInstanceUsers });
      // What the account owned alone passes to its workspace's owner, who may be the reader.
      void qc.invalidateQueries({ queryKey: qk.projects });
    },
  });
}

export interface InstanceProjectFilters extends PageParams {
  search: string;
}

// One page of the project directory. Like the user directory, the filters are part
// of the key and the previous page stays on screen while the next one loads.
export function useInstanceProjectsQuery(filters: InstanceProjectFilters) {
  return useQuery({
    queryKey: qk.instanceProjects(filters),
    queryFn: () => listInstanceProjects({ ...filters, search: filters.search || undefined }),
    placeholderData: keepPreviousData,
  });
}

// One project with its members. Mounted only while a project is selected, like the
// account panel.
export function useInstanceProjectQuery(projectId: number) {
  return useQuery({
    queryKey: qk.instanceProject(projectId),
    queryFn: () => getInstanceProject(projectId),
  });
}

export function useSetInstanceUserActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, active }: { userId: string; active: boolean }) =>
      setInstanceUserActive(userId, active),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceUser(data.id), data);
      void qc.invalidateQueries({ queryKey: qk.anyInstanceUsers });
    },
  });
}

export function useVerifyInstanceUserEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => verifyInstanceUserEmail(userId),
    onSuccess: (data) => {
      qc.setQueryData(qk.instanceUser(data.id), data);
      // The list carries emailVerified too, and its key holds the active filters.
      void qc.invalidateQueries({ queryKey: qk.anyInstanceUsers });
    },
  });
}

export interface InstanceTeamFilters extends PageParams {
  search: string;
}

// One page of the team directory. Like the project directory, the filters are part
// of the key and the previous page stays on screen while the next one loads.
export function useInstanceTeamsQuery(filters: InstanceTeamFilters) {
  return useQuery({
    queryKey: qk.instanceTeams(filters),
    queryFn: () => listInstanceTeams({ ...filters, search: filters.search || undefined }),
    placeholderData: keepPreviousData,
  });
}

// One team with its counts. Mounted only while a team is selected.
export function useInstanceTeamQuery(teamId: number) {
  return useQuery({
    queryKey: qk.instanceTeam(teamId),
    queryFn: () => getInstanceTeam(teamId),
  });
}

// The projects a team owns and the people in it, each a page at a time. The search
// runs on the server, so it reaches what the loaded pages do not hold.
export function useInstanceTeamProjectsQuery(teamId: number, search: string | undefined) {
  return useInfiniteQuery({
    queryKey: qk.instanceTeamProjects(teamId, { search }),
    queryFn: ({ pageParam }) =>
      listInstanceTeamProjects(teamId, { search, page: pageParam, pageSize: DEFAULT_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
  });
}

export function useInstanceTeamMembersQuery(teamId: number, search: string | undefined) {
  return useInfiniteQuery({
    queryKey: qk.instanceTeamMembers(teamId, { search }),
    queryFn: ({ pageParam }) =>
      listInstanceTeamMembers(teamId, { search, page: pageParam, pageSize: DEFAULT_PAGE_SIZE }),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
  });
}

export function useSystemRolesQuery() {
  return useQuery({ queryKey: qk.systemRoles, queryFn: listSystemRoles });
}

function useSystemRoleMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.systemRoles }),
  });
}

export function useCreateSystemRole() {
  return useSystemRoleMutation(createSystemRole);
}

export function useUpdateSystemRole() {
  return useSystemRoleMutation(
    ({ roleId, patch }: { roleId: number; patch: { name?: string; permissions?: Permissions } }) =>
      updateSystemRole(roleId, patch),
  );
}

export function useDeleteSystemRole() {
  return useSystemRoleMutation(deleteSystemRole);
}
