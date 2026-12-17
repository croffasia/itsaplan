import { useRouter } from 'next/navigation';
import { Globe, Navigation2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useInitiativeSearchQuery } from '@/services/initiatives.service';
import { useProjectsQuery } from '@/services/projects.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { initiativeLink } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { INITIATIVE_PREFIX } from '@/utils/commandFilter';
import { CommandGroup, CommandItem, CommandSeparator } from '@/components/ui/command';

// The initiatives whose title matches, those of the open project's team first, each with its
// lead team. With `project` the search keeps to the initiatives shown in that project and a hit
// opens there; without one it covers every workspace and a hit opens under Home. `shown` false
// still loads the hits, so they appear the moment it turns true.
export default function CommandPaletteInitiatives({
  query,
  project,
  currentProjectId,
  enabled,
  shown,
  onClose,
}: {
  query: string;
  project: { id: number; ref: string } | null;
  currentProjectId: number | null;
  enabled: boolean;
  shown: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('palette');
  const tInitiatives = useTranslations('initiatives');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const workspaces = useWorkspacesQuery().data;
  const projects = useProjectsQuery().data;
  const search = useInitiativeSearchQuery(query, project?.id ?? null, { enabled });
  const teamNames = new Map(projects?.map((p) => [p.teamId, p.teamName]));
  const currentTeamId = projects?.find((p) => p.id === currentProjectId)?.teamId;
  const hits = [...(search.data ?? [])].sort(
    (a, b) => Number(b.teamId === currentTeamId) - Number(a.teamId === currentTeamId),
  );
  if (!enabled || !shown || !hits.length) return null;
  return (
    <>
      <CommandSeparator />
      <CommandGroup heading={t('initiatives')}>
        {hits.map((hit, i) => (
          <CommandItem
            key={hit.id}
            value={`${INITIATIVE_PREFIX}${i}`}
            onSelect={() => {
              onClose();
              const slug = workspaces?.find((w) => w.id === hit.workspaceId)?.slug ?? ws;
              router.push(initiativeLink(slug, hit.id, project?.ref ?? null));
            }}
          >
            <Navigation2 />
            <span className="flex-1 truncate" dir="auto">
              {hit.title}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              {hit.teamId == null && <Globe className="size-3" />}
              <span dir="auto" className="max-w-32 truncate">
                {hit.teamId == null
                  ? tInitiatives('global.chip')
                  : (teamNames.get(hit.teamId) ?? '')}
              </span>
            </span>
          </CommandItem>
        ))}
      </CommandGroup>
    </>
  );
}
