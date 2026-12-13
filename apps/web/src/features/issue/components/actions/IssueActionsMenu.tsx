import {
  Archive,
  ArchiveRestore,
  ClipboardCopy,
  FolderInput,
  GitBranch,
  Globe,
  MoreHorizontal,
  Share2,
  Star,
  StarOff,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ActionDef } from '@/lib/api/endpoints/actions';
import { useFavoriteIssuesQuery, useSetIssueFavorite } from '@/services/issues.service';
import { actionIcon } from '@/utils/actionIcons';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// The issue's actions as the items of one menu, shown on a phone in place of the row of
// buttons, which leaves the breadcrumb beside it no room there. IssueActionsBar owns the
// dialogs and passes the handlers; an action the user may not take gets none and is left
// out.
export default function IssueActionsMenu({
  issueId,
  archived,
  shareLabel,
  actions,
  size,
  className,
  onCopyLink,
  onCopyBranch,
  onCopyPrompt,
  onApplyAction,
  onShare,
  onArchive,
  onMove,
  onDelete,
}: {
  issueId: number;
  archived: boolean;
  shareLabel: string;
  actions: ActionDef[];
  size: 'icon-xs' | 'icon-sm';
  className?: string;
  onCopyLink: () => void;
  onCopyBranch: () => void;
  onCopyPrompt: () => Promise<void>;
  onApplyAction: (action: ActionDef) => void;
  onShare?: () => void;
  onArchive?: () => void;
  onMove?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations('issue.actionsBar');
  const tFavorite = useTranslations('issue.favorite');
  const tCommon = useTranslations('common');
  const favorites = useFavoriteIssuesQuery();
  const setFavorite = useSetIssueFavorite();
  const favorite = favorites.data?.some((i) => i.id === issueId) ?? false;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className={cn('text-muted-foreground hover:text-foreground', className)}
          aria-label={tCommon('actions')}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {favorites.data && (
          <DropdownMenuItem
            disabled={setFavorite.isPending}
            onClick={() => setFavorite.mutate({ id: issueId, favorite: !favorite })}
          >
            {favorite ? <StarOff /> : <Star />}
            {favorite ? tFavorite('remove') : tFavorite('add')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onCopyLink}>
          <Share2 />
          {t('copyShortLink')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCopyBranch}>
          <GitBranch />
          {t('copyBranch')}
        </DropdownMenuItem>
        {/* The menu closes on the click, which hides the button's own confirmation. */}
        <DropdownMenuItem
          onClick={() => void onCopyPrompt().then(() => toast.success(tCommon('copied')))}
        >
          <ClipboardCopy />
          {t('copyPrompt')}
        </DropdownMenuItem>
        {onShare && (
          <DropdownMenuItem onClick={onShare}>
            <Globe />
            {shareLabel}
          </DropdownMenuItem>
        )}
        {actions.map((a) => {
          const Icon = actionIcon(a.icon);
          return (
            <DropdownMenuItem key={a.id} onClick={() => onApplyAction(a)}>
              <Icon />
              {a.name}
            </DropdownMenuItem>
          );
        })}
        {onArchive && (
          <DropdownMenuItem onClick={onArchive}>
            {archived ? <ArchiveRestore /> : <Archive />}
            {archived ? t('restore') : t('archive')}
          </DropdownMenuItem>
        )}
        {onMove && (
          <DropdownMenuItem onClick={onMove}>
            <FolderInput />
            {t('move')}
          </DropdownMenuItem>
        )}
        {onDelete && (
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 />
            {t('delete')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
