'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { JoinRequest } from '@/lib/api/endpoints/joinRequests';
import { useAnswerJoinRequest } from '../services/joinRequests.service';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamRoleOptionsQuery } from '@/services/roles.service';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import InboxJoinRequestProjectPick from './InboxJoinRequestProjectPick';

// The answer to a pending request: a project of the workspace and a role in it, or a decline.
export default function InboxJoinRequestAnswer({ request }: { request: JoinRequest }) {
  const t = useTranslations('inbox.joinRequest');
  const { data: projects } = useProjectsQuery();
  const options = (projects ?? []).filter(
    (one) => one.workspaceSlug === request.workspaceSlug && one.archivedAt === null,
  );
  const [projectId, setProjectId] = useState('');
  const project = options.find((one) => String(one.id) === projectId) ?? options[0];
  const { data: roles = [] } = useTeamRoleOptionsQuery(project?.teamId ?? null);
  const [roleId, setRoleId] = useState('');
  const role =
    roles.find((one) => String(one.id) === roleId) ??
    roles.find((one) => one.isDefault) ??
    roles[0];
  const answer = useAnswerJoinRequest(request.id);
  const busy = answer.accept.isPending || answer.decline.isPending;

  const decline = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => answer.decline.mutate()}>
      {t('decline')}
    </Button>
  );

  if (!project) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t('noProjects', { name: request.requester.name })}
        </p>
        {decline}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(4.5rem,auto)_minmax(0,20rem)] items-center justify-start gap-x-4 gap-y-2.5 text-[13px]">
      <span className="text-muted-foreground">{t('project')}</span>
      <InboxJoinRequestProjectPick
        value={project}
        projects={options}
        disabled={busy}
        onChange={(one) => setProjectId(String(one.id))}
      />
      <span className="text-muted-foreground">{t('role')}</span>
      <Select value={role ? String(role.id) : ''} onValueChange={setRoleId} disabled={busy}>
        <SelectTrigger size="sm" className="w-full" aria-label={t('role')}>
          <SelectValue placeholder={t('role')} />
        </SelectTrigger>
        <SelectContent>
          {roles.map((one) => (
            <SelectItem key={one.id} value={String(one.id)}>
              {one.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="col-start-2 flex items-center gap-2 pt-3.5">
        <Button
          size="sm"
          disabled={busy || !role}
          onClick={() => answer.accept.mutate({ projectId: project.id, roleId: role?.id })}
        >
          {t('add')}
        </Button>
        {decline}
      </div>
    </div>
  );
}
