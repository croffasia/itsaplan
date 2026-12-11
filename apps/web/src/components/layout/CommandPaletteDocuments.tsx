import { useRouter } from 'next/navigation';
import { FileText, LockKeyhole } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDocumentsQuery } from '@/services/documents.service';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useRecentDocuments } from '@/hooks/useDocumentNavigation';
import { documentPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { DOCUMENT_PREFIX } from '@/utils/commandFilter';
import { CommandGroup, CommandItem, CommandSeparator } from '@/components/ui/command';

// `shown` false still loads the documents, so they appear the moment it turns true.
export default function CommandPaletteDocuments({
  projectKey,
  query,
  enabled,
  shown = true,
  onClose,
}: {
  projectKey: string | null;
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
  const allowed = features.documents && can('documents', 'read');
  const result = useDocumentsQuery(projectKey, query, false, enabled && allowed, true);
  if (!enabled || !shown || !allowed || !projectKey) return null;
  const documents = result.data ?? [];
  const hits = query
    ? documents.slice(0, 12)
    : documents
        .filter((item) => recent.ids.includes(item.id) || item.isFavorite)
        .sort((a, b) => {
          const ai = recent.ids.indexOf(a.id);
          const bi = recent.ids.indexOf(b.id);
          return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
        })
        .slice(0, 8);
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
        {hits.map((item, index) => (
          <CommandItem
            key={item.id}
            value={`${DOCUMENT_PREFIX}${index}`}
            onSelect={() => {
              recent.visit(item.id);
              onClose();
              router.push(documentPath(ws, projectKey, item.id));
            }}
          >
            <FileText />
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {item.title || t('untitled')}
            </span>
            {item.isPrivate && <LockKeyhole className="size-3 text-muted-foreground" />}
          </CommandItem>
        ))}
      </CommandGroup>
    </>
  );
}
