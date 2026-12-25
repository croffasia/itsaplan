'use client';

import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { useTranslations } from 'next-intl';
import type { ProjectDocument, ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import type { DocumentPlacement } from '../../utils/documentMove';
import DocumentDetailsAccessGroup from './DocumentDetailsAccessGroup';
import DocumentDetailsApprovals from './DocumentDetailsApprovals';
import DocumentDetailsAssets from './DocumentDetailsAssets';
import DocumentDetailsHistory from './DocumentDetailsHistory';
import DocumentDetailsInfoGroup from './DocumentDetailsInfoGroup';
import DocumentDetailsWorkItems from './DocumentDetailsWorkItems';
import DocumentMoveDialog from '../DocumentMoveDialog';
import DocumentSidePanel from './DocumentSidePanel';

export default function DocumentEditorInspector({
  spaceKey,
  document,
  ancestors,
  editor,
  canUpload,
  canDeleteAssets,
  canReadWorkItems,
  canLinkWorkItems,
  onTransferOwner,
  onOpenAccess,
  onMove,
  onOpenHistory,
  onClose,
  focus,
}: {
  spaceKey: string;
  document: ProjectDocument;
  ancestors: ProjectDocumentSummary[];
  editor: Editor | null;
  canUpload: boolean;
  canDeleteAssets: boolean;
  canReadWorkItems: boolean;
  canLinkWorkItems: boolean;
  onTransferOwner?: (userId: string) => void;
  onOpenAccess?: () => void;
  onMove?: (move: DocumentPlacement, parent: ProjectDocumentSummary | null) => void;
  onOpenHistory: (revisionId?: number) => void;
  onClose: () => void;
  // The section to scroll to, a new object each time the page asks for it.
  focus: { section: 'work' } | null;
}) {
  const t = useTranslations('documents');
  const [moveOpen, setMoveOpen] = useState(false);
  useEffect(() => {
    if (focus)
      window.document
        .getElementById(`document-details-${focus.section}`)
        ?.scrollIntoView({ block: 'start' });
  }, [focus]);
  const text = editor && !editor.isDestroyed ? editor.getText() : document.content;
  const wordCount = text.split(/\s+/).filter(Boolean).length;

  return (
    <DocumentSidePanel label={t('details')} closeLabel={t('closeDetails')} onClose={onClose}>
      <div className="min-h-0 flex-1 [scrollbar-width:thin] overflow-y-auto px-4 pt-1 pb-8">
        <DocumentDetailsAccessGroup
          spaceKey={spaceKey}
          document={document}
          parent={ancestors.at(-1) ?? null}
          onTransferOwner={onTransferOwner}
          onOpenAccess={onOpenAccess}
          onMove={onMove && (() => setMoveOpen(true))}
        />
        <DocumentDetailsInfoGroup document={document} wordCount={wordCount} />
        <DocumentDetailsApprovals documentId={document.id} />
        {canReadWorkItems && (
          <DocumentDetailsWorkItems
            spaceKey={spaceKey}
            documentId={document.id}
            canLink={canLinkWorkItems}
          />
        )}
        <DocumentDetailsAssets
          spaceKey={spaceKey}
          documentId={document.id}
          editor={editor}
          canUpload={canUpload}
          canDelete={canDeleteAssets}
        />
        <DocumentDetailsHistory
          spaceKey={spaceKey}
          documentId={document.id}
          version={document.version}
          onOpen={onOpenHistory}
        />
      </div>
      {onMove && moveOpen && (
        <DocumentMoveDialog
          spaceKey={spaceKey}
          documentId={document.id}
          onPick={(move, parent) => {
            setMoveOpen(false);
            onMove(move, parent);
          }}
          onClose={() => setMoveOpen(false)}
        />
      )}
    </DocumentSidePanel>
  );
}
