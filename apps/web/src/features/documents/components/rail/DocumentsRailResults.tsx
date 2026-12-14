'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DocumentSpace, ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { Button } from '@/components/ui/button';
import { useDocumentLinks } from '../../context/documentLinks';
import DocumentsSpaceLabel from '../DocumentsSpaceLabel';
import DocumentsRailEmpty from './DocumentsRailEmpty';
import DocumentsRailIcon from '../DocumentsRailIcon';
import DocumentsRailLink from './DocumentsRailLink';

// The API matches titles and page text. Under Home each result carries the key or name of its
// space.
export default function DocumentsRailResults({
  query,
  results,
  activeId,
  keyOf,
  create,
}: {
  query: string;
  results: ProjectDocumentSummary[] | undefined;
  activeId: number | null;
  keyOf: (space: DocumentSpace) => string;
  create?: { creating: boolean; onCreate: (title: string) => void };
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();

  if (!results) {
    return <p className="py-4 ps-6.5 pe-3 text-[13px] text-muted-foreground">{t('searching')}</p>;
  }
  if (results.length === 0) {
    return (
      <DocumentsRailEmpty
        title={t('noResults')}
        description={t('noResultsHint')}
        action={
          create && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 max-w-full px-2.5 text-[13px]"
              disabled={create.creating}
              onClick={() => create.onCreate(query)}
            >
              <Plus />
              <span className="truncate" dir="auto">
                {t('newPageNamed', { title: query })}
              </span>
            </Button>
          )
        }
      />
    );
  }
  return (
    <div>
      <p className="flex h-7 items-center ps-6.5 text-xs font-medium text-muted-foreground">
        {t('resultCount', { count: results.length })}
      </p>
      {results.map((result) => {
        const spaceKey = keyOf(result);
        return (
          <DocumentsRailLink
            key={result.id}
            href={links.page(spaceKey, result.id)}
            active={result.id === activeId}
            icon={<DocumentsRailIcon icon={result.icon} />}
            title={result.title.trim() || t('untitled')}
            detail={
              links.inHome ? (
                <DocumentsSpaceLabel spaceKey={spaceKey} className="max-w-16" />
              ) : undefined
            }
          />
        );
      })}
    </div>
  );
}
