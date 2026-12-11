import { useRouter } from 'next/navigation';
import { Target } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useInitiativeSearchQuery } from '@/services/initiatives.service';
import { useProjectsQuery } from '@/services/projects.service';
import { initiativePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { INITIATIVE_PREFIX } from '@/utils/commandFilter';
import { CommandGroup, CommandItem, CommandSeparator } from '@/components/ui/command';

// The initiatives whose title matches, the open project's first. projectId null
// searches every project the user can read initiatives in. `shown` false still loads
// the hits, so they appear the moment it turns true.
export default function CommandPaletteInitiatives({
  query,
  projectId,
  currentProjectId,
  enabled,
  shown,
  onClose,
}: {
  query: string;
  projectId: number | null;
  currentProjectId: number | null;
  enabled: boolean;
  shown: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('palette');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const projects = useProjectsQuery().data;
  const search = useInitiativeSearchQuery(query, projectId, { enabled });
  const hits = [...(search.data ?? [])].sort(
    (a, b) => Number(b.projectId === currentProjectId) - Number(a.projectId === currentProjectId),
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
              const slug = projects?.find((p) => p.ref === hit.projectRef)?.workspaceSlug ?? ws;
              router.push(initiativePath(slug, hit.projectRef, hit.id));
            }}
          >
            <Target />
            <span className="flex-1 truncate" dir="auto">
              {hit.title}
            </span>
            <span className="shrink-0 font-mono text-xs text-muted-foreground" dir="ltr">
              {hit.projectKey}
            </span>
          </CommandItem>
        ))}
      </CommandGroup>
    </>
  );
}
