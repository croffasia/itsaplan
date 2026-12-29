import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentSkill, SkillLibrary } from '@/lib/api/endpoints/agentSkills';
import { useSkillOptionsQuery } from '@/services/agentSkills.service';
import { useTeamQuery } from '@/services/teams.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useManagesWorkspace } from '../../hooks/useManagesWorkspace';
import { SkillCreateDialog } from '../agent-skills/SkillCreateDialog';
import { AgentEmptyNotice } from './AgentEmptyNotice';
import { AgentLoadFailed } from './AgentLoadFailed';
import { AgentPickList } from './AgentPickList';
import { AgentPickerFooter } from './AgentPickerFooter';
import { AgentSkillCreateButtons } from './AgentSkillCreateButtons';

// The Skills section of an internal agent's editor: the skills of the team and of its workspace
// the agent may load. A skill created from here is turned on for the agent at once.
export function AgentSkillsPanel({
  teamId,
  linked,
  selected,
  onToggle,
}: {
  teamId: number;
  // The skills the agent has on the server, before the edits of the form.
  linked: Set<number>;
  selected: number[];
  onToggle: (ids: number[], on: boolean) => void;
}) {
  const t = useTranslations('teams.agents');
  const tTeams = useTranslations('teams');
  const tSkills = useTranslations('teams.skills');
  const team = useTeamQuery(teamId).data;
  const library = useSkillOptionsQuery(teamId);
  const own = (library.data ?? []).filter((skill) => skill.workspaceId == null);
  const shared = (library.data ?? []).filter((skill) => skill.workspaceId != null);
  const [creatingIn, setCreatingIn] = useState<SkillLibrary | null>(null);
  const canAdd = team?.permissions.agent_skills.create ?? false;
  const canShare = useManagesWorkspace(team?.workspaceId);
  const teamGroup = tTeams('sections.groups.team');
  const workspaceGroup = tTeams('workspace.settingsGroups.workspace');

  // A team skill gives way to the shared one of its name, unless the agent already has it.
  const sharedNames = new Set(shared.map((skill) => skill.name));
  const isBlocked = (skill: AgentSkill) =>
    skill.workspaceId == null && sharedNames.has(skill.name) && !linked.has(skill.id);

  // One skill of a name is on at a time. Of two turned on together it is the shared one.
  function turnOn(skills: AgentSkill[]) {
    const sharedOn = new Set(skills.filter((s) => s.workspaceId != null).map((s) => s.name));
    const on = skills.filter(
      (s) => s.workspaceId != null || (!isBlocked(s) && !sharedOn.has(s.name)),
    );
    const names = new Set(on.map((s) => s.name));
    const onIds = on.map((s) => s.id);
    const replaced = [...own, ...shared].filter(
      (s) => names.has(s.name) && selected.includes(s.id) && !onIds.includes(s.id),
    );
    onToggle(
      replaced.map((s) => s.id),
      false,
    );
    onToggle(onIds, true);
  }

  const targets: { label: string; library: SkillLibrary }[] = [];
  if (canAdd) targets.push({ label: tSkills('createForTeam'), library: { teamId } });
  if (canShare && team) {
    targets.push({
      label: tSkills('createForWorkspace'),
      library: { workspaceId: team.workspaceId },
    });
  }

  let emptyHint = t('skillsEmptyAsk');
  if (canAdd) emptyHint = t('skillsEmptyHint');
  else if (canShare) emptyHint = tTeams('sections.agentSkills.workspaceDescription');

  let body;
  if (library.isPending) {
    body = <ListSkeleton rows={3} rowClassName="h-8" />;
  } else if (library.isError) {
    body = <AgentLoadFailed title={t('skillsLoadFailed')} onRetry={() => void library.refetch()} />;
  } else if (library.data.length === 0) {
    body = (
      <AgentEmptyNotice icon={Sparkles} title={t('noSkills')} hint={emptyHint}>
        {targets.length > 0 && (
          <div className="-ms-3 flex flex-wrap">
            <AgentSkillCreateButtons
              targets={targets}
              className="h-8 gap-1.5"
              onChoose={setCreatingIn}
            />
          </div>
        )}
      </AgentEmptyNotice>
    );
  } else {
    const noShared = canShare
      ? tSkills('sharedEmpty')
      : `${tSkills('sharedEmpty')}. ${tSkills('sharedManagers')}`;
    body = (
      <AgentPickList
        items={[...own, ...shared].map((skill) => ({
          id: skill.id,
          name: skill.name,
          description: skill.description,
          group: skill.workspaceId == null ? teamGroup : workspaceGroup,
          blocked: isBlocked(skill) ? tSkills('sharedGoesFirst') : undefined,
        }))}
        emptyGroups={[
          ...(own.length === 0 ? [{ heading: teamGroup, text: tSkills('teamEmpty') }] : []),
          ...(shared.length === 0 ? [{ heading: workspaceGroup, text: noShared }] : []),
        ]}
        selected={selected}
        onToggle={(ids, on) =>
          on ? turnOn(library.data.filter((s) => ids.includes(s.id))) : onToggle(ids, false)
        }
        heading={t('turnedOn')}
        chooseLabel={t('chooseSkills')}
        noneText={t('noSkillsOn')}
        searchPlaceholder={t('searchSkills')}
        removeLabel={(name) => t('turnOff', { name })}
        footer={(close) =>
          targets.length > 0 && (
            <AgentPickerFooter>
              <AgentSkillCreateButtons
                targets={targets}
                className="h-8 w-full justify-start gap-1.5"
                onChoose={(library) => {
                  close();
                  setCreatingIn(library);
                }}
              />
            </AgentPickerFooter>
          )
        }
      />
    );
  }

  return (
    <>
      {body}
      {creatingIn && (
        <SkillCreateDialog
          library={creatingIn}
          onCreated={turnOn}
          onClose={() => setCreatingIn(null)}
        />
      )}
    </>
  );
}
