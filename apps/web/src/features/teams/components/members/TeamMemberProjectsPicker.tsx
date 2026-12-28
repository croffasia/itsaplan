'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Role } from '@/lib/api/endpoints/roles';
import type { TeamMemberProject } from '@/lib/api/endpoints/teams';
import { useAddToProjects } from '@/services/members.service';
import { matchWords } from '@/utils/filterFields';
import ProjectMark from '@/components/common/ProjectMark';
import FilterMenuRow from '@/components/layout/FilterMenuRow';
import GhostSelectTrigger from '@/components/common/fields/GhostSelectTrigger';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from '@/components/ui/command';
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select';

// Owner is not a custom role, so it sits outside the roles list under this value.
const OWNER_VALUE = 'owner';

export default function TeamMemberProjectsPicker({
  userId,
  projects,
  roles,
  onDone,
}: {
  userId: string;
  // The ones they can be added to.
  projects: TeamMemberProject[];
  roles: Role[];
  onDone: () => void;
}) {
  const t = useTranslations('teams');
  const tCommon = useTranslations('common');
  const addToProjects = useAddToProjects();
  const [roleValue, setRoleValue] = useState('');
  const [picked, setPicked] = useState<number[]>([]);

  const defaultRole = roles.find((one) => one.isDefault) ?? roles[0];
  const role = roleValue || (defaultRole ? String(defaultRole.id) : '');
  // After a refusal the list holds only the projects that did not take them.
  const chosen = projects.filter((project) => picked.includes(project.id));

  function toggle(id: number) {
    setPicked(picked.includes(id) ? picked.filter((one) => one !== id) : [...picked, id]);
  }

  function submit() {
    addToProjects.mutate(
      {
        projectKeys: chosen.map((project) => project.ref),
        userId,
        ...(role === OWNER_VALUE
          ? { role: 'owner' as const }
          : { role: 'member' as const, roleId: Number(role) }),
      },
      { onSuccess: onDone },
    );
  }

  return (
    <>
      <Command filter={matchWords}>
        <CommandInput
          placeholder={t('panel.searchProjects')}
          aria-label={t('panel.searchProjects')}
        />
        <CommandList className="max-h-52">
          <CommandEmpty>{tCommon('nothingFound')}</CommandEmpty>
          <CommandGroup>
            {projects.map(({ id, key, name }) => (
              <FilterMenuRow
                key={id}
                id={String(id)}
                option={{
                  value: id,
                  label: name,
                  icon: <ProjectMark projectKey={key} className="size-5 text-[8px]" />,
                  keywords: [key],
                }}
                checked={picked.includes(id)}
                onSelect={() => toggle(id)}
              />
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      <div className="flex items-center gap-1 border-t py-2 ps-3 pe-2 text-sm">
        <span className="shrink-0 text-muted-foreground">{t('memberProjects.role')}</span>
        <Select value={role} onValueChange={setRoleValue} disabled={addToProjects.isPending}>
          <GhostSelectTrigger size="sm" className="min-w-0" aria-label={t('memberProjects.role')}>
            <SelectValue />
          </GhostSelectTrigger>
          <SelectContent>
            {roles.map(({ id, name }) => (
              <SelectItem key={id} value={String(id)}>
                {name}
              </SelectItem>
            ))}
            <SelectItem value={OWNER_VALUE}>{tCommon('owner')}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          size="sm"
          className="ms-auto shrink-0"
          onClick={submit}
          disabled={!role || chosen.length === 0 || addToProjects.isPending}
        >
          {t('memberProjects.submit', { count: chosen.length })}
        </Button>
      </div>
    </>
  );
}
