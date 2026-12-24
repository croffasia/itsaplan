'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Role } from '@/lib/api/endpoints/roles';
import type { TeamMemberProject } from '@/lib/api/endpoints/teams';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import TeamMemberProjectsPicker from './TeamMemberProjectsPicker';

export default function TeamMemberProjectsAdd({
  userId,
  projects,
  roles,
}: {
  userId: string;
  projects: TeamMemberProject[];
  roles: Role[];
}) {
  const t = useTranslations('teams.memberProjects');
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className="-mx-2.5 flex h-11 w-[calc(100%+1.25rem)] items-center gap-3 rounded-lg px-2.5 text-sm text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-[7px] border border-dashed border-input">
          <Plus className="size-3.5" />
        </span>
        {t('add')}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) p-0">
        <TeamMemberProjectsPicker
          userId={userId}
          projects={projects}
          roles={roles}
          onDone={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
