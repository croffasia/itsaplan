import { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { spaceKeyOf, type IssueDocumentLink } from '@/lib/api/endpoints/documents';
import PreviewModal from '@/components/common/overlay/PreviewModal';
import { Button } from '@/components/ui/button';
import { useDocumentHref } from '@/hooks/useDocumentHref';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { documentPath } from '@/utils/paths';
import DocumentPreviewContent from './DocumentPreviewContent';

// The Docs pages linked to a work item, read one at a time. The header opens the page
// itself. The arrows step through the links in the order of the list and wrap around at
// either end. A page linked here is of the project `projectKey`, of its team's own Docs
// or of the workspace's.
export default function DocumentPreviewDialog({
  projectKey,
  links,
  link,
  onClose,
}: {
  projectKey: string;
  links: IssueDocumentLink[];
  link: IssueDocumentLink;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const hrefOf = useDocumentHref();
  const [shown, setShown] = useState(link);

  const index = links.findIndex((l) => l.documentId === shown.documentId);
  const count = links.length;
  const step =
    index >= 0 && count > 1
      ? (direction: 1 | -1) => setShown(links[(index + direction + count) % count])
      : undefined;

  const title = shown.title.trim() || t('untitled');
  const href =
    shown.projectId === null
      ? hrefOf(shown, shown.documentId)
      : documentPath(ws, projectKey, shown.documentId);
  const openLabel = t('openPage', { title });

  return (
    <PreviewModal
      title={title}
      wide="2xl"
      onStep={step}
      onClose={onClose}
      controls={
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground hover:text-foreground"
        >
          <Link href={href} aria-label={openLabel} title={openLabel}>
            <ArrowUpRight />
          </Link>
        </Button>
      }
    >
      <DocumentPreviewContent
        spaceKey={spaceKeyOf(shown, () => projectKey)}
        documentId={shown.documentId}
      />
    </PreviewModal>
  );
}
