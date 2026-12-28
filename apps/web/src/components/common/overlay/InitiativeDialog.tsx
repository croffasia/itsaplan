import { useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type {
  Initiative,
  InitiativeStatus,
  InitiativeTarget,
} from '@/lib/api/endpoints/initiatives';
import { initiativeLink } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useInitiativeLeadTeams, type LeadTeam } from '@/hooks/useInitiativeLeadTeams';
import { parseDate } from '@/utils/dates';
import {
  useCreateInitiative,
  useInitiativeLabelOptionsQuery,
  useInitiativeOwnerOptionsQuery,
  useUpdateInitiative,
} from '@/services/initiatives.service';
import { useProjectQuery } from '@/services/projects.service';
import Modal, { useModalFullscreen } from './Modal';
import InitiativeDialogTeam from './InitiativeDialogTeam';
import AssigneeSelect from '@/components/common/fields/AssigneeSelect';
import DatePill from '@/components/common/fields/DatePill';
import LabelsSelect from '@/components/common/fields/LabelsSelect';
import PrioritySelect from '@/components/common/fields/PrioritySelect';
import InitiativeStatusSelect from '@/components/common/fields/InitiativeStatusSelect';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

function createTarget(
  home: boolean,
  workspaceId: number | null,
  projectKey: string | null,
): InitiativeTarget | null {
  if (home) return workspaceId != null ? { workspaceId } : null;
  return projectKey ? { projectKey } : null;
}

// An initiative's fields, laid out as the new-issue dialog is: name, description, then the
// properties as pills. With `initiative` it edits that one, otherwise it creates one and,
// without onCreated, opens it. A new one made in the project `projectKey` is led by that
// project's team; one made under Home (`home`) by the team picked in the header, which starts at
// `home.team`, or by none for a global one. Editing, the header changes its lead team.
export default function InitiativeDialog({
  projectKey,
  home,
  initiative,
  onClose,
  onCreated,
}: {
  projectKey: string | null;
  home?: { team: LeadTeam | null };
  initiative?: Initiative;
  onClose: () => void;
  onCreated?: (created: { id: number; title: string }) => void;
}) {
  const t = useTranslations('initiatives');
  const tCommon = useTranslations('common');
  const workspace = useCurrentWorkspace();
  const workspaceId = initiative?.workspaceId ?? workspace?.id ?? null;
  const picksTeam = !!initiative || !!home;
  // Already in the cache when the Shell has the project open.
  const { data: project } = useProjectQuery(picksTeam ? null : projectKey);
  const [team, setTeam] = useState<LeadTeam | null>(initiative?.team ?? home?.team ?? null);
  const leadTeams = useInitiativeLeadTeams(workspaceId, initiative?.team ?? null);
  const teamId = picksTeam ? (team?.id ?? null) : (project?.project.teamId ?? null);
  const owners = useInitiativeOwnerOptionsQuery(workspaceId).data;
  const labelOptions = useInitiativeLabelOptionsQuery(
    workspaceId,
    initiative ? { initiativeId: initiative.id } : { teamId },
  ).data;
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(initiative?.title ?? '');
  const [description, setDescription] = useState(initiative?.description ?? '');
  const [status, setStatus] = useState<InitiativeStatus>(initiative?.status ?? 'planned');
  const [ownerUserId, setOwnerUserId] = useState<string | null>(initiative?.ownerUserId ?? null);
  const [priority, setPriority] = useState(initiative?.priority ?? '');
  const [startDate, setStartDate] = useState<string | null>(initiative?.startDate ?? null);
  const [targetDate, setTargetDate] = useState<string | null>(initiative?.targetDate ?? null);
  const [labelIds, setLabelIds] = useState<number[]>(initiative?.labelIds ?? []);
  const { fullscreen, onToggleFullscreen } = useModalFullscreen();
  const create = useCreateInitiative(createTarget(!!home, workspaceId, projectKey));
  const update = useUpdateInitiative(projectKey);
  const router = useRouter();
  const ws = useWorkspaceSlug();

  const saving = create.isPending || update.isPending;
  const busyLabel = initiative ? tCommon('saving') : t('form.creating');
  const idleLabel = initiative ? t('form.save') : t('form.create');
  const submitLabel = saving ? busyLabel : idleLabel;

  // The calendars grey out days that would put one date on the wrong side of the
  // other. Equal dates are allowed.
  const latestStart = parseDate(targetDate);
  const earliestTarget = parseDate(startDate);

  // The owner is anyone in the workspace; the one it has stays named when they are no longer
  // offered.
  const people =
    owners &&
    (initiative?.owner && !owners.some((o) => o.userId === initiative.owner!.id)
      ? [...owners, { userId: initiative.owner.id, ...initiative.owner }]
      : owners);

  // A new initiative takes the labels of its team's projects, so they go with the team left
  // behind; an existing one keeps the labels it has.
  const changeTeam = (next: LeadTeam | null) => {
    setTeam(next);
    if (!initiative) setLabelIds([]);
  };

  const toggleLabel = (labelId: number) =>
    setLabelIds((ids) =>
      ids.includes(labelId) ? ids.filter((id) => id !== labelId) : [...ids, labelId],
    );

  const submit = async () => {
    const name = title.trim();
    if (!name) return;
    const fields = {
      title: name,
      description: description.trim(),
      status,
      ownerUserId,
      priority: priority || null,
      startDate,
      targetDate,
      labelIds,
    };
    if (initiative) {
      const moved = teamId !== initiative.teamId;
      await update.mutateAsync({
        id: initiative.id,
        patch: moved ? { ...fields, teamId } : fields,
      });
      onClose();
      return;
    }
    const created = await create.mutateAsync(home ? { ...fields, teamId } : fields);
    onClose();
    if (onCreated) onCreated(created);
    else router.push(initiativeLink(ws, created.id, home ? null : projectKey));
  };

  // A project's team is named once the project loads: a null value reads as "Global".
  let scope: ReactNode = null;
  if (picksTeam) {
    scope = (
      <InitiativeDialogTeam
        value={team}
        teams={leadTeams.teams}
        global={leadTeams.global}
        onChange={changeTeam}
      />
    );
  } else if (project) {
    scope = (
      <InitiativeDialogTeam
        value={{
          id: project.project.teamId,
          name: project.project.teamName,
          image: project.project.teamImage,
        }}
        teams={[]}
        global={false}
        onChange={() => undefined}
      />
    );
  }

  return (
    <Modal
      title={initiative ? t('form.editTitle') : t('newInitiative')}
      scope={scope}
      onClose={onClose}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        titleRef.current?.focus();
      }}
      wide
      fullscreen={fullscreen}
      onToggleFullscreen={onToggleFullscreen}
    >
      <form
        className={cn('flex min-h-0 flex-col gap-4', fullscreen && 'flex-1 overflow-hidden')}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="initiative-name">{t('form.name')}</Label>
          <Input
            ref={titleRef}
            id="initiative-name"
            // `auto` once there is something to read, so a name keeps the script it
            // was typed in.
            dir={title ? 'auto' : undefined}
            placeholder={t('form.titlePlaceholder')}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className={cn('flex min-h-0 flex-col gap-2', fullscreen && 'flex-1')}>
          <Label>{t('form.description')}</Label>
          <MarkdownEditor
            // In fullscreen the editor claims the leftover height; in compact it
            // grows with its content and scrolls once the dialog runs out of room.
            className={cn(
              'overflow-y-auto rounded-md border border-input px-3 py-2 dark:bg-input/30',
              fullscreen ? 'min-h-48 flex-1' : 'min-h-24',
            )}
            defaultValue={initiative?.description ?? ''}
            placeholder={t('form.descriptionPlaceholder')}
            onChange={setDescription}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <InitiativeStatusSelect value={status} onChange={setStatus} />

          {people && (
            <AssigneeSelect
              people={people}
              value={ownerUserId}
              onChange={setOwnerUserId}
              placeholder={t('noOwner')}
            />
          )}

          <PrioritySelect value={priority} onChange={setPriority} />

          <DatePill
            value={startDate}
            placeholder={t('startDate')}
            onChange={setStartDate}
            disabled={latestStart ? { after: latestStart } : undefined}
          />

          <DatePill
            value={targetDate}
            placeholder={t('targetDate')}
            onChange={setTargetDate}
            disabled={earliestTarget ? { before: earliestTarget } : undefined}
          />

          {labelOptions && labelOptions.labels.length > 0 && (
            <LabelsSelect
              labels={labelOptions.labels}
              groups={labelOptions.groups}
              value={labelIds}
              onToggle={toggleLabel}
            />
          )}
        </div>

        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!title.trim() || saving}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
