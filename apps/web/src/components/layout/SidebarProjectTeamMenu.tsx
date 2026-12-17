import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowRight, Plus } from 'lucide-react';
import type { Project, ProjectSort } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useProjectsQuery } from '@/services/projects.service';
import { projectPath } from '@/utils/paths';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { PopoverContent } from '@/components/ui/popover';
import TeamMark from '@/components/common/TeamMark';
import SidebarProjectSort from '@/components/layout/SidebarProjectSort';
import { useProjectSort } from './hooks/useProjectSort';

const SEARCH_FROM = 16;
const itemValue = (project: Project) => `${project.name} ${project.key}`;
const byName = (a: Project, b: Project) => a.name.localeCompare(b.name);
// Names and keys from A, the newest and the latest active first; a tie goes by name.
const ORDER: Record<ProjectSort, (a: Project, b: Project) => number> = {
  key: (a, b) => a.key.localeCompare(b.key),
  name: byName,
  created: (a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b),
  activity: (a, b) =>
    (b.lastActivityAt ?? '').localeCompare(a.lastActivityAt ?? '') || byName(a, b),
};
const footerRow =
  'flex h-8 w-full items-center gap-2 rounded-sm px-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground [&>svg]:size-4';

// The projects of the open project's team, under a heading that names the team, the open one marked
// and picked when the list opens, and below the list, out of its scroll, a new project in the team
// for whoever may create one and the way to all the projects. The order the user picks holds for
// every team. A project the user hid stays out. Ten projects show at a time, the rest scroll. A team
// of more than 15 projects gets a search above the list, out of its scroll.
export default function SidebarProjectTeamMenu({
  project,
  onPick,
  onShowProjects,
  onCreateProject,
}: {
  project: Project;
  onPick: () => void;
  onShowProjects: () => void;
  onCreateProject?: () => void;
}) {
  const t = useTranslations('nav');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { data: session } = useSession();
  const { sort, setSort } = useProjectSort(session?.user.id);
  const projects = (useProjectsQuery().data ?? [])
    .filter((p) => p.teamId === project.teamId && (!p.isHidden || p.id === project.id))
    .sort(ORDER[sort]);
  const search = projects.length >= SEARCH_FROM;
  const heading = t('teamProjects', { team: project.teamName });
  const pick = (action: () => void) => {
    onPick();
    action();
  };

  return (
    <PopoverContent
      align="start"
      className="w-(--radix-popover-trigger-width) min-w-64 overflow-hidden p-0"
    >
      {/* Without a search the list itself takes focus, so the arrow keys still move in it. */}
      <Command
        label={heading}
        defaultValue={itemValue(project)}
        tabIndex={search ? undefined : 0}
        className="rounded-none outline-none **:data-[slot=command-input-wrapper]:h-8 **:data-[slot=command-input-wrapper]:rounded-md **:data-[slot=command-input-wrapper]:border **:data-[slot=command-input-wrapper]:bg-popover **:data-[slot=command-input-wrapper]:px-2"
      >
        <div className="border-b bg-muted/40 px-1 pb-1">
          <div className="flex min-w-0 items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-muted-foreground">
            <TeamMark name={project.teamName} image={project.teamImage} small />
            <span dir="auto" className="truncate">
              {heading}
            </span>
            <SidebarProjectSort sort={sort} onSortChange={setSort} />
          </div>
          {search && <CommandInput autoFocus placeholder={t('findProject')} className="h-8 py-0" />}
        </div>
        <CommandList className="max-h-[20.5rem]">
          <CommandEmpty>{t('projectPicker.noResults')}</CommandEmpty>
          <CommandGroup>
            {projects.map((p) => (
              <CommandItem
                key={p.id}
                value={itemValue(p)}
                aria-current={p.id === project.id || undefined}
                onSelect={() => pick(() => router.push(projectPath(ws, p.ref)))}
              >
                {p.id === project.id && (
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                )}
                <span dir="auto" className="truncate">
                  {p.name}
                </span>
                <span
                  dir="ltr"
                  className="ms-auto shrink-0 font-mono text-[10px] text-muted-foreground"
                >
                  {p.key}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      <div className="border-t bg-muted/40 p-1">
        {onCreateProject && (
          <button type="button" onClick={() => pick(onCreateProject)} className={footerRow}>
            <Plus />
            <span>{t('projectPicker.createProject')}</span>
          </button>
        )}
        <button type="button" onClick={() => pick(onShowProjects)} className={footerRow}>
          <ArrowRight />
          <span>{t('allProjects')}</span>
        </button>
      </div>
    </PopoverContent>
  );
}
