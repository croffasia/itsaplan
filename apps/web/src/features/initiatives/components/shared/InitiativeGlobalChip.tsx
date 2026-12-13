import { Globe } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { InitiativeProject } from '@/lib/api/endpoints/initiatives';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// Marks a global initiative, one of the workspace, wherever projects' initiatives are listed
// beside it. The tooltip names the projects whose issues it holds that the reader sees.
export default function InitiativeGlobalChip({ projects }: { projects: InitiativeProject[] }) {
  const t = useTranslations('initiatives.global');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full bg-sky-500/12 px-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300">
          <Globe className="size-3" aria-hidden />
          {t('chip')}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <p className="font-medium">{t('tooltipTitle')}</p>
        <p>
          {projects.length > 0
            ? t('tooltipProjects', { projects: projects.map((p) => p.name).join(', ') })
            : t('tooltipNoProjects')}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}
