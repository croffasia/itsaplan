import type { ComponentProps } from 'react';
import { ChevronsUpDown, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { BrandMark, useBrand } from '@/cloud';
import { SidebarMenuButton } from '@/components/ui/sidebar';

// The switcher's button: the open project with its key and team, or, with none open, how
// many projects and teams the user has.
export default function ProjectSwitcherTrigger({
  current,
  projects,
  ...props
}: ComponentProps<typeof SidebarMenuButton> & { current?: Project; projects: Project[] }) {
  const t = useTranslations('nav');
  const brand = useBrand();
  const empty = projects.length === 0;

  return (
    <SidebarMenuButton
      {...props}
      size="lg"
      title={current ? `${current.name} (${current.key}) · ${current.teamName}` : t('projects')}
      className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
    >
      {brand.mark && <BrandMark className="size-9! shrink-0 text-sidebar-foreground" />}
      <div className="grid min-w-0 flex-1 gap-1 text-start text-sm leading-tight">
        <span dir="auto" className="truncate font-semibold tracking-tight">
          {current?.name ?? (empty ? t('noProjects') : t('projects'))}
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
