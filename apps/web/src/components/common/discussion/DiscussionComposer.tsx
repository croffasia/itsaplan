'use client';

import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { ArrowUp, Paperclip, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MentionSource } from '@/lib/api/endpoints/mentions';
import type { DiscussionMessage } from '@/lib/api/endpoints/discussions';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import { insertUploads, type Embeddable } from '@/components/common/editor/attachmentEmbed';
import { Button } from '@/components/ui/button';

// The message box: markdown with the "@" menu, sent on the button or Cmd/Ctrl+Enter. It also
// edits a message in place, with `initialBody` and `onCloseEdit`. With `uploadFile` it takes files
// from its button, a drop or a paste, and embeds each one where the caret is.
export default function DiscussionComposer({
  placeholder,
  mentions,
  replyTo,
  onCancelReply,
  initialBody = '',
  onCloseEdit,
  uploadFile,
  onSend,
}: {
  placeholder: string;
  mentions: MentionSource | null;
  replyTo?: DiscussionMessage | null;
  onCancelReply?: () => void;
  initialBody?: string;
  onCloseEdit?: () => void;
  uploadFile?: (file: File) => Promise<Embeddable>;
  onSend: (body: string) => Promise<void>;
}) {
  const t = useTranslations('discussions.composer');
  const [body, setBody] = useState(initialBody);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [sending, setSending] = useState(false);
  const [uploads, setUploads] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const editing = onCloseEdit != null;
  const busy = sending || uploads > 0;
  let sendLabel: string | undefined;
  if (!editing) sendLabel = uploads > 0 ? t('uploading') : t('send');

  const upload = uploadFile
    ? async (file: File) => {
        setUploads((n) => n + 1);
        try {
          return await uploadFile(file);
        } finally {
          setUploads((n) => n - 1);
        }
      }
    : undefined;

  // A reply or an edit is opened by a click, so it takes the caret.
  useEffect(() => {
    if (editor && (replyTo || editing)) editor.commands.focus('end');
  }, [editor, replyTo, editing]);

  async function send() {
    const next = body.trim();
    if (!next || busy || !editor) return;
    const submitted = editor.state.doc;
    setSending(true);
    try {
      await onSend(next);
      if (editor.isDestroyed || editor.state.doc !== submitted) return;
      if (onCloseEdit) return onCloseEdit();
      editor.commands.clearContent();
      setBody('');
      onCancelReply?.();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-muted/60 p-2 ps-3.5">
      {replyTo && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="min-w-0 flex-1 truncate">
            {t('replyTo', { name: replyTo.author.name ?? '' })}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            className="size-6"
            onClick={onCancelReply}
            aria-label={t('cancelReply')}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <MarkdownEditor
          className="max-h-60 min-w-0 flex-1 overflow-y-auto py-1 text-sm"
          defaultValue={initialBody}
          onChange={setBody}
          onReady={setEditor}
          placeholder={placeholder}
          mentions={mentions ?? undefined}
          uploadFile={upload}
          onSubmit={() => void send()}
          onEscape={onCloseEdit ?? onCancelReply}
        />
        {upload && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files && editor)
                  void insertUploads(editor, e.target.files, editor.state.selection.to, upload);
                e.target.value = '';
              }}
            />
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => picker.current?.click()}
              aria-label={t('attach')}
              title={t('attach')}
            >
              <Paperclip className="size-4" />
            </Button>
          </>
        )}
        {editing && (
          <Button size="sm" variant="ghost" onClick={onCloseEdit}>
            {t('cancel')}
          </Button>
        )}
        <Button
          size={editing ? 'sm' : 'icon-sm'}
          onClick={() => void send()}
          disabled={!body.trim() || busy}
          aria-label={sendLabel}
        >
          {editing ? t('save') : <ArrowUp className="size-4" />}
        </Button>
      </div>
    </div>
  );
}
