'use client';

import { useState } from 'react';
import DocumentLinkList from '@/components/common/DocumentLinkList';
import DocumentPickerDialog from '@/features/documents/components/DocumentPickerDialog';
import DocumentPreviewDialog from '@/features/documents/components/DocumentPreviewDialog';
import {
  useIssueDocumentLinksQuery,
  useLinkDocumentIssue,
  useUnlinkDocumentIssue,
} from '@/features/documents/services/documents.service';
import { useTranslations } from 'next-intl';
import {
  spaceKeyOf,
  type DocumentSpace,
  type IssueDocumentLink,
} from '@/lib/api/endpoints/documents';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import IssueSection from './IssueSection';
import IssueSectionAddButton from './IssueSectionAddButton';
import IssueSectionHeading from './IssueSectionHeading';

// The Docs pages linked to the issue. A click reads a page in a dialog; a modified click
// opens it in a new tab. The section stays off the page while none is linked; the issue's
// add bar opens the same picker as the heading's button.
export default function IssueDocumentsPanel({
  projectKey,
  issueId,
  canRead,
  canLink,
  adding,
  onAddingChange,
}: {
  projectKey: string;
  issueId: number;
  canRead: boolean;
  canLink: boolean;
  // Whether the page picker is open. Held by the issue detail, whose add bar opens it
  // too.
  adding: boolean;
  onAddingChange: (adding: boolean) => void;
}) {
  const t = useTranslations('issue.documents');
  const { open, toggle } = usePersistedOpen('issue-documents-open');
  const links = useIssueDocumentLinksQuery(projectKey, issueId, canRead);
  const linkDocument = useLinkDocumentIssue();
  const unlinkDocument = useUnlinkDocumentIssue();
  const [opened, setOpened] = useState<IssueDocumentLink | null>(null);
  const linkedIds = new Set((links.data ?? []).map((link) => link.documentId));
  // A page linked here is of this project, of its team's own Docs or of the workspace's.
  const linkOf = (documentId: number, space: DocumentSpace) => ({
    documentId,
    issueId,
    documentKey: spaceKeyOf(space, () => projectKey),
    projectKey,
  });

  if (!canRead) return null;

  const picker = adding && (
    <DocumentPickerDialog
      source={{ kind: 'project', key: projectKey }}
      excludeIds={linkedIds}
      onClose={() => onAddingChange(false)}
      onPick={(document) => {
        void linkDocument
          .mutateAsync(linkOf(document.id, document))
          .then(() => onAddingChange(false))
          .catch(() => undefined);
      }}
    />
  );

  // A failed read still shows the section, so its error is not mistaken for no links.
  if (linkedIds.size === 0 && !links.isError) return picker;

  return (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('title')}
        tally={linkedIds.size > 0 ? String(linkedIds.size) : undefined}
        open={open}
        onToggle={toggle}
        actions={
          canLink && (
            <IssueSectionAddButton
              label={t('add')}
              disabled={linkDocument.isPending}
              onClick={() => onAddingChange(true)}
            />
          )
        }
      />

      {open && (
        <DocumentLinkList
          namespace="issue.documents"
          projectKey={projectKey}
          links={links}
          canUnlink={canLink}
          unlinkingId={
            unlinkDocument.isPending ? (unlinkDocument.variables?.documentId ?? null) : null
          }
          onUnlink={(link) => unlinkDocument.mutate(linkOf(link.documentId, link))}
          onOpen={setOpened}
        />
      )}

      {opened && (
        <DocumentPreviewDialog
          projectKey={projectKey}
          links={links.data ?? []}
          link={opened}
          onClose={() => setOpened(null)}
        />
      )}

      {picker}
    </IssueSection>
  );
}
