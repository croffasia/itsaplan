import { request, uploadFile } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

// A reference file of a skill (metadata only).
export interface SkillRef {
  path: string;
  s3Key: string;
  size: number;
}

export type SkillLibrary = { teamId: number } | { workspaceId: number };

function skillPath(library: SkillLibrary) {
  return 'teamId' in library
    ? `/teams/${library.teamId}/agent-skills`
    : `/workspaces/${library.workspaceId}/agent-skills`;
}

// A skill belongs to one library. The agent picker includes both scopes.
export interface AgentSkill {
  id: number;
  teamId: number | null;
  workspaceId: number | null;
  name: string;
  description: string;
  source: 'upload' | 'inline' | 'github';
  sourceUrl: string | null;
  files: SkillRef[];
  createdAt: string;
}

export interface NewSkillInput {
  source: 'upload' | 'inline' | 'github';
  name?: string | null;
  description?: string | null;
  markdown?: string;
  sourceUrl?: string | null;
}

export interface SkillPatch {
  name?: string;
  description?: string;
  markdown?: string;
}

// A skill found at a GitHub URL by the discover endpoint. `url` is a ready-to-import
// link for that single skill.
export interface GithubSkillCandidate {
  name: string;
  description: string;
  subpath: string;
  url: string;
}

// What the library list asks for: the window, a search over the name and description,
// and the sources to keep.
export interface SkillListParams extends PageParams {
  search?: string;
  sources?: AgentSkill['source'][];
}

export const listSkills = (library: SkillLibrary, params: SkillListParams) =>
  request<Page<AgentSkill>>(
    `${skillPath(library)}${pageQuery(params, { search: params.search, source: params.sources?.join(',') })}`,
  );

// The whole library, which the agent editor's skill picker needs entire.
export const listSkillOptions = (teamId: number) =>
  request<AgentSkill[]>(`/teams/${teamId}/agent-skills/options`);

export const getSkill = (library: SkillLibrary, skillId: number) =>
  request<AgentSkill>(`${skillPath(library)}/${skillId}`);

export const getSkillMarkdown = (library: SkillLibrary, skillId: number) =>
  request<{ markdown: string }>(`${skillPath(library)}/${skillId}/markdown`);

export const getSkillReferenceContent = (library: SkillLibrary, skillId: number, path: string) =>
  request<{ content: string }>(
    `${skillPath(library)}/${skillId}/references/content?path=${encodeURIComponent(path)}`,
  );

export const createSkill = (library: SkillLibrary, input: NewSkillInput) =>
  request<AgentSkill>(skillPath(library), {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const discoverGithubSkills = (library: SkillLibrary, url: string) =>
  request<GithubSkillCandidate[]>(`${skillPath(library)}/github/discover`, {
    method: 'POST',
    body: JSON.stringify({ url }),
  });

export const updateSkill = (library: SkillLibrary, skillId: number, patch: SkillPatch) =>
  request<AgentSkill>(`${skillPath(library)}/${skillId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteSkill = (library: SkillLibrary, skillId: number) =>
  request<void>(`${skillPath(library)}/${skillId}`, { method: 'DELETE' });

export const addSkillReference = (library: SkillLibrary, skillId: number, file: File) =>
  uploadFile<AgentSkill>(`${skillPath(library)}/${skillId}/references`, 'POST', file);

export const updateSkillReferenceContent = (
  library: SkillLibrary,
  skillId: number,
  path: string,
  content: string,
) =>
  request<AgentSkill>(`${skillPath(library)}/${skillId}/references/content`, {
    method: 'PATCH',
    body: JSON.stringify({ path, content }),
  });

export const deleteSkillReference = (library: SkillLibrary, skillId: number, path: string) =>
  request<AgentSkill>(
    `${skillPath(library)}/${skillId}/references?path=${encodeURIComponent(path)}`,
    { method: 'DELETE' },
  );

export const listAgentSkills = (teamId: number, agentId: number) =>
  request<AgentSkill[]>(`/teams/${teamId}/ai-agents/${agentId}/skills`);

export interface AgentSkillSelection {
  skillIds: number[];
  previousSkillIds: number[];
}

export const setAgentSkills = (teamId: number, agentId: number, selection: AgentSkillSelection) =>
  request<AgentSkill[]>(`/teams/${teamId}/ai-agents/${agentId}/skills`, {
    method: 'PUT',
    body: JSON.stringify(selection),
  });
