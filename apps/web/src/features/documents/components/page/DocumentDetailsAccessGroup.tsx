import type { ReactNode } from 'react';
import { FileText, Folder } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDocument, ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentLinks, useHomeDocumentSpaces } from '../../context/documentLinks';
import { useDocumentSpace } from '../../context/documentSpace';
import { useDocumentAccessLabel } from '../../hooks/useDocumentAccessLabel';
import { DOCUMENT_ACCESS_ICON } from '../../utils/documentAccess';
import DocumentDetailsGroup from './DocumentDetailsGroup';
import DocumentDetailsOwner from './DocumentDetailsOwner';
import DocumentDetailsProject from './DocumentDetailsProject';
import DocumentDetailsPublicLink from './DocumentDetailsPublicLink';
import DocumentDetailsTeam from './DocumentDetailsTeam';
import DocumentDetailsValue from './DocumentDetailsValue';

// Who owns and sees the page, and where it sits. Under Home, where pages of every space share one
// list, that includes its team and project.
export default function DocumentDetailsAccessGroup({
  spaceKey,
  document,
  parent,
  onTransferOwner,
  onOpenAccess,
  onMove,
}: {
  spaceKey: string;
  document: ProjectDocument;
  parent: ProjectDocumentSummary | null;
  onTransferOwner?: (userId: string) => void;
  onOpenAccess?: () => void;
  onMove?: () => void;
}) {
  const t = useTranslations('documents');
  const space = useDocumentSpace();
  const accessLabel = useDocumentAccessLabel();
  const { inHome } = useDocumentLinks();
  const home = useHomeDocumentSpaces().find((one) => one.key === spaceKey);
  const archived = document.archivedAt !== null;
  const AccessIcon = DOCUMENT_ACCESS_ICON[document.visibility];
  const LocationIcon = parent ? FileText : Folder;
  const shared = Boolean(document.shareToken) && !archived && Boolean(space?.sharingEnabled);
  const owner = space?.people.find((person) => person.userId === document.ownerUserId) ?? null;
  const homeRows: [string, ReactNode][] = [];
  if (inHome && home?.teamName) {
    homeRows.push([
      t('inspector.team'),
      <DocumentDetailsTeam
        key="team"
        name={home.teamName}
        image={home.teamImage}
        onMove={home.kind === 'team' ? onMove : undefined}
      />,
    ]);
  }
  if (inHome && home?.kind === 'project') {
    homeRows.push([
      t('inspector.project'),
      <DocumentDetailsProject
        key="project"
        projectRef={home.key}
        name={home.name}
        onMove={onMove}
      />,
    ]);
  }

  return (
    <DocumentDetailsGroup
      id="access"
      label={t('privacy')}
      rows={[
        [
          t('owner'),
          <DocumentDetailsOwner
            key="owner"
            spaceKey={spaceKey}
            documentId={document.id}
            ownerId={document.ownerUserId}
            name={owner?.name ?? t('unknownAuthor')}
            image={owner?.image ?? null}
            onTransfer={onTransferOwner}
          />,
        ],
        [
          t('privacy'),
          <DocumentDetailsValue
            key="access"
            interactive={Boolean(onOpenAccess)}
            onClick={onOpenAccess}
          >
            <AccessIcon />
            <span className="truncate">
              {document.visibility === 'restricted'
                ? t('inspector.people', { count: document.memberIds.length + 1 })
                : accessLabel(document.visibility)}
            </span>
          </DocumentDetailsValue>,
        ],
        [
          t('publicLink.title'),
          <DocumentDetailsPublicLink
            key="link"
            shared={shared}
            expiresAt={document.shareExpiresAt}
            onOpenAccess={onOpenAccess}
          />,
        ],
        ...homeRows,
        [
          t('inspector.location'),
          <DocumentDetailsValue
            key="location"
            interactive={Boolean(onMove)}
            title={t('moveTo')}
            onClick={onMove}
          >
            {parent?.icon ? <span aria-hidden>{parent.icon}</span> : <LocationIcon />}
            <span className="truncate" dir="auto">
              {parent ? parent.title.trim() || t('untitled') : t('topLevel')}
            </span>
          </DocumentDetailsValue>,
        ],
      ]}
    />
  );
}
