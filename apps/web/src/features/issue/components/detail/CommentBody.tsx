import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import { useIssueImages } from '../../hooks/useIssueImages';
import IssueAttachmentViewer from './IssueAttachmentViewer';

// The text of a comment, rendered as markdown. An image of the issue's files opens in the
// viewer on a click. A reader who may edit the comment also gets an edit button on it,
// and in the viewer, which open the image editor.
export default function CommentBody({
  issueId,
  body,
  canEdit,
}: {
  issueId: number;
  body: string;
  canEdit: boolean;
}) {
  const images = useIssueImages(issueId, canEdit);

  return (
    <div className="mt-1 ps-8.5">
      <div className="w-fit max-w-full rounded-xl rounded-ss-sm bg-muted/60 px-3 py-2">
        <MarkdownEditor
          // The editor reads its content once, at mount: an edit has to remount it.
          key={body}
          className="comment-body text-sm text-foreground/90 [&_a.issue-ref]:mx-1 [&_a.issue-ref]:text-[0.9em]"
          defaultValue={body}
          editable={false}
          imageActions={images.actions}
        />
      </div>
      {images.opened && (
        <IssueAttachmentViewer
          issueId={issueId}
          attachment={images.opened.attachment}
          editable={canEdit}
          editing={images.opened.editing}
          onClose={images.close}
        />
      )}
    </div>
  );
}
