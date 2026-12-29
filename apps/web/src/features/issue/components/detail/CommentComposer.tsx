import { useEffect, useState } from 'react';
import { type Editor } from '@tiptap/react';
import Avatar from '@/components/common/Avatar';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import { insertUploads } from '@/components/common/editor/attachmentEmbed';
import { cn } from '@/lib/utils';
import type { CommentDraftBox } from '@/utils/commentDrafts';
import type { LinkedRepositoryIssue } from '@/lib/api/endpoints/git';
import { useCreateComment, useUpdateComment } from '../../services/comments.service';
import { useCommentDraft } from '../../hooks/useCommentDraft';
import { useIssueImages } from '../../hooks/useIssueImages';
import { useCommentUploads } from '../../hooks/useCommentUploads';
import { useUnsentCommentNotice } from '../../hooks/useUnsentCommentNotice';
import CommentComposerFooter from './CommentComposerFooter';
import IssueAttachmentViewer from './IssueAttachmentViewer';
import CommentUnsentNotice from './CommentUnsentNotice';
import { useTranslations } from 'next-intl';

// The comment box, for a new comment or for editing one: the markdown editor of the
// description, with its @-mention menu. A file dropped, pasted or picked is uploaded
// as an attachment of the issue and embedded at the caret, and an image of the issue
// opens in the viewer or the image editor from its buttons. Posts or saves as the
// current session user on the button or Cmd/Ctrl+Enter, once every upload has ended.
// Unsent text is kept as a draft (useCommentDraft) until it is posted or cancelled.

// What every composer needs to post, gathered once by the activity feed: the issue,
// the project its "@" menu reads, and the author the avatar stands for.
export interface ComposerContext {
  canComment: boolean;
  canAttach: boolean;
  issueId: number;
  projectKey: string;
  userId: string | null;
  authorName: string;
  authorImage: string | null;
  // The repository issue the issue syncs with, which a new comment may go to.
  repositoryIssue: LinkedRepositoryIssue | null;
}

export default function CommentComposer({
  canAttach,
  issueId,
  projectKey,
  userId,
  authorName,
  authorImage,
  repositoryIssue,
  replyToId,
  replyToName,
  onClose,
  commentId,
  initialBody,
  restored,
}: ComposerContext & {
  // Set on the reply box a thread opens: the comment it answers and its author.
  replyToId?: number;
  replyToName?: string | null;
  // Closes the box — on the cancel button, on Escape, and once the comment is
  // posted or saved. The boxes a thread opens (reply, edit) are the only ones that
  // can be closed. Escape keeps the draft, the cancel button drops it.
  onClose?: () => void;
  // Set when the box edits an existing comment instead of posting a new one.
  commentId?: number;
  initialBody?: string;
  // Set when the box reopened by itself to show a draft, not on a click: it then
  // leaves the caret where it is.
  restored?: boolean;
}) {
  const t = useTranslations('issue.comments');
  const tCommon = useTranslations('common');
  const tAttachments = useTranslations('issue.attachments');
  const createComment = useCreateComment();
  const updateComment = useUpdateComment();
  let draftBox: CommentDraftBox = 'new';
  if (commentId != null) draftBox = `edit:${commentId}`;
  else if (replyToId != null) draftBox = `reply:${replyToId}`;
  const { body, setBody, clearBody, discard, loaded } = useCommentDraft(
    userId,
    issueId,
    draftBox,
    initialBody,
  );
  const uploads = useCommentUploads(issueId);
  const images = useIssueImages(issueId, canAttach);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [focused, setFocused] = useState(false);
  const notice = useUnsentCommentNotice(repositoryIssue);
  // Held while the notice is open: "Don't show again" or a new account clears `notice.host`,
  // and the connect dialog inside the notice must stay open through both.
  const [noticeHost, setNoticeHost] = useState<typeof notice.host>(null);

  const isReply = replyToId != null;
  const isEdit = commentId != null;
  const posting = (isEdit ? updateComment : createComment).isPending;

  // A reply box or an edit box is opened by a deliberate click, so it takes the
  // caret — at the end of the text being edited.
  useEffect(() => {
    if (editor && (isReply || isEdit) && !restored) editor.commands.focus('end');
  }, [editor, isReply, isEdit, restored]);

  function cancel() {
    discard();
    onClose?.();
  }

  // `noticed` is set once the author saw that the comment stays here.
  async function post(noticed = false) {
    const next = body.trim();
    if (!next || posting || uploads.uploading || !editor) return;
    if (!isEdit && !noticed && notice.host) {
      setNoticeHost(notice.host);
      return;
    }
    const submitted = editor.state.doc;
    if (isEdit) {
      if (next === initialBody?.trim()) return cancel();
      await updateComment.mutateAsync({ issueId, commentId: commentId!, body: next });
    } else {
      await createComment.mutateAsync({ issueId, input: { body: next, replyToId } });
    }
    if (editor.isDestroyed) return discard();
    if (editor.state.doc !== submitted) return;
    if (!isEdit) {
      editor.commands.clearContent(false);
      clearBody();
    }
    discard();
    onClose?.();
  }

  // Collapsing moves the feed under the box. A press elsewhere takes the focus before its
  // click lands, so the box collapses after that click, or after the key that moved the
  // focus: the click then reaches what was pressed.
  function onBlur(e: React.FocusEvent<HTMLDivElement>) {
    const box = e.currentTarget;
    if (box.contains(e.relatedTarget)) return;
    const collapse = () => {
      document.removeEventListener('click', collapse);
      document.removeEventListener('keyup', collapse);
      if (!box.contains(document.activeElement)) setFocused(false);
    };
    document.addEventListener('click', collapse);
    document.addEventListener('keyup', collapse);
  }

  function attach(files: FileList | null) {
    if (files && editor)
      void insertUploads(editor, files, editor.state.selection.to, uploads.uploadFile);
  }

  let placeholder = t('placeholder');
  if (isReply)
    placeholder = replyToName ? t('replyTo', { name: replyToName }) : t('replyPlaceholder');

  let submitLabel = isReply ? t('reply') : t('comment');
  if (isEdit) submitLabel = tCommon('save');
  if (uploads.uploading) submitLabel = tAttachments('uploading');
  else if (posting) submitLabel = isEdit ? tCommon('saving') : t('posting');

  // The reply and edit boxes open inside a thread, so they render compact and
  // without the bottom gap the standalone composer keeps.
  const compact = isReply || isEdit;
  // The standalone box stays one line until it is used, so it weighs no more than
  // the feed under it; it grows its footer once focused, holding a draft or uploading.
  const expanded = compact || focused || body.length > 0 || uploads.uploading;

  return (
    <div className={cn(!compact && 'mb-5')}>
      <div className="flex gap-3">
        <Avatar
          name={authorName}
          image={authorImage}
          className={cn('shrink-0 text-[11px]', compact ? 'mt-0.5 size-6' : 'mt-1.5 size-7')}
          title={t('commentAs', { name: authorName })}
        />
        <div className="relative min-w-0 flex-1">
          <div
            className="overflow-hidden rounded-lg border bg-muted/20 shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30"
            onFocus={() => setFocused(true)}
            onBlur={onBlur}
          >
            {loaded > 0 && (
              <MarkdownEditor
                // The editor reads its content once: a draft read later remounts it.
                key={loaded}
                defaultValue={body}
                onChange={setBody}
                onReady={setEditor}
                onSubmit={() => void post()}
                onEscape={onClose}
                placeholder={placeholder}
                uploadFile={canAttach ? uploads.uploadFile : undefined}
                imageAttachments={canAttach ? uploads.images : undefined}
                imageActions={images.actions}
                mentions={{ projectKey, on: 'issue', place: 'comment' }}
                readingLinks={false}
                className={cn(
                  'comment-body px-3 py-2.5 text-sm',
                  !expanded ? 'min-h-10' : compact ? 'min-h-[52px]' : 'min-h-[64px]',
                )}
              />
            )}
            {/* Hidden rather than unmounted: it holds the file picker, and the file dialog
                takes the focus from the box before the picked file arrives. */}
            <CommentComposerFooter
              hidden={!expanded}
              showHint={!isEdit}
              onAttach={canAttach ? attach : undefined}
              onCancel={onClose && cancel}
              submitLabel={submitLabel}
              canSubmit={!!body.trim() && !posting && !uploads.uploading}
              onSubmit={() => void post()}
            />
          </div>

          {images.opened && (
            <IssueAttachmentViewer
              issueId={issueId}
              attachment={images.opened.attachment}
              editable={canAttach}
              editing={images.opened.editing}
              onClose={images.close}
            />
          )}
          {noticeHost && (
            <CommentUnsentNotice
              host={noticeHost}
              onSend={() => void post(true)}
              onHide={notice.hide}
              onClose={() => setNoticeHost(null)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
