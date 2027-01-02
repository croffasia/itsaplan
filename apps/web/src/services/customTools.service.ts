// The team's configured tools, and the tools enabled on one of its agents. Both belong
// to the team, so every hook here is keyed by it. The tool catalog they are built from
// lives in integrations.service.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ConfiguredToolListParams,
  type NewConfiguredToolInput,
  listConfiguredToolOptions,
  listConfiguredTools,
  approveConfiguredTool,
  createConfiguredTool,
  deleteConfiguredTool,
  listAgentToolLinks,
  listMcpServerTools,
  setAgentTools,
} from '@/lib/api/endpoints/agentTools';
import { qk } from '@/services/queryKeys';

// The whole list, which the agent editor's tool picker and the tool dialog need
// entire.
export function useConfiguredToolOptionsQuery(teamId: number | null) {
  return useQuery({
    queryKey: qk.configuredToolOptions(teamId ?? 0),
    queryFn: () => listConfiguredToolOptions(teamId!),
    enabled: teamId != null,
  });
}

export function useMcpServerToolsQuery(teamId: number | null) {
  return useQuery({
    queryKey: qk.mcpServerTools(teamId ?? 0),
    queryFn: () => listMcpServerTools(teamId!),
    enabled: teamId != null,
  });
}

// One page of the list, for the section that shows it.
export function useConfiguredToolsPageQuery(
  teamId: number | null,
  params: ConfiguredToolListParams,
) {
  return useQuery({
    queryKey: qk.configuredToolPage(teamId ?? 0, params),
    queryFn: () => listConfiguredTools(teamId!, params),
    enabled: teamId != null,
    placeholderData: keepPreviousData,
  });
}

export function useCreateConfiguredTool(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewConfiguredToolInput) => createConfiguredTool(teamId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.configuredTools(teamId) });
      // The team list carries how many tools the team holds.
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}

export function useApproveConfiguredTool(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, definitionHash }: { id: number; definitionHash: string }) =>
      approveConfiguredTool(teamId, id, definitionHash),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.configuredTools(teamId) });
      void qc.invalidateQueries({ queryKey: qk.teamAiAgents(teamId) });
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: qk.configuredTools(teamId) });
    },
  });
}

export function useDeleteConfiguredTool(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteConfiguredTool(teamId, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.configuredTools(teamId) });
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}

// The configured tools enabled on one agent (the agent editor's Tools section).
export function useAgentToolLinksQuery(teamId: number | null, agentId: number | null) {
  return useQuery({
    queryKey: qk.agentToolLinks(teamId ?? 0, agentId ?? 0),
    queryFn: () => listAgentToolLinks(teamId!, agentId!),
    enabled: teamId != null && agentId != null,
    staleTime: 0,
  });
}

export function useSetAgentTools(teamId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ agentId, agentToolIds }: { agentId: number; agentToolIds: number[] }) =>
      setAgentTools(teamId!, agentId, agentToolIds),
    onSuccess: async (tools, { agentId }) => {
      if (teamId == null) return;
      const queryKey = qk.agentToolLinks(teamId, agentId);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData(queryKey, tools);
    },
  });
}
