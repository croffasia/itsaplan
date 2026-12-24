import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useIssueSearchQuery, useOtherProjectIssueSearch } from '@/services/issues.service';
import { useProjectsQuery } from '@/services/projects.service';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { ISSUE_PREFIX } from '@/utils/commandFilter';
import CommandPaletteDocuments from './CommandPaletteDocuments';
import CommandPaletteInitiatives from './CommandPaletteInitiatives';
import CommandPaletteIssues from './CommandPaletteIssues';
import CommandPaletteOtherIssues from './CommandPaletteOtherIssues';

// The server results for what the user types: the open project's issues, the Docs
// pages (of the open project, or of the whole workspace with `allProjects`), the
// initiatives, then the issues of every other project. `children` go last. The palette
// mounts it afresh when the input goes from empty to text, so a search never shows
// the hits of the one before. While the user types on, each group keeps its hits
// until the next ones arrive, and until the first issues arrive one row says the
// search is running. The groups below wait for the first issue hits, so one that
// answers first neither takes the selection nor moves down when the issues arrive.
export default function CommandPaletteResults({
  query,
  projectKey,
  projectId,
  allProjects,
  onOpenIssue,
  onClose,
  children,
}: {
  query: string;
  projectKey: string | null;
  projectId: number | null;
  allProjects: boolean;
  // Closes the palette, as onClose does, and opens the open project's issue.
  onOpenIssue: (sequenceNumber: number) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const t = useTranslations('palette');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const projects = useProjectsQuery().data;
  // Debounced from the first keystroke, so a burst of keystrokes sends one request,
  // not one for its first character and one for the rest.
  const term = useDebouncedValue(query, 250, '').trim();
  const hasProject = projectId !== null;
  const search = useIssueSearchQuery(projectKey, term, { enabled: hasProject, allProjects });
  const others = useOtherProjectIssueSearch(
    term,
    { key: projectKey, id: projectId },
    { enabled: allProjects },
  );
  const hits = search.data ?? [];
  const projectAnswered = search.data !== undefined || search.isError;
  // The first issue search: the open project's, else that of every project.
  const issuesAnswered = hasProject ? projectAnswered : others.answered;
  const words = term.split(/\s+/);
  return (
    <>
      {hasProject && (hits.length > 0 || !projectAnswered) && (
        <CommandPaletteIssues
          heading={t('issues')}
          hits={hits}
          prefix={ISSUE_PREFIX}
          words={words}
          fetching={!projectAnswered}
          onOpenIssue={(hit) => onOpenIssue(hit.sequenceNumber)}
        />
      )}
      <CommandPaletteDocuments
        projectKey={projectKey}
        allProjects={allProjects}
        query={term}
        enabled={term !== ''}
        shown={issuesAnswered}
        onClose={onClose}
      />
      <CommandPaletteInitiatives
        query={term}
        project={
          !allProjects && projectKey && projectId ? { id: projectId, ref: projectKey } : null
        }
        currentProjectId={projectId}
        enabled={term !== '' && (allProjects || hasProject)}
        shown={issuesAnswered}
        onClose={onClose}
      />
      {allProjects && (issuesAnswered || !hasProject) && (
        <CommandPaletteOtherIssues
          hits={others.hits}
          words={words}
          fetching={!hasProject && !others.answered}
          onOpenIssue={(hit) => {
            onClose();
            const slug = projects?.find((p) => p.ref === hit.projectRef)?.workspaceSlug ?? ws;
            router.push(issuePath(slug, hit.projectRef, hit.sequenceNumber));
          }}
        />
      )}
      {issuesAnswered && children}
    </>
  );
}
