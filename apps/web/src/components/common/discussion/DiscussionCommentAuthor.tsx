'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { DiscussionMessage } from '@/lib/api/endpoints/discussions';
import Avatar from '@/components/common/Avatar';
import { formatTime } from '@/utils/dates';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';

// Who wrote a message and when. In an initiative's discussion a message of one of its issues
// names that issue.
export default function DiscussionCommentAuthor({
  author,
  issue,
  createdAt,
  editedAt,
}: Pick<DiscussionMessage, 'author' | 'issue' | 'createdAt' | 'editedAt'>) {
  const t = useTranslations('discussions');
  const ws = useWorkspaceSlug();
  const name = author.name ?? t('unknown');

  return (
    <>
      <Avatar name={name} image={author.image} className="size-6 shrink-0 text-[10px]" />
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-[13px] font-semibold">{name}</span>
        {author.agent && (
          <span className="rounded-sm bg-muted px-1.5 text-[11px] font-medium text-muted-foreground">
            {t('agent')}
          </span>
        )}
        {issue && (
          <Link
            href={issuePath(ws, issue.projectRef, Number(issue.identifier.split('-').pop()))}
            dir="ltr"
            className="font-mono text-xs text-muted-foreground hover:text-foreground"
          >
            {issue.identifier}
          </Link>
        )}
      </span>
      <span className="shrink-0 text-xs text-subtle-foreground">
        · {formatTime(createdAt)}
        {editedAt && ` · ${t('edited')}`}
      </span>
    </>
  );
}
