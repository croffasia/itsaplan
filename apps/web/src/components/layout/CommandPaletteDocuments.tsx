import { useRouter } from 'next/navigation';
import { FileText, LockKeyhole } from 'lucide-react';
import { useTranslations } from 'next-intl';
import DocumentSpaceTag from '@/components/common/DocumentSpaceTag';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentsQuery, useWorkspaceDocumentsSearchQuery } from '@/services/documents.service';
import { useProjectsQuery } from '@/services/projects.service';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useRecentDocuments } from '@/hooks/useDocumentNavigation';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDocumentHref } from '@/hooks/useDocumentHref';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { DOCUMENT_PREFIX } from '@/utils/commandFilter';
import { CommandGroup, CommandItem, CommandSeparator } from '@/components/ui/command';

// The open project's pages: its recent and favorite ones before anything is typed, the matches
// after. A search over every project (`allProjects`) takes the pages of every Docs the person reads
// in the workspace, the open project's first, and tags each other page with its Docs.
// `shown` false still loads the documents, so they appear the moment it turns true.
export default function CommandPaletteDocuments({
  projectKey,
  allProjects = false,
  query,
  enabled,
  shown = true,
  onClose,
}: {
  projectKey: string | null;
  allProjects?: boolean;
  query: string;
  enabled: boolean;
  shown?: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { can } = usePermissions();
  const features = useProjectFeatures();
  const recent = useRecentDocuments(projectKey);
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const projects = useProjectsQuery().data;
  const hrefOf = useDocumentHref();
  const wide = allProjects && query !== '';
  const allowed = features.documents && can('documents', 'read');
  const inProject = useDocumentsQuery(projectKey, query, false, enabled && allowed && !wide, true);
  const inWorkspace = useWorkspaceDocumentsSearchQuery(
    enabled && wide ? workspaceId : null,
    (projects ?? [])
      .filter((project) => project.workspaceSlug === ws && project.documentsEnabled)
      .map((project) => project.id),
    query,
  );
  const result = wide ? inWorkspace : inProject;
  if (!enabled || !shown || (!wide && (!allowed || !projectKey))) return null;
  const openProject = projects?.find((project) => project.ref === projectKey)?.id ?? null;
  const inOpenProject = (item: ProjectDocumentSummary) =>
    openProject !== null && item.projectId === openProject;
  const documents = result.data ?? [];
  let hits: ProjectDocumentSummary[];
  if (wide) {
    hits = [...documents]
      .sort((a, b) => Number(inOpenProject(b)) - Number(inOpenProject(a)))
      .slice(0, 12);
  } else if (query) {
    hits = documents.slice(0, 12);
  } else {
    hits = documents
      .filter((item) => recent.ids.includes(item.id) || item.isFavorite)
      .sort((a, b) => {
        const ai = recent.ids.indexOf(a.id);
        const bi = recent.ids.indexOf(b.id);
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      })
      .slice(0, 8);
  }
  if (!hits.length && !result.isError) return null;
  return (
    <>
      <CommandSeparator />
      <CommandGroup heading={query ? t('title') : t('recentAndFavorites')}>
        {result.isError && (
          <CommandItem value={`${DOCUMENT_PREFIX}error`} onSelect={() => void result.refetch()}>
            {t('loadFailed')}
          </CommandItem>
        )}
        {hits.map((item, index) => {
          const inOpen = inOpenProject(item);
          return (
            <CommandItem
              key={item.id}
              value={`${DOCUMENT_PREFIX}${index}`}
              onSelect={() => {
                if (inOpen || !wide) recent.visit(item.id);
                onClose();
                router.push(hrefOf(item, item.id));
              }}
            >
              <FileText />
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {item.title || t('untitled')}
              </span>
              {item.isPrivate && <LockKeyhole className="size-3 text-muted-foreground" />}
              {wide && !inOpen && <DocumentSpaceTag space={item} />}
            </CommandItem>
          );
        })}
      </CommandGroup>
    </>
  );
}
