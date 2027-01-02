import { useState } from 'react';
import { Hash } from 'lucide-react';
import type { IssueSearchHit } from '@/lib/api/endpoints/issues';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useIssueSearchQuery, useOtherProjectIssueSearch } from '@/services/issues.service';
import { useProjectsQuery } from '@/services/projects.service';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import SourceMark from '@/components/common/git/SourceMark';
import { useTranslations } from 'next-intl';

// Picks one of the project's issues, searched server-side (archived included). With no
// `projectKey` it searches every project of the current workspace, or of its team `teamId`.
// `exclude` drops the issues this particular pick cannot accept, so only the choices the caller
// can act on are offered. `onPick` also gets the ref of the picked issue's project.
export default function IssuePickerDialog({
  projectKey,
  teamId,
  title,
  prompt,
  exclude,
  onPick,
  onClose,
}: {
  projectKey: string | null;
  teamId?: number;
  title: string;
  prompt: string;
  exclude?: (hit: IssueSearchHit) => boolean;
  onPick: (hit: IssueSearchHit, projectRef: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('issue.linkDialog');
  const [query, setQuery] = useState('');

  // One request per burst of keystrokes, as in the command palette.
  const debounced = useDebouncedValue(query, 250);
  const ws = useWorkspaceSlug();
  const inProject = useIssueSearchQuery(projectKey, debounced, { enabled: true });
  // The server caps the hits of each project and of the search, so it is told which
  // projects to search instead of having the others filtered out after.
  const projectIds = useProjectsQuery()
    .data?.filter(
      (one) => one.workspaceSlug === ws && (teamId === undefined || one.teamId === teamId),
    )
    .map((one) => one.id);
  const acrossProjects = useOtherProjectIssueSearch(
    debounced,
    { key: null, id: null },
    {
      enabled: projectKey == null && projectIds !== undefined,
      projectIds,
    },
  );
  const found: (IssueSearchHit & { projectRef: string })[] =
    projectKey == null
      ? acrossProjects.hits
      : (inProject.data ?? []).map((hit) => ({ ...hit, projectRef: projectKey }));
  const hits = found.filter((hit) => !exclude?.(hit));

  return (
    // The results are already filtered and ordered by the server, so cmdk must not
    // filter them again.
    <CommandDialog
      open
      onOpenChange={onClose}
      shouldFilter={false}
      title={title}
      description={prompt}
    >
      <CommandInput placeholder={prompt} value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>{query.trim() ? t('noMatches') : t('typeToSearch')}</CommandEmpty>
        <CommandGroup>
          {hits.map((hit) => (
            <CommandItem
              key={hit.id}
              value={String(hit.id)}
              onSelect={() => onPick(hit, hit.projectRef)}
            >
              <Hash />
              <span className="flex-1 truncate">{hit.title}</span>
              {hit.archived && <ArchivedBadge />}
              {hit.source && <SourceMark source={hit.source} />}
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {hit.identifier}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
