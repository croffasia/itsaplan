import { useContext, useEffect, useRef, useState } from 'react';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { ShellCtx } from '@/context/shellContext';
import {
  useCreateAiAgent,
  useUpdateAiAgent,
  useAgentToolsQuery,
} from '@/services/aiAgents.service';
import {
  useIntegrationCatalogQuery,
  useIntegrationModelsQuery,
  useIntegrationOptionsQuery,
} from '@/services/integrations.service';
import {
  useTeam,
  useTeamProjectDefaultsQuery,
  useTeamProjectOptionsQuery,
  useTeamQuery,
  useUpdateTeamProjectDefaults,
} from '@/services/teams.service';
import {
  useSkillOptionsQuery,
  useAgentSkillsQuery,
  useSetAgentSkills,
} from '@/services/agentSkills.service';
import {
  useConfiguredToolOptionsQuery,
  useAgentToolLinksQuery,
  useSetAgentTools,
} from '@/services/customTools.service';
import { Button } from '@/components/ui/button';
import { useAgentCan, useAgentSection } from '../../context/agentSection';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { AgentLoadFailed } from './AgentLoadFailed';
import AgentAvatarField from './AgentAvatarField';
import { AgentSkillsPanel } from './AgentSkillsPanel';
import { AgentToolsPanel } from './AgentToolsPanel';
import TeamAiAgentFields, { AGENT_EXPANDED_WIDTH } from './TeamAiAgentFields';
import {
  initialAgentValue,
  isAgentFormValid,
  suggestUsername,
  toCreateInput,
  toUpdatePatch,
  type AgentFormValue,
} from '../../utils/agentForm';
import { useTranslations } from 'next-intl';

// The Edit tab of the agent sheet, used for both create and edit. With no agent it
// creates one; once created (onCreated lifts it to the sheet) the same form switches
// to editing that agent without remounting, so the entered values stay. The kind can
// be chosen on create but not changed after. A new external agent's key is revealed
// once in the API key section. An internal agent's skills are linked through a separate
// endpoint, right after the agent is created or saved.
export function AgentSheetForm({
  agent,
  expanded = false,
  onCreated,
}: {
  agent: AiAgent | null;
  // The full-width layout: one column of sections, with the footer sized to match.
  expanded?: boolean;
  onCreated: (agent: AiAgent) => void;
}) {
  const t = useTranslations('teams.agents');
  const tCommon = useTranslations('common');
  const [value, setValue] = useState<AgentFormValue>(() => initialAgentValue(agent ?? undefined));
  const isCreate = agent == null;
  // The sheet also opens for the test chat, to a viewer who may not change the agent.
  const can = useAgentCan();
  const canSave = isCreate || (can('edit') && agent.canManage);
  // The plaintext key issued in this sheet, by the create or by a regenerate. It is
  // shown once in the API key section and cannot be read back from the server.
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  // While creating, the username is derived from the name until the user edits it.
  // Clearing the username field resumes auto-generation.
  const [usernameEdited, setUsernameEdited] = useState(false);

  // Skills are a separate permission; when the user can't manage them, the Skills
  // section is hidden and its queries and save are skipped (the backend enforces it
  // too). Providers are their own resource — the model select just stays empty when
  // the user can't read them.
  const { teamId } = useAgentSection();
  const team = useTeamQuery(teamId).data;
  const skillPermissions = team?.permissions.agent_skills;
  const canManageSkills = canSave && skillPermissions?.read && skillPermissions.edit;
  const canManageTools = team?.permissions.agent_tools.edit ?? false;

  const projectOptions = useTeamProjectOptionsQuery(teamId).data;
  const projects = projectOptions ?? [];
  const openProjectId = useContext(ShellCtx)?.project?.project.id;
  const teamRole = useTeam(teamId)?.role;
  const canEditDefaults = teamRole != null && teamRole !== 'member';
  const defaultIds = useTeamProjectDefaultsQuery(canEditDefaults ? teamId : null).data
    ?.defaultAgentIds;
  const updateDefaults = useUpdateTeamProjectDefaults(teamId);
  const toolsQuery = useAgentToolsQuery(teamId);
  const catalogQuery = useIntegrationCatalogQuery(teamId);
  const catalog = catalogQuery.data ?? [];
  const llmCredentials = useIntegrationOptionsQuery(teamId, 'llm').data ?? [];
  const selectedProvider =
    llmCredentials.find((c) => c.id === value.modelCredentialId)?.integrationKey ?? null;
  const providerModelsQuery = useIntegrationModelsQuery(
    teamId,
    value.kind === 'internal' ? selectedProvider : null,
  );
  const skillsLibraryQuery = useSkillOptionsQuery(
    value.kind === 'internal' && canManageSkills ? teamId : null,
  );
  const agentSkillsQuery = useAgentSkillsQuery(
    teamId,
    agent && agent.kind === 'internal' && canManageSkills ? agent.id : null,
  );
  const toolsLibraryQuery = useConfiguredToolOptionsQuery(canManageTools ? teamId : null);
  const agentToolsQuery = useAgentToolLinksQuery(teamId, agent && canManageTools ? agent.id : null);

  const createAgent = useCreateAiAgent(teamId);
  const updateAgent = useUpdateAiAgent(teamId);
  const setAgentSkills = useSetAgentSkills(teamId);
  const setAgentTools = useSetAgentTools(teamId);
  const [saving, setSaving] = useState(false);

  // A new agent starts with every action granted. Seed the tool set once the action
  // catalog loads, only while creating and only if the user has not changed it yet.
  const toolsSeeded = useRef(false);
  useEffect(() => {
    const actions = toolsQuery.data;
    if (isCreate && !toolsSeeded.current && actions && actions.length > 0) {
      toolsSeeded.current = true;
      setValue((v) => ({ ...v, tools: actions.map((t) => t.key) }));
    }
  }, [isCreate, toolsQuery.data]);

  // It also starts in the project open behind the sheet, or in the only one of the team.
  const projectSeeded = useRef(false);
  useEffect(() => {
    if (!isCreate || projectSeeded.current || !projectOptions) return;
    projectSeeded.current = true;
    const only = projectOptions.length === 1 ? projectOptions[0] : undefined;
    const start = projectOptions.find((project) => project.id === openProjectId) ?? only;
    if (start) setValue((v) => ({ ...v, projectIds: [start.id] }));
  }, [isCreate, projectOptions, openProjectId]);

  // Track explicit changes so refetches can update untouched links.
  const [skillChanges, setSkillChanges] = useState(() => new Map<number, boolean>());
  const linkedSkills = new Set(agentSkillsQuery.data?.map((skill) => skill.id));
  const selected = new Set(linkedSkills);
  for (const [id, on] of skillChanges) {
    if (on) selected.add(id);
    else selected.delete(id);
  }
  const selectedSkills = [...selected];
  const skillsDirty =
    selected.size !== linkedSkills.size || selectedSkills.some((id) => !linkedSkills.has(id));
  const skillsReady = isCreate || (agentSkillsQuery.isSuccess && !agentSkillsQuery.isFetching);
  const waitingForSkills = canManageSkills && skillChanges.size > 0 && !skillsReady;

  // The agent's enabled custom tools, seeded from the server once loaded (edit only).
  const [toolIds, setToolIds] = useState<number[] | null>(null);
  useEffect(() => {
    if (agentToolsQuery.data && toolIds === null) {
      setToolIds(agentToolsQuery.data.map((t) => t.id));
    }
  }, [agentToolsQuery.data, toolIds]);
  const selectedTools = toolIds ?? [];

  // Whether the agent joins new projects, seeded from the team's defaults once they load.
  const [joinsNewProjects, setJoinsNewProjects] = useState<boolean | null>(isCreate ? false : null);
  useEffect(() => {
    if (agent && defaultIds && joinsNewProjects === null) {
      setJoinsNewProjects(defaultIds.includes(agent.id));
    }
  }, [agent, defaultIds, joinsNewProjects]);

  async function saveJoinsNewProjects(agentId: number) {
    if (!defaultIds || joinsNewProjects === null) return;
    if (joinsNewProjects === defaultIds.includes(agentId)) return;
    await updateDefaults.mutateAsync(
      joinsNewProjects ? [...defaultIds, agentId] : defaultIds.filter((id) => id !== agentId),
    );
  }

  function merge(patch: Partial<AgentFormValue>) {
    setValue((prev) => {
      const next = { ...prev, ...patch };
      if (isCreate && 'name' in patch && !usernameEdited) {
        next.username = suggestUsername(next.name);
      }
      return next;
    });
    if ('username' in patch) setUsernameEdited((patch.username ?? '').trim() !== '');
  }

  function toggleSkill(ids: number[], on: boolean) {
    setSkillChanges((prev) => {
      const next = new Map(prev);
      for (const id of ids) {
        if (!saving && linkedSkills.has(id) === on) next.delete(id);
        else next.set(id, on);
      }
      return next;
    });
  }

  async function saveSkills(agentId: number) {
    if (!canManageSkills || !skillsDirty) return;
    await setAgentSkills.mutateAsync({
      agentId,
      skillIds: selectedSkills,
      previousSkillIds: [...linkedSkills],
    });
    // A later toggle can undo a change while its save is still in flight.
    setSkillChanges(
      (current) => new Map([...current].filter(([id, on]) => skillChanges.get(id) !== on)),
    );
  }

  function toggleTool(ids: number[], on: boolean) {
    setToolIds((prev) => {
      const base = prev ?? [];
      return on ? [...new Set([...base, ...ids])] : base.filter((x) => !ids.includes(x));
    });
  }

  async function submit() {
    if (!isAgentFormValid(value) || saving || waitingForSkills) return;
    setSaving(true);
    try {
      await saveAgent();
    } finally {
      setSaving(false);
    }
  }

  async function saveAgent() {
    if (isCreate) {
      const res = await createAgent.mutateAsync(toCreateInput(value));
      // Link the picked skills/tools against the freshly created agent id (the join
      // tables need an id, which only exists after the create returns).
      if (res.agent.kind === 'internal') await saveSkills(res.agent.id);
      if (canManageTools && toolIds && toolIds.length > 0) {
        await setAgentTools.mutateAsync({ agentId: res.agent.id, agentToolIds: toolIds });
      }
      await saveJoinsNewProjects(res.agent.id);
      setRevealedKey(res.apiKey);
      onCreated(res.agent);
    } else {
      await updateAgent.mutateAsync({ id: agent.id, patch: toUpdatePatch(value) });
      if (agent.kind === 'internal') await saveSkills(agent.id);
      if (canManageTools && toolIds !== null) {
        await setAgentTools.mutateAsync({ agentId: agent.id, agentToolIds: toolIds });
      }
      await saveJoinsNewProjects(agent.id);
    }
  }

  const skillsLibrary = skillsLibraryQuery.data ?? [];
  const showSkills = value.kind === 'internal' && canManageSkills;

  let skillsContent = null;
  if (showSkills) {
    if (skillsReady) {
      skillsContent = (
        <AgentSkillsPanel teamId={teamId} selected={selectedSkills} onToggle={toggleSkill} />
      );
    } else if (agentSkillsQuery.isError) {
      skillsContent = (
        <AgentLoadFailed
          title={t('skillsLoadFailed')}
          onRetry={() => void agentSkillsQuery.refetch()}
        />
      );
    } else {
      skillsContent = <ListSkeleton rows={3} rowClassName="h-8" />;
    }
  }

  const toolsLibrary = toolsLibraryQuery.data ?? [];
  const toolsContent = canManageTools ? (
    <AgentToolsPanel
      teamId={teamId}
      catalog={catalog}
      selected={selectedTools}
      onToggle={toggleTool}
    />
  ) : null;

  // "enabled / available" over each capability library, shown in the section header
  // and its nav entry. Nothing to count while the library is empty.
  const countBadge = (selected: number, total: number) =>
    total > 0 ? `${selected} / ${total}` : undefined;

  // In the sheet the form owns its scroll container: it holds the section nav, whose
  // scroll spy needs that root. The compact side panel stacks in a single column here.
  const contentWidth = expanded ? AGENT_EXPANDED_WIDTH : '';

  const fields = (
    <TeamAiAgentFields
      value={value}
      onChange={merge}
      projects={projects}
      tools={toolsQuery.data ?? []}
      toolsLoading={toolsQuery.isLoading}
      kindLocked={!isCreate}
      expanded={expanded}
      credentials={llmCredentials}
      catalog={catalog}
      models={providerModelsQuery.data ?? []}
      modelsLoading={providerModelsQuery.isLoading}
      agent={agent}
      avatar={agent && canSave ? <AgentAvatarField agent={agent} /> : null}
      skillsContent={skillsContent}
      skillsBadge={
        skillsReady ? countBadge(selectedSkills.length, skillsLibrary.length) : undefined
      }
      toolsContent={toolsContent}
      toolsBadge={countBadge(selectedTools.length, toolsLibrary.length)}
      revealedKey={revealedKey}
      onRevealedKey={setRevealedKey}
      joinsNewProjects={joinsNewProjects ?? false}
      onJoinsNewProjectsChange={canEditDefaults ? setJoinsNewProjects : undefined}
    />
  );

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) void submit();
      }}
    >
      {expanded ? (
        fields
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-6 sm:px-6">
          <div className={`mx-auto w-full space-y-6 ${contentWidth}`}>{fields}</div>
        </div>
      )}
      {canSave && (
        <div className="border-t border-border/60 px-4 py-3 sm:px-6">
          <div className={`mx-auto flex w-full ${contentWidth} ${expanded ? 'justify-end' : ''}`}>
            <Button
              type="submit"
              className={expanded ? 'min-w-40' : 'w-full'}
              disabled={!isAgentFormValid(value) || saving || waitingForSkills}
            >
              {saving ? tCommon('saving') : isCreate ? t('create') : t('save')}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
