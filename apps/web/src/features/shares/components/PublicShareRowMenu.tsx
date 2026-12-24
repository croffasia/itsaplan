import { useIconHover } from '@animateicons/react';
import { EllipsisIcon } from '@animateicons/react/lucide/ellipsis-icon';
import { ExternalLink, Link2Off } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useRevokeShare } from '../services/shares.service';
import type { ShareRow } from '../utils/shareRows';

export default function PublicShareRowMenu({
  projectKey,
  row,
}: {
  projectKey: string;
  row: ShareRow;
}) {
  const t = useTranslations('common.share');
  const tCommon = useTranslations('common');
  const tDocuments = useTranslations('documents');
  const menuHover = useIconHover();
  const revoke = useRevokeShare(projectKey);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={tCommon('actions')}
        {...menuHover.triggerProps}
        className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <EllipsisIcon ref={menuHover.ref} size={16} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {row.opens && (
          <DropdownMenuItem asChild>
            <a href={row.publicPath} target="_blank" rel="noreferrer">
              <ExternalLink />
              {tDocuments('publicLink.open')}
            </a>
          </DropdownMenuItem>
        )}
        {row.canRevoke && (
          <DropdownMenuItem
            variant="destructive"
            disabled={revoke.isPending}
            onSelect={() => revoke.mutate({ kind: row.kind, id: row.id })}
          >
            <Link2Off />
            {t('stopSharing')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
