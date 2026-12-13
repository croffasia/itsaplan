import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Archive,
  ArchiveRestore,
  Check,
  ClipboardCopy,
  FolderInput,
  GitBranch,
  Globe,
  Share2,
  Trash2,
} from 'lucide-react';
import type { ActionDef } from '@/lib/api/endpoints/actions';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueDetail as IssueDetailRow } from '@/lib/api/endpoints/issues';
import {
  enableIssueShare,
  disableIssueShare,
  listIssueDocumentShares,
  type ShareOptions,
} from '@/lib/api/endpoints/share';
import { matchedActions } from '@/utils/actions';
import { actionIcon } from '@/utils/actionIcons';
import { useQuickActionsQuery } from '@/services/actions.service';
import { useRestoreIssue } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import { usePermissions } from '@/hooks/usePermissions';
import { useArchiveAction } from '../../hooks/useArchiveAction';
import { ApplyActionDialog } from './ApplyActionDialog';
import { DeleteIssueDialog } from './DeleteIssueDialog';
import { buildIssueBranchName, buildIssuePrompt } from '../../utils/issuePrompt';
import { writeClipboardText } from '../../utils/clipboard';
import { useSession } from '@/lib/auth-client';
import { shareIssuePath } from '@/utils/paths';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import ShareDialog from '@/components/common/share/ShareDialog';
import MoveIssueDialog from './MoveIssueDialog';
import IssueDocumentSharesNotice from './IssueDocumentSharesNotice';
import IssueFavoriteButton from './IssueFavoriteButton';
import IssueActionsMenu, { type IssueActionItem } from './IssueActionsMenu';
import { useTranslations } from 'next-intl';

// The issue detail Actions: the manual actions whose condition matches this
// issue, plus Copy Prompt and a delete button. Owns the delete/apply
// confirmations and the mutations they run. The confirm dialogs render through a
// portal, so their position in the tree does not matter.
export default function IssueActionsBar({
  project,
  issue,
  variant = 'row',
  onDeleted,
}: {
  project: ProjectDetail;
  issue: IssueDetailRow;
  // 'row' wraps the buttons in a right-aligned row of its own. 'header' renders
  // them bare, at the smaller size the side panel's header row uses.
  variant?: 'row' | 'header';
  onDeleted?: () => void;
}) {
  const t = useTranslations('issue.actionsBar');
  const { can } = usePermissions();
  const { data: session } = useSession();
  const qc = useQueryClient();
  const canEdit = can('work_items', 'edit');
  const canDelete = can('work_items', 'delete');
  const canShare = canEdit && project.sharingEnabled;
  const actionsQuery = useQuickActionsQuery(project.project.ref);
  const { archive, dialog: archiveDialog } = useArchiveAction(project);
  const restoreIssue = useRestoreIssue(project.project.ref);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [moving, setMoving] = useState(false);
  const [confirmingAction, setConfirmingAction] = useState<ActionDef | null>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const documentShares =
    useQuery({
      queryKey: [...qk.issue(issue.id), 'document-shares'],
      queryFn: () => listIssueDocumentShares(issue.id),
      enabled: canShare,
    }).data ?? [];
  const shared = !!issue.shareToken || documentShares.length > 0;
  let shareLabel = t('sharePublicly');
  if (issue.shareToken) shareLabel = t('sharedPublicly');
  else if (documentShares.length > 0) shareLabel = t('sharedThroughDocument');
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Enabling/revoking the public link refetches the issue so its shareToken,
  // shareExtended and shareExpiresAt (which the dialog reads) stay in sync. The same
  // call creates the link and changes how much a live one exposes or when it expires.
  async function share(options: ShareOptions) {
    const state = await enableIssueShare(issue.id, options);
    await qc.invalidateQueries({ queryKey: qk.issue(issue.id) });
    return state;
  }
  async function disableShare() {
    await disableIssueShare(issue.id);
    await qc.invalidateQueries({ queryKey: qk.issue(issue.id) });
  }

  // Manual actions whose condition matches this issue, applied as one patch.
  // Applying one is a issue edit; Copy Prompt only reads the issue and is always
  // available, so the block always renders.
  const issueActions = canEdit ? matchedActions(actionsQuery.data ?? [], project, issue) : [];

  async function copyPrompt() {
    await writeClipboardText(buildIssuePrompt(issue, project, session?.user));
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 1500);
  }

  // The issue's short identifier link (/IAP-62) redirects to the canonical page URL.
  async function copyLink() {
    await navigator.clipboard.writeText(`${window.location.origin}/${issue.identifier}`);
    toast.success(t('shortLinkCopied'));
  }

  async function copyBranch() {
    await writeClipboardText(buildIssueBranchName(issue, session?.user));
    toast.success(t('branchCopied'));
  }

  const toggleArchived = () => (issue.archivedAt ? restoreIssue.mutate(issue.id) : archive(issue));

  // In the panel header the action buttons sit next to the size-7 expand/close
  // buttons, so they match that size; the row uses the roomier size.
  const btnSize = variant === 'header' ? 'icon-xs' : 'icon-sm';

  // Each action once: a button from sm up, an item of one menu on a phone. An action the
  // user may not take is left out of both.
  const items: IssueActionItem[] = [
    {
      key: 'copyLink',
      label: t('copyShortLink'),
      icon: <Share2 className="size-4" />,
      run: copyLink,
    },
    {
      key: 'copyBranch',
      label: t('copyBranch'),
      icon: <GitBranch className="size-4" />,
      run: copyBranch,
    },
    {
      key: 'copyPrompt',
      label: copied ? t('copied') : t('copyPrompt'),
      icon: copied ? (
        <Check className="size-4 text-green-500" />
      ) : (
        <ClipboardCopy className="size-4" />
      ),
      run: copyPrompt,
      menuRun: () => void copyPrompt().then(() => toast.success(t('copied'))),
    },
    ...(canShare
      ? [
          {
            key: 'share',
            label: shareLabel,
            icon: <Globe className="size-4" />,
            run: () => setSharing(true),
            active: shared,
          },
        ]
      : []),
    ...issueActions.map((a) => {
      const Icon = actionIcon(a.icon);
      return {
        key: a.id,
        label: a.name,
        icon: <Icon className="size-4" />,
        run: () => setConfirmingAction(a),
      };
    }),
    ...(canEdit
      ? [
          {
            key: 'archive',
            label: issue.archivedAt ? t('restore') : t('archive'),
            icon: issue.archivedAt ? (
              <ArchiveRestore className="size-4" />
            ) : (
              <Archive className="size-4" />
            ),
            run: toggleArchived,
          },
        ]
      : []),
    ...(canDelete
      ? [
          {
            key: 'move',
            label: t('move'),
            icon: <FolderInput className="size-4" />,
            run: () => setMoving(true),
          },
          {
            key: 'delete',
            label: t('delete'),
            icon: <Trash2 className="size-4" />,
            run: () => setConfirmingDelete(true),
            destructive: true,
          },
        ]
      : []),
  ];

  const buttons = (
    <div
      className={
        variant === 'header'
          ? 'hidden items-center gap-0.5 sm:flex'
          : 'hidden flex-wrap gap-1.5 sm:flex'
      }
    >
      <IssueFavoriteButton issueId={issue.id} size={btnSize} />
      {items.map((item) => (
        <Tooltip key={item.key}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size={btnSize}
              className={cn(
                'text-muted-foreground',
                item.destructive ? 'hover:text-destructive' : 'hover:text-foreground',
                item.active &&
                  'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300',
              )}
              onClick={item.run}
            >
              {item.icon}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{item.label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );

  const menu = (
    <IssueActionsMenu issueId={issue.id} items={items} size={btnSize} className="sm:hidden" />
  );

  return (
    <>
      {variant === 'header' ? (
        <>
          {menu}
          {buttons}
        </>
      ) : (
        <div className="mb-3 flex justify-end px-1">
          {menu}
          {buttons}
        </div>
      )}

      {confirmingDelete && (
        <DeleteIssueDialog
          project={project}
          issue={issue}
          onClose={() => setConfirmingDelete(false)}
          onDeleted={onDeleted}
        />
      )}

      {moving && (
        <MoveIssueDialog project={project} issue={issue} onClose={() => setMoving(false)} />
      )}

      {archiveDialog}

      {confirmingAction && (
        <ApplyActionDialog
          project={project}
          issue={issue}
          action={confirmingAction}
          onClose={() => setConfirmingAction(null)}
        />
      )}

      <ShareDialog
        open={sharing}
        onOpenChange={setSharing}
        title={t('shareIssue')}
        token={issue.shareToken}
        extended={issue.shareExtended}
        expiresAt={issue.shareExpiresAt}
        enable={share}
        disable={disableShare}
        pathForToken={shareIssuePath}
        notice={
          <IssueDocumentSharesNotice projectRef={project.project.ref} shares={documentShares} />
        }
      />
    </>
  );
}
