import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Archive,
  ArchiveRestore,
  Clipboard,
  Download,
  FolderInput,
  GitBranch,
  Globe,
  LinkIcon,
  Trash,
  Zap,
} from 'lucide-react';
import type { ActionDef } from '@/lib/api/endpoints/actions';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { downloadBlob } from '@/utils/chartExport';
import { downloadIssue, type IssueDetail as IssueDetailRow } from '@/lib/api/endpoints/issues';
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
import { useIssueFavoriteItem } from '../../hooks/useIssueFavoriteItem';
import { ApplyActionDialog } from './ApplyActionDialog';
import { DeleteIssueDialog } from './DeleteIssueDialog';
import { buildIssueBranchName, buildIssuePrompt } from '../../utils/issuePrompt';
import { writeClipboardText } from '../../utils/clipboard';
import { useSession } from '@/lib/auth-client';
import { shareIssuePath } from '@/utils/paths';
import ShareDialog from '@/components/common/share/ShareDialog';
import MoveIssueDialog from './MoveIssueDialog';
import IssueDocumentSharesNotice from './IssueDocumentSharesNotice';
import IssueFavoriteButton from './IssueFavoriteButton';
import IssueActionButton from './IssueActionButton';
import IssueActionsMenu, { type IssueActionGroup, type IssueActionItem } from './IssueActionsMenu';
import { useTranslations } from 'next-intl';

const present = <T,>(items: (T | null)[]) => items.filter((item): item is T => item !== null);

// The issue detail Actions. A few are buttons, the rest sit in one menu, so the bar keeps one
// short row however many actions a team defines. Owns the confirmations and the mutations
// they run; the confirm dialogs render through a portal, so their position in the tree does
// not matter.
export default function IssueActionsBar({
  project,
  issue,
  variant = 'row',
  onDeleted,
}: {
  project: ProjectDetail;
  issue: IssueDetailRow;
  // 'header' is the side panel's header row: the favorite, the link and the copies are buttons,
  // and on a phone the menu alone is shown, since the breadcrumb beside it needs the room. 'row'
  // is the issue page: the same buttons in a row of their own, and from md the public link too.
  variant?: 'row' | 'header';
  onDeleted?: () => void;
}) {
  const t = useTranslations('issue.actionsBar');
  const tCommon = useTranslations('common');
  const { can } = usePermissions();
  const { data: session } = useSession();
  const qc = useQueryClient();
  const exporting = useRef(false);
  const canEdit = can('work_items', 'edit');
  const canDelete = can('work_items', 'delete');
  const canShare = canEdit && project.sharingEnabled;
  const actionsQuery = useQuickActionsQuery(project.project.ref);
  const { archive, dialog: archiveDialog } = useArchiveAction(project);
  const restoreIssue = useRestoreIssue(project.project.ref);
  const favoriteItem = useIssueFavoriteItem(issue.id);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [moving, setMoving] = useState(false);
  const [confirmingAction, setConfirmingAction] = useState<ActionDef | null>(null);
  const [sharing, setSharing] = useState(false);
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
  const issueActions = canEdit ? matchedActions(actionsQuery.data ?? [], project, issue) : [];

  async function copyPrompt() {
    await writeClipboardText(buildIssuePrompt(issue, project, session?.user));
    toast.success(t('copied'));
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
  const header = variant === 'header';
  const btnSize = header ? 'icon-xs' : 'icon-sm';

  // An action the user may not take is null.
  const linkItem: IssueActionItem = {
    key: 'copyLink',
    label: t('copyShortLink'),
    icon: <LinkIcon className="size-4" />,
    run: copyLink,
  };
  const branchItem: IssueActionItem = {
    key: 'copyBranch',
    label: t('copyBranch'),
    icon: <GitBranch className="size-4" />,
    run: copyBranch,
  };
  const promptItem: IssueActionItem = {
    key: 'copyPrompt',
    label: t('copyPrompt'),
    icon: <Clipboard className="size-4" />,
    run: copyPrompt,
  };
  const shareItem: IssueActionItem | null = canShare
    ? {
        key: 'share',
        label: shareLabel,
        icon: <Globe className="size-4" />,
        run: () => setSharing(true),
        active: shared,
      }
    : null;
  const exportItem: IssueActionItem | null = can('work_items', 'read')
    ? {
        key: 'exportIssue',
        label: t('exportIssue'),
        icon: <Download className="size-4" />,
        run: async () => {
          if (exporting.current) return;
          exporting.current = true;
          try {
            const blob = await downloadIssue(issue.id);
            downloadBlob(blob, `${issue.identifier.replace(/[^a-zA-Z0-9_-]/g, '_')}.xlsx`);
            toast.success(t('exportSuccess'));
          } catch {
            toast.error(t('exportFailed'));
          } finally {
            exporting.current = false;
          }
        },
      }
    : null;
  const moveItem: IssueActionItem | null = canDelete
    ? {
        key: 'move',
        label: t('move'),
        icon: <FolderInput className="size-4" />,
        run: () => setMoving(true),
      }
    : null;
  const archiveItem: IssueActionItem | null = canEdit
    ? {
        key: 'archive',
        label: issue.archivedAt ? t('restore') : t('archive'),
        icon: issue.archivedAt ? (
          <ArchiveRestore className="size-4" />
        ) : (
          <Archive className="size-4" />
        ),
        run: toggleArchived,
      }
    : null;
  const deleteItem: IssueActionItem | null = canDelete
    ? {
        key: 'delete',
        label: t('delete'),
        icon: <Trash className="size-4" />,
        run: () => setConfirmingDelete(true),
        destructive: true,
      }
    : null;
  const teamActions =
    issueActions.length > 0
      ? {
          key: 'teamActions',
          label: tCommon('actions'),
          icon: <Zap className="size-4" />,
          items: issueActions.map((a) => {
            const Icon = actionIcon(a.icon);
            return {
              key: a.id,
              label: a.name,
              icon: <Icon className="size-4" />,
              run: () => setConfirmingAction(a),
            };
          }),
        }
      : null;

  const tail: IssueActionGroup[] = [
    { items: present([teamActions]) },
    { items: present([deleteItem]) },
  ];
  // A public issue shows its link on the bar wherever the share button is in the menu.
  const sharedBadge = shared && shareItem;

  const bar = header ? (
    <>
      <div className="hidden items-center gap-0.5 sm:flex">
        {sharedBadge && <IssueActionButton item={sharedBadge} size={btnSize} />}
        <IssueFavoriteButton issueId={issue.id} size={btnSize} />
        <IssueActionButton item={linkItem} size={btnSize} />
        <IssueActionButton item={branchItem} size={btnSize} />
        <IssueActionButton item={promptItem} size={btnSize} />
      </div>
      <IssueActionsMenu
        size={btnSize}
        groups={[
          {
            items: present([favoriteItem, linkItem, branchItem, promptItem]),
            className: 'sm:hidden',
          },
          { items: present([shareItem, exportItem, moveItem, archiveItem]) },
          ...tail,
        ]}
      />
    </>
  ) : (
    <div className="mb-3 flex items-center justify-end gap-1.5 px-1">
      {sharedBadge && <IssueActionButton item={sharedBadge} size={btnSize} className="md:hidden" />}
      <IssueFavoriteButton issueId={issue.id} size={btnSize} />
      <IssueActionButton item={linkItem} size={btnSize} />
      <IssueActionButton item={branchItem} size={btnSize} />
      <IssueActionButton item={promptItem} size={btnSize} />
      {shareItem && (
        <IssueActionButton item={shareItem} size={btnSize} className="hidden md:inline-flex" />
      )}
      <IssueActionsMenu
        size={btnSize}
        groups={[
          { items: present([shareItem]), className: 'md:hidden' },
          { items: present([exportItem, moveItem, archiveItem]) },
          ...tail,
        ]}
      />
    </div>
  );

  return (
    <>
      {bar}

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
