import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { cn } from '@/lib/utils';
import { useUpdateProjectPreferences } from '@/services/projects.service';
import { Button } from '@/components/ui/button';
import { SidebarMenuAction } from '@/components/ui/sidebar';

// The star that puts a project on the rail, or takes it off. `inRow` is the star of a project's row
// in the Projects panel, shown on hover until the project is starred.
export default function ProjectStarButton({
  project,
  inRow = false,
  className,
}: {
  project: Project;
  inRow?: boolean;
  className?: string;
}) {
  const t = useTranslations('nav.projectPicker');
  const update = useUpdateProjectPreferences();
  const starred = !!project.isFavorite;
  const label = t(starred ? 'unstarProject' : 'starProject', { name: project.name });
  const props = {
    'aria-label': label,
    'aria-pressed': starred,
    title: label,
    disabled: update.isPending,
    onClick: () => update.mutate({ projectKey: project.ref, patch: { isFavorite: !starred } }),
  };
  const icon = <Star className={cn(starred && 'fill-current text-amber-500')} />;

  if (inRow) {
    return (
      <SidebarMenuAction
        showOnHover={!starred}
        className={cn('pointer-coarse:opacity-100', className)}
        {...props}
      >
        {icon}
      </SidebarMenuAction>
    );
  }
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className={cn('size-7 shrink-0 text-muted-foreground', className)}
      {...props}
    >
      {icon}
    </Button>
  );
}
