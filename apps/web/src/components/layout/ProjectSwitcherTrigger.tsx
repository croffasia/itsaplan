import type { ComponentProps } from 'react';
import { ChevronsUpDown, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { BrandMark, useBrand } from '@/cloud';
import { SidebarMenuButton } from '@/components/ui/sidebar';
import { workspaceInitial, workspaceTileStyle } from './utils/workspaceTile';

// The switcher's button: the open project with its key and team, or, with none open, the
// workspace the page is in with how many of its projects and teams the user has.
export default function ProjectSwitcherTrigger({
  current,
  workspace,
  projects,
  ...props
}: ComponentProps<typeof SidebarMenuButton> & {
  current?: Project;
  workspace?: WorkspaceSummary;
  projects: Project[];
}) {
  const t = useTranslations('nav');
  const brand = useBrand();
  const empty = projects.length === 0;
  const tile = !current && workspace;

  return (
    <SidebarMenuButton
      {...props}
      size="lg"
      title={
        current
          ? `${current.name} (${current.key}) · ${current.teamName}`
          : (workspace?.name ?? t('projects'))
      }
      className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
    >
      {tile ? (
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold text-muted-foreground"
          style={workspaceTileStyle(workspace.color)}
        >
          {workspaceInitial(workspace.name)}
        </span>
      ) : (
        brand.mark && <BrandMark className="size-9! shrink-0 text-sidebar-foreground" />
      )}
      <div className="grid min-w-0 flex-1 gap-1 text-start text-sm leading-tight">
        <span dir="auto" className="truncate font-semibold tracking-tight">
          {current?.name ?? workspace?.name ?? (empty ? t('noProjects') : t('projects'))}
        </span>
        {current ? (
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span dir="ltr" className="shrink-0 font-mono text-[10px] tracking-wider uppercase">
              {current.key}
            </span>
            <Users className="size-3 shrink-0" />
            <span dir="auto" className="truncate">
              {current.teamName}
            </span>
          </span>
        ) : (
          !empty && (
            <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span className="shrink-0">{t('projectCount', { count: projects.length })}</span>
              <Users className="size-3 shrink-0" />
              <span className="truncate">
                {t('teamCount', { count: new Set(projects.map((p) => p.teamId)).size })}
              </span>
            </span>
          )
        )}
      </div>
      <ChevronsUpDown className="ms-auto" />
    </SidebarMenuButton>
  );
}
