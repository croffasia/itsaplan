import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText, Loader2, Lock, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { IssueDocumentLink } from '@/lib/api/endpoints/documents';
import ArchivedBadge from './ArchivedBadge';
import DocumentSpaceTag from './DocumentSpaceTag';
import { Button } from '@/components/ui/button';
import { documentPath, homeDocumentPath } from '@/utils/paths';
import { useDocumentHref } from '@/hooks/useDocumentHref';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { cn } from '@/lib/utils';

// The Docs pages linked to one owner — a work item or an initiative — with the
// loading, error and empty states around them. The owner's own heading and the
// picker that adds a link stay with the caller. In a list across projects each link carries
// its own `projectRef`. On a page under Home (`home`) a click opens a project page in Home's Docs;
// a modified click keeps the link's project page in a new tab or window. A page of a team's own
// Docs or of the workspace's opens under Home everywhere. With `onOpen` a plain click hands the
// page to the caller instead, and a modified click still opens it in a new tab or window. A page
// outside `projectKey` is tagged with its Docs.
export default function DocumentLinkList({
  namespace,
  projectKey,
  home = false,
  links,
  canUnlink,
  unlinkingId,
  onUnlink,
  onOpen,
  className,
}: {
  // Both catalogues carry the same keys; the wording differs per owner.
  namespace: 'issue.documents' | 'initiatives.documents';
  projectKey: string | null;
  home?: boolean;
  links: {
    isLoading: boolean;
    isError: boolean;
    data?: (IssueDocumentLink & { projectRef?: string })[];
    refetch: () => unknown;
  };
  canUnlink: boolean;
  // The page whose unlink is in flight, so only its button spins.
  unlinkingId: number | null;
  onUnlink: (link: IssueDocumentLink) => void;
  onOpen?: (link: IssueDocumentLink) => void;
  className?: string;
}) {
  const t = useTranslations(namespace);
  const ws = useWorkspaceSlug();
  const router = useRouter();
  const hrefOf = useDocumentHref();

  if (links.isLoading) {
    return (
      <div className={cn('flex h-12 items-center justify-center text-muted-foreground', className)}>
        <Loader2 className="size-4 animate-spin" />
      </div>
    );
  }

  if (links.isError) {
    return (
      <button
        type="button"
        className={cn(
          'w-full rounded-md border border-dashed px-3 py-4 text-xs text-muted-foreground hover:text-foreground',
          className,
        )}
        onClick={() => void links.refetch()}
      >
        {t('loadFailed')}
      </button>
    );
  }

  if (!links.data?.length) {
    return (
      <p
        className={cn(
          'rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground',
          className,
        )}
      >
        {t('empty')}
      </p>
    );
  }

  return (
    <div className={cn('-mx-2 flex flex-col', className)}>
      {links.data.map((link) => {
        const ref = link.projectRef ?? projectKey ?? '';
        const own = link.projectId === null;
        const href = own ? hrefOf(link, link.documentId) : documentPath(ws, ref, link.documentId);
        return (
          <div
            key={link.documentId}
            className="group flex min-h-9 items-center gap-2.5 rounded-md px-2 hover:bg-accent/50"
          >
            <Link
              href={href}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                if (onOpen) {
                  e.preventDefault();
                  onOpen(link);
                  return;
                }
                if (!home || own) return;
                e.preventDefault();
                router.push(homeDocumentPath(ws, ref, link.documentId));
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="grid size-4 shrink-0 place-items-center text-sm leading-none text-subtle-foreground">
                {link.icon || <FileText className="size-4" />}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm" dir="auto">
                {link.title.trim() || t('untitled')}
              </span>
              {link.isPrivate && <Lock className="size-3.5 text-muted-foreground" />}
              {link.archived && <ArchivedBadge />}
              {(home || own) && <DocumentSpaceTag space={link} />}
            </Link>
            {canUnlink && (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="shrink-0 text-subtle-foreground opacity-100 hover:text-destructive sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                aria-label={t('remove', { title: link.title || t('untitled') })}
                disabled={unlinkingId !== null}
                onClick={() => onUnlink(link)}
              >
                {unlinkingId === link.documentId ? <Loader2 className="animate-spin" /> : <X />}
              </Button>
            )}
          </div>
        );
      })}
    </div>
  );
}
