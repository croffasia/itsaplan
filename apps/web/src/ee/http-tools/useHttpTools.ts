import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';
import { qk } from '@/services/queryKeys';

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export const PARAM_PLACES = ['path', 'query', 'body'] as const;
export const PARAM_TYPES = ['string', 'number', 'boolean'] as const;
export const HTTP_SERVICE_KEY = 'http_service';

export interface HttpToolParam {
  name: string;
  in: (typeof PARAM_PLACES)[number];
  type: (typeof PARAM_TYPES)[number];
  required: boolean;
  description: string;
}

export interface HttpToolInput {
  name: string;
  label: string;
  description: string;
  method: (typeof HTTP_METHODS)[number];
  path: string;
  params: HttpToolParam[];
}

export interface HttpTool extends HttpToolInput {
  id: number;
  agentToolId: number;
  credentialId: number | null;
  credentialLabel: string | null;
}

const base = (teamId: number) => `/teams/${teamId}/http-tools`;
const toolKey = (teamId: number, agentToolId: number) =>
  ['httpTools', teamId, agentToolId] as const;

export function useHttpTool(teamId: number, agentToolId: number | null) {
  return useQuery({
    queryKey: toolKey(teamId, agentToolId ?? 0),
    queryFn: () => request<HttpTool>(`${base(teamId)}/${agentToolId}`),
    enabled: agentToolId != null,
  });
}

// A new tool is a configured tool too, so the tool lists and the team's tool count move.
export function useSaveHttpTool(teamId: number, agentToolId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: HttpToolInput & { credentialId: number }) =>
      agentToolId == null
        ? request<HttpTool>(base(teamId), { method: 'POST', body: JSON.stringify(input) })
        : request<HttpTool>(`${base(teamId)}/${agentToolId}`, {
            method: 'PATCH',
            body: JSON.stringify({ ...input, credentialId: undefined }),
          }),
    onSuccess: (tool) => {
      qc.setQueryData(toolKey(teamId, tool.agentToolId), tool);
      void qc.invalidateQueries({ queryKey: qk.configuredTools(teamId) });
      void qc.invalidateQueries({ queryKey: qk.teams });
    },
  });
}
