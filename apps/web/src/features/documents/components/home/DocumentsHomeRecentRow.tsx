'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import Avatar from '@/components/common/Avatar';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { useSession } from '@/lib/auth-client';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentLinks } from '../../context/documentLinks';
import { useDocumentSpace } from '../../context/documentSpace';
import type { DocumentHomeRecentItem } from '../../utils/documentHome';
import { documentAncestors } from '../../utils/documentTree';
import DocumentsSpaceLabel from '../DocumentsSpaceLabel';
import DocumentsRailIcon from '../DocumentsRailIcon';

export default function DocumentsHomeRecentRow({
  spaceKey,
  documents,
  item,
  showAuthor,
}: {
  spaceKey: string;
  documents: ProjectDocumentSummary[];
  item: DocumentHomeRecentItem;
  showAuthor: boolean;
}) {
  const t = useTranslations('documents');
  const links = useDocumentLinks();
  const relativeTime = useRelativeTime();
  const space = useDocumentSpace();
  const userId = useSession().data?.user.id;
  const { document, at } = item;
  const ancestors = documentAncestors(document, documents);
  const path =
    ancestors.map((ancestor) => ancestor.title.trim() || t('untitled')).join(' / ') ||
    (document.visibility === 'private' ? t('privatePages') : '');
  const authorId = document.updatedByUserId;
  // The people of the open space name the author; a list across spaces shows none.
  const people = space?.key === spaceKey ? space.people : null;
  const author = people?.find((candidate) => candidate.userId === authorId);
  const authorName =
    authorId === userId ? t('home.you') : (author?.name ?? t('comments.unknownAuthor'));

  return (
    <Link
      href={links.page(spaceKey, document.id)}
      className="flex h-10 min-w-0 items-center gap-3 rounded-md px-2 transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      {links.inHome && <DocumentsSpaceLabel spaceKey={spaceKey} className="w-12" />}
      <DocumentsRailIcon icon={document.icon} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span className="truncate text-sm font-medium" dir="auto">
          {document.title.trim() || t('untitled')}
        </span>
        {path && (
          <span className="min-w-0 truncate text-xs text-muted-foreground" dir="auto">
            {path}
          </span>
        )}
      </span>
      {showAuthor && people && authorId && (
        <span className="shrink-0" title={authorName}>
          <Avatar name={author?.name ?? authorName} image={author?.image} />
          <span className="sr-only" dir="auto">
            {authorName}
          </span>
        </span>
      )}
      <time
        dateTime={new Date(at).toISOString()}
        className="w-26 shrink-0 text-end text-[13px] whitespace-nowrap text-muted-foreground tabular-nums"
      >
        {Date.now() - at < 60_000 ? t('home.justNow') : relativeTime(new Date(at))}
      </time>
    </Link>
  );
}
