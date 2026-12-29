import { ArrowUpRight, Navigation2 } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { initiativeLink } from '@/utils/paths';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Pill } from '@/components/common/fields/Pill';
import ReadOnlyPill from '@/components/common/fields/ReadOnlyPill';
import InitiativeSelect from '@/components/common/fields/InitiativeSelect';
import type { PickedInitiative } from '@/components/common/fields/IssueInitiativePicker';

export default function IssueInitiativeProperty({
  project,
  value,
  onChange,
  readOnly,
  defaultOpen,
}: {
  project: ProjectScaffold;
  value: PickedInitiative | null;
  onChange: (picked: PickedInitiative | null) => void;
  readOnly?: boolean;
  defaultOpen: boolean;
}) {
  const { can } = usePermissions(project);
  const t = useTranslations();
  const { workspaceSlug, ref } = project.project;
  return (
    <div className="flex min-w-0 items-center">
      {readOnly ? (
        <ReadOnlyPill>
          <Pill active={!!value}>
            <Navigation2 />
            <span className="truncate" dir="auto">
              {value?.title ?? t('initiatives.select.label')}
            </span>
          </Pill>
        </ReadOnlyPill>
      ) : (
        <InitiativeSelect
          project={project}
          value={value}
          onChange={onChange}
          defaultOpen={defaultOpen}
        />
      )}
      {value && can('initiatives', 'read') && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              href={initiativeLink(workspaceSlug, value.id, ref)}
              aria-label={t('discussions.open.initiative')}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowUpRight className="size-4" />
            </Link>
          </TooltipTrigger>
          <TooltipContent>{t('discussions.open.initiative')}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}
