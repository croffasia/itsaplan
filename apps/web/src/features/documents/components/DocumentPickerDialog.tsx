'use client';

import { useState } from 'react';
import { FileText, Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import DocumentSpaceTag from '@/components/common/DocumentSpaceTag';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  useDocumentPickerResults,
  type DocumentPickerSource,
} from '../hooks/useDocumentPickerResults';

// Picks a live page from `source`, as wide as the command palette. Where pages of several Docs
// are listed, a page outside the project of the work item or initiative is tagged with its Docs.
export default function DocumentPickerDialog({
  source,
  excludeIds,
  title,
  emptyText,
  onPick,
  onClose,
}: {
  source: DocumentPickerSource;
  excludeIds: Set<number>;
  title?: string;
  emptyText?: string;
  onPick: (document: ProjectDocumentSummary) => void;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query.trim(), 250);
  const results = useDocumentPickerResults(source, debounced);
  const choices = results.pages.filter((document) => !excludeIds.has(document.id));
  const tagged = (document: ProjectDocumentSummary) =>
    source.kind === 'workspace' || (source.kind === 'project' && document.projectId === null);
  let empty = emptyText ?? t('linkWorkItem.noDocuments');
  if (results.loading) empty = t('linkWorkItem.loading');
  else if (results.failed) empty = t('loadFailed');

  return (
    <CommandDialog
      open
      onOpenChange={onClose}
      shouldFilter={false}
      className="sm:max-w-2xl"
      title={title ?? t('linkWorkItem.selectDocument')}
      description={t('linkWorkItem.searchDocuments')}
    >
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder={t('linkWorkItem.searchDocuments')}
      />
      <CommandList>
        <CommandEmpty>{empty}</CommandEmpty>
        <CommandGroup>
          {choices.map((document) => (
            <CommandItem
              key={document.id}
              value={String(document.id)}
              className="gap-3"
              onSelect={() => onPick(document)}
            >
              <span className="grid size-5 shrink-0 place-items-center text-base leading-none text-muted-foreground">
                {document.icon || <FileText />}
              </span>
              <span className="min-w-0 flex-1 truncate" dir="auto">
                {document.title.trim() || t('untitled')}
              </span>
              {document.isPrivate && (
                <Lock className="size-3.5! text-muted-foreground" aria-label={t('privatePage')} />
              )}
              {tagged(document) && <DocumentSpaceTag space={document} />}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
