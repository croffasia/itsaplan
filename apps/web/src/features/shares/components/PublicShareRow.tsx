import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CircleDot, Copy, File, List, type LucideIcon, Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { copyText } from '@/utils/clipboard';
import { formatDateTime } from '@/utils/dates';
import { shareUrl } from '@/utils/paths';
import RowAction from '@/components/common/RowAction';
import { TableCell, TableRow } from '@/components/ui/table';
import type { ShareKind } from '../services/shares.service';
import type { ShareExtra, ShareRow } from '../utils/shareRows';
import PublicShareRowMenu from './PublicShareRowMenu';

const KIND = {
  documents: { icon: File, label: 'overviewDocument' },
  issues: { icon: CircleDot, label: 'overviewIssue' },
  views: { icon: List, label: 'overviewView' },
} as const satisfies Record<ShareKind, { icon: LucideIcon; label: string }>;

const EXTRA = {
  fullDetails: 'fullDetails',
  subpages: 'overviewSubpages',
  linkedIssues: 'overviewLinkedIssues',
} as const satisfies Record<ShareExtra, string>;

// The whole row opens the shared item in the app; its name is also a real anchor, so a
// middle or cmd click opens it in a new tab. A link that does not open is not offered.
export default function PublicShareRow({ projectKey, row }: { projectKey: string; row: ShareRow }) {
  const t = useTranslations('common.share');
  const tDocuments = useTranslations('documents');
  const router = useRouter();
  const { icon: KindIcon, label } = KIND[row.kind];

  async function copyLink() {
    if (await copyText(shareUrl(row.publicPath))) toast.success(tDocuments('publicLink.copied'));
    else toast.error(t('copyFailed'));
  }

  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(row.href)}>
      <TableCell className="px-3 py-3">
        <Link
          href={row.href}
          onClick={(e) => e.stopPropagation()}
          dir="auto"
          className="block min-w-0 truncate text-sm font-medium"
        >
          {row.title || tDocuments('untitled')}
        </Link>
      </TableCell>
      <TableCell className="px-3 py-3">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <KindIcon className="size-3.5 shrink-0" />
          {t(label)}
        </span>
      </TableCell>
      <TableCell className="px-3 py-3 text-sm whitespace-normal text-muted-foreground">
        {row.extras.length > 0 ? (
          row.extras.map((extra) => (
            <span key={extra} className="block">
              {t(EXTRA[extra])}
            </span>
          ))
        ) : (
          <Minus className="size-3.5" />
        )}
      </TableCell>
      <TableCell className="px-3 py-3 text-sm text-muted-foreground">
        {row.expiresAt ? formatDateTime(row.expiresAt) : t('neverExpires')}
      </TableCell>
      {/* The menu renders in a portal, but its clicks still bubble to the row. */}
      <TableCell className="px-1 py-1.5" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-end">
          {row.opens && (
            <RowAction icon={Copy} label={tDocuments('copyLink')} onClick={() => void copyLink()} />
          )}
          {(row.opens || row.canRevoke) && <PublicShareRowMenu projectKey={projectKey} row={row} />}
        </div>
      </TableCell>
    </TableRow>
  );
}
