import type { ComponentProps } from 'react';
import { ChevronsUpDown, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import type { AllProjectsScope } from '@/utils/paths';
import { BrandMark } from '@/cloud';
import { scopeKindOf } from '@/components/layout/utils/allProjectsScopes';
import { useScopeKinds } from '@/hooks/useScopeKinds';
import { SidebarMenuButton } from '@/components/ui/sidebar';

// The project, or in All projects the scope they belong to, under the brand mark.
export default function ProjectSwitcherTrigger({
  current,
  allProjects,
  allProjectsName,
  ...props
}: ComponentProps<typeof SidebarMenuButton> & {
  current?: Project;
  allProjects?: AllProjectsScope | null;
  allProjectsName?: string | null;
}) {
  const t = useTranslations('nav');
  const kinds = useScopeKinds();
  const title = allProjects ? t('allProjects') : (current?.name ?? t('noProjects'));
  const owner = allProjects ? allProjectsName : current?.teamName;
  const OwnerIcon = (allProjects && scopeKindOf(kinds, allProjects.kind)?.Icon) || Users;
  let tooltip = t('projects');
  if (current) tooltip = `${current.name} (${current.key}) · ${current.teamName}`;
  else if (allProjects) tooltip = [title, owner].filter(Boolean).join(' · ');

  return (
    <SidebarMenuButton
      {...props}
      size="lg"
      title={tooltip}
      className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
    >
      <BrandMark className="size-9! shrink-0 text-sidebar-foreground" />
      <div className="grid min-w-0 flex-1 gap-1 text-start text-sm leading-tight">
        <span dir="auto" className="truncate font-semibold tracking-tight">
          {title}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {current && (
            <span dir="ltr" className="shrink-0 font-mono text-[10px] tracking-wider uppercase">
              {current.key}
            </span>
          )}
          <OwnerIcon className="size-3 shrink-0" />
          <span dir="auto" className="truncate">
            {owner ?? '—'}
          </span>
        </span>
      </div>
      <ChevronsUpDown className="ms-auto" />
    </SidebarMenuButton>
  );
}
