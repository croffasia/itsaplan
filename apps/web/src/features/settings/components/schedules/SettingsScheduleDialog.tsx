import { useState, type ReactNode } from 'react';
import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import type { Column } from '@/lib/api/endpoints/columns';
import type {
  AgentSchedule,
  AgentScheduleInput,
  AgentScheduleType,
} from '@/lib/api/endpoints/agentSchedules';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { delaySecFromMinutes } from '@/utils/runDelay';
import { useIntegrationOptionsQuery } from '@/services/integrations.service';
import { useTeamQuery } from '@/services/teams.service';
import { nineOClock, parseScheduleInput } from '../../utils/cronSchedule';
import { isEmailIntegrationOption } from '../../utils/emailSchedule';
import { ownOrFirst } from '../../utils/schedulePicks';
import { SettingsScheduleEmailField } from './SettingsScheduleEmailField';
import { SettingsScheduleField } from './SettingsScheduleField';
import { SettingsScheduleInput } from './SettingsScheduleInput';
import { SettingsScheduleRunnerHint } from './SettingsScheduleRunnerHint';
import { SettingsScheduleStatusFields } from './SettingsScheduleStatusFields';
import { SettingsScheduleTaskField } from './SettingsScheduleTaskField';
import { SettingsScheduleTypeField } from './SettingsScheduleTypeField';
import { useTranslations } from 'next-intl';

// The dialog that creates or edits a schedule of a project. Under Home the page does not name the
// project, so the header shows `scope`: for a new schedule, the project's picker.
// When that project changes, what was written stays, and the agent and the column are the new
// project's first until one of its own is picked. `notice` shows over the fields why it cannot be
// saved yet, as when the project picked has no agent.
export function SettingsScheduleDialog({
  teamId,
  scope,
  notice,
  agents,
  columns,
  initial,
  saving,
  onSave,
  onClose,
}: {
  // Read by the hosted build's dialog, which takes the same props.
  projectKey: string;
  teamId?: number;
  scope?: ReactNode;
  notice?: ReactNode;
  agents: ProjectAgent[];
  columns: Column[];
  initial?: AgentSchedule;
  saving: boolean;
  onSave: (value: AgentScheduleInput) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('settings.schedules');
  const tCommon = useTranslations('common');
  const tAgents = useTranslations('teams.agents');
  const [pickedAgentId, setAgentId] = useState(String(initial?.agentId ?? ''));
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<AgentScheduleType>(initial?.type ?? 'cron');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [scheduleInput, setScheduleInput] = useState(
    initial?.cron ?? `Every day at ${nineOClock()}`,
  );
  const [pickedColumnId, setColumnId] = useState(String(initial?.columnId ?? ''));
  const [pickedCredentialId, setCredentialId] = useState(String(initial?.credentialId ?? ''));
  const isCron = type === 'cron';
  const isStatus = type === 'status';
  const isEmail = type === 'email';
  const teamQuery = useTeamQuery(teamId ?? null);
  const canPickEmail = teamQuery.data?.permissions.integrations.read ?? false;
  const emailReadOnly = Boolean(initial) && teamQuery.data != null && !canPickEmail;
  const toolOptionsQuery = useIntegrationOptionsQuery(
    isEmail && canPickEmail ? (teamId ?? null) : null,
    'tool',
  );
  const emailIntegrations = (toolOptionsQuery.data ?? []).filter(isEmailIntegrationOption);
  const agentId = ownOrFirst(pickedAgentId, agents, !!initial);
  const columnId = ownOrFirst(pickedColumnId, columns, !!initial);
  const credentialId = ownOrFirst(pickedCredentialId, emailIntegrations, !!initial);
  const [delayMin, setDelayMin] = useState(String(Math.round((initial?.delaySec ?? 0) / 60)));
  const selectedAgent = agents.find((a) => String(a.id) === agentId) ?? null;
  const parsedSchedule = parseScheduleInput(scheduleInput);
  // A schedule of a type the hosted build added, still listed on an instance without
  // it, saves with no trigger fields.
  let triggerValid = true;
  if (isCron) {
    triggerValid = prompt.trim().length > 0 && scheduleInput.length <= 120 && parsedSchedule.ok;
  } else if (isStatus) {
    triggerValid = Number(columnId) > 0;
  } else if (isEmail) {
    triggerValid = initial
      ? !canPickEmail || Number(credentialId) > 0
      : canPickEmail && Number(credentialId) > 0;
  }
  const isValid =
    Number(agentId) > 0 &&
    name.trim().length > 0 &&
    name.trim().length <= 120 &&
    prompt.trim().length <= 20_000 &&
    triggerValid;

  let taskKind: 'cron' | 'issue' | 'email' = 'issue';
  if (isCron) taskKind = 'cron';
  else if (isEmail) taskKind = 'email';

  async function submit() {
    if (!isValid) return;
    const value: AgentScheduleInput = {
      agentId: Number(agentId),
      name: name.trim(),
      prompt: prompt.trim(),
      status: initial?.status ?? 'active',
      ...(initial ? {} : { type }),
    };
    if (isCron) {
      if (parsedSchedule.ok) await onSave({ ...value, cron: parsedSchedule.cron });
    } else if (isStatus) {
      await onSave({
        ...value,
        columnId: Number(columnId),
        delaySec: delaySecFromMinutes(delayMin),
      });
    } else if (isEmail) {
      await onSave(canPickEmail ? { ...value, credentialId: Number(credentialId) } : value);
    } else {
      await onSave(value);
    }
  }

  const actionLabel = initial ? t('save') : t('create');
  const pendingLabel = initial ? tCommon('saving') : t('creating');

  return (
    <Modal
      title={initial ? t('editTitle') : t('newTitle')}
      description={t('dialogDescription')}
      scope={scope}
      onClose={onClose}
      wide
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {notice}
        <div className="grid gap-4 sm:grid-cols-2">
          <SettingsScheduleField htmlFor="schedule-name" label={tCommon('name')}>
            <Input
              id="schedule-name"
              autoFocus
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('namePlaceholder')}
            />
          </SettingsScheduleField>
          <SettingsScheduleField htmlFor="schedule-agent" label={t('agent')}>
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger id="schedule-agent" className="w-full" aria-required="true">
                <SelectValue placeholder={t('selectAgent')} />
              </SelectTrigger>
              <SelectContent>
                {agents.map((agent) => (
                  <SelectItem key={agent.id} value={String(agent.id)}>
                    {agent.name}
                    <span className="text-xs text-muted-foreground">
                      {tAgents(`kindLabel.${agent.kind}`)}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsScheduleField>
        </div>

        {selectedAgent?.kind === 'external' && (
          <SettingsScheduleRunnerHint agentId={selectedAgent.id} />
        )}

        {!initial && (
          <SettingsScheduleTypeField value={type} onChange={setType} showEmail={canPickEmail} />
        )}

        <SettingsScheduleTaskField
          optional={!isCron}
          kind={taskKind}
          value={prompt}
          onChange={setPrompt}
        />

        <div className="border-t border-border/50 pt-4">
          {isStatus && (
            <SettingsScheduleStatusFields
              columns={columns}
              columnId={columnId}
              onColumnChange={setColumnId}
              delayMin={delayMin}
              onDelayChange={setDelayMin}
            />
          )}
          {isEmail && (
            <SettingsScheduleEmailField
              integrations={emailIntegrations}
              loading={toolOptionsQuery.isLoading}
              credentialId={credentialId}
              onChange={setCredentialId}
              readOnly={emailReadOnly}
              currentLabel={initial?.credentialLabel}
              currentIntegrationKey={initial?.credentialIntegrationKey}
            />
          )}
          {isCron && (
            <SettingsScheduleField htmlFor="schedule-input" label={t('scheduleUtc')}>
              <SettingsScheduleInput
                id="schedule-input"
                value={scheduleInput}
                onChange={setScheduleInput}
              />
            </SettingsScheduleField>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-border/50 pt-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!isValid || saving}>
            {saving ? pendingLabel : actionLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
