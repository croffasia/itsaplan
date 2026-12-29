import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type AgentSkillSelection,
  type SkillLibrary,
  type NewSkillInput,
  type SkillListParams,
  type SkillPatch,
  listSkillOptions,
  getSkill,
  listSkills,
  createSkill,
  discoverGithubSkills,
  updateSkill,
  deleteSkill,
  addSkillReference,
  updateSkillReferenceContent,
  deleteSkillReference,
  listAgentSkills,
  setAgentSkills,
} from '@/lib/api/endpoints/agentSkills';
import { qk } from '@/services/queryKeys';

// Every skill the team's agents can use, its own and the shared ones, for the skill picker.
export function useSkillOptionsQuery(teamId: number | null) {
  return useQuery({
    queryKey: qk.agentSkillOptions(teamId ?? 0),
    queryFn: () => listSkillOptions(teamId!),
    enabled: teamId != null,
    staleTime: 0,
  });
}

// Workspace skills appear in every team's picker and in each linked agent's settings, and each
// library list marks the copies on the other side.
function useRefreshSkills(library: SkillLibrary) {
  const qc = useQueryClient();
  return (change: 'create' | 'edit' | 'delete' = 'edit') => {
    const local = 'teamId' in library;
    void qc.invalidateQueries({ queryKey: qk.anyAgentSkills });
    if (local && change !== 'edit') void qc.invalidateQueries({ queryKey: qk.teams });
    if (change === 'create') return;
    // Edits affect linked skill details. Only deletion changes the counts in agent lists.
    void qc.invalidateQueries({
      queryKey: local ? qk.teamAiAgents(library.teamId) : qk.anyAiAgents,
      predicate: ({ queryKey }) =>
        queryKey[3] === 'skills' || (change === 'delete' && queryKey.length === 3),
    });
    if (change === 'delete') void qc.invalidateQueries({ queryKey: qk.workspaceAiAgents });
  };
}

// One skill, live: the editor reads it back so adding or deleting a reference file
// shows up in its file list.
export function useSkillQuery(library: SkillLibrary, skillId: number) {
  return useQuery({
    queryKey: qk.agentSkill(library, skillId),
    queryFn: () => getSkill(library, skillId),
  });
}

// One page of the library, for the section that lists it. The previous page stays while the
// next one loads, except across scopes: the reader's rights over the rows differ there.
export function useSkillsPageQuery(library: SkillLibrary, params: SkillListParams) {
  return useQuery({
    queryKey: qk.agentSkillPage(library, params),
    queryFn: () => listSkills(library, params),
    placeholderData: (previous, previousQuery) =>
      (previousQuery?.queryKey[3] as SkillListParams | undefined)?.scope === params.scope
        ? previous
        : undefined,
  });
}

export function useCreateSkill(library: SkillLibrary) {
  const refresh = useRefreshSkills(library);
  return useMutation({
    mutationFn: (input: NewSkillInput) => createSkill(library, input),
    onSuccess: () => refresh('create'),
  });
}

// Lists the skills at a GitHub URL so the user can pick which to import. Read-only:
// no cache invalidation.
export function useDiscoverGithubSkills(library: SkillLibrary) {
  return useMutation({
    mutationFn: (url: string) => discoverGithubSkills(library, url),
  });
}

export function useUpdateSkill(library: SkillLibrary) {
  const refresh = useRefreshSkills(library);
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: SkillPatch }) =>
      updateSkill(library, id, patch),
    onSuccess: () => refresh(),
  });
}

export function useDeleteSkill(library: SkillLibrary) {
  const refresh = useRefreshSkills(library);
  return useMutation({
    mutationFn: (id: number) => deleteSkill(library, id),
    onSuccess: () => refresh('delete'),
  });
}

export function useAddSkillReference(library: SkillLibrary) {
  const refresh = useRefreshSkills(library);
  return useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => addSkillReference(library, id, file),
    onSuccess: () => refresh(),
  });
}

export function useUpdateSkillReference(library: SkillLibrary) {
  const refresh = useRefreshSkills(library);
  return useMutation({
    mutationFn: ({ id, path, content }: { id: number; path: string; content: string }) =>
      updateSkillReferenceContent(library, id, path, content),
    onSuccess: () => refresh(),
  });
}

export function useDeleteSkillReference(library: SkillLibrary) {
  const refresh = useRefreshSkills(library);
  return useMutation({
    mutationFn: ({ id, path }: { id: number; path: string }) =>
      deleteSkillReference(library, id, path),
    onSuccess: () => refresh(),
  });
}

// The skills enabled on one agent (the agent editor's Skills tab).
export function useAgentSkillsQuery(teamId: number | null, agentId: number | null) {
  return useQuery({
    queryKey: qk.agentSkillLinks(teamId ?? 0, agentId ?? 0),
    queryFn: () => listAgentSkills(teamId!, agentId!),
    enabled: teamId != null && agentId != null,
    staleTime: 0,
  });
}

export function useSetAgentSkills(teamId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, ...selection }: { agentId: number } & AgentSkillSelection) =>
      setAgentSkills(teamId!, agentId, selection),
    // The api refuses a team skill when a shared one of its name has appeared since.
    onError: () => void qc.invalidateQueries({ queryKey: qk.anyAgentSkills }),
    onSuccess: async (skills, { agentId }) => {
      if (teamId == null) return;
      const queryKey = qk.agentSkillLinks(teamId, agentId);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData(queryKey, skills);
      void qc.invalidateQueries({
        queryKey: qk.teamAiAgents(teamId),
        predicate: ({ queryKey }) => queryKey.length === 3,
      });
      void qc.invalidateQueries({ queryKey: qk.workspaceAiAgents });
    },
  });
}
