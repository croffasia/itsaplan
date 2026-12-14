'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from '@/components/ui/command';
import { useDocumentsQuery } from '@/services/documents.service';
import { matchWords } from '@/utils/filterFields';
import type { WorkspaceDocumentsSpace } from '../hooks/useDocumentsOfWorkspace';
import { useDocumentMoveTargets } from '../hooks/useDocumentMoveTargets';
import { documentMoveToParent, type DocumentPlacement } from '../utils/documentMove';
import DocumentMoveOptions from './DocumentMoveOptions';
import DocumentMoveSpaceDialog from './DocumentMoveSpaceDialog';

// Under Home, when the user may take the page out of its Docs, the dialog also lists the other
// Docs they add pages to. A pick there asks before the page moves; a pick in its own Docs moves
// it through onPick.
export default function DocumentMoveDialog({
  spaceKey,
  documentId,
  onPick,
  onClose,
}: {
  spaceKey: string;
  documentId: number;
  onPick: (move: DocumentPlacement, parent: ProjectDocumentSummary | null) => void;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const documents = useDocumentsQuery(spaceKey);
  const all = documents.data ?? [];
  // The row of a filtered list can show a page without its parent, so the page
  // is read from the whole list.
  const source = all.find((document) => document.id === documentId);
  const { current, others } = useDocumentMoveTargets(spaceKey, source);
  const [elsewhere, setElsewhere] = useState<{
    target: WorkspaceDocumentsSpace;
    placement: DocumentPlacement;
  } | null>(null);
  const name = (document: ProjectDocumentSummary) => document.title.trim() || t('untitled');

  if (source && elsewhere) {
    return (
      <DocumentMoveSpaceDialog
        spaceKey={spaceKey}
        document={source}
        target={elsewhere.target}
        placement={elsewhere.placement}
        onClose={onClose}
      />
    );
  }

  return (
    <CommandDialog
      open
      onOpenChange={onClose}
      // A space's name is a keyword of all its places, so a fuzzy match on it lists every space.
      filter={matchWords}
      title={t('moveTo')}
      description={others.length > 0 ? t('moveToProjectDescription') : t('moveToDescription')}
    >
      <CommandInput placeholder={t('search')} />
      <CommandList>
        <CommandEmpty>
          {documents.isLoading ? t('linkWorkItem.loading') : t('noResults')}
        </CommandEmpty>
        {source && (
          <CommandGroup
            heading={
              others.length > 0 && current ? current.name : t('movePage', { title: name(source) })
            }
          >
            <DocumentMoveOptions
              source={source}
              pages={all}
              onSelect={(parent) =>
                onPick(documentMoveToParent(source, parent?.id ?? null, all), parent)
              }
            />
          </CommandGroup>
        )}
        {source &&
          others.map(({ space, pages }) => {
            if (!pages) return null;
            return (
              <CommandGroup key={space.key} heading={space.name}>
                <DocumentMoveOptions
                  source={source}
                  pages={pages}
                  space={space}
                  onSelect={(parent) =>
                    setElsewhere({
                      target: space,
                      placement: documentMoveToParent(source, parent?.id ?? null, pages),
                    })
                  }
                />
              </CommandGroup>
            );
          })}
      </CommandList>
    </CommandDialog>
  );
}
