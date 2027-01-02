import { useState } from 'react';
import type { Editor } from '@tiptap/react';
import { isSafeLinkHref } from '@repo/editor';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { selectedImage } from './selectedImage';

// The link field the selection menu swaps its buttons for, over selected text or a
// selected image. An empty address removes the link.
export default function EditorLinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const t = useTranslations('common.editor');
  const [image] = useState(() => selectedImage(editor.state));
  const [url, setUrl] = useState(
    () => ((image ? image.attrs.href : editor.getAttributes('link').href) as string | null) ?? '',
  );
  const [refused, setRefused] = useState(false);

  return (
    <form
      className="flex max-w-96 flex-wrap items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const href = url.trim();
        // An image link is held to the address rule setLink applies to a text link. Text
        // that takes no link mark (code) is left as it was, with no message.
        const accepted = image
          ? isSafeLinkHref(href)
          : editor.can().setLink({ href }) || !editor.can().setMark('link');
        if (href && !accepted) {
          setRefused(true);
          return;
        }
        if (image) {
          editor
            .chain()
            .focus()
            .updateAttributes('image', { href: href || null })
            .run();
        } else {
          const chain = editor.chain().focus().extendMarkRange('link');
          if (href) chain.setLink({ href }).run();
          else chain.unsetLink().run();
        }
        onDone();
      }}
    >
      <input
        type="text"
        inputMode="url"
        dir="ltr"
        autoFocus
        value={url}
        aria-label={t('linkUrl')}
        placeholder={t('linkPlaceholder')}
        aria-invalid={refused}
        onChange={(event) => {
          setUrl(event.target.value);
          setRefused(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          onDone();
          editor.commands.focus();
        }}
        className="h-7.5 w-60 min-w-0 rounded-md bg-muted px-2 text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
      />
      <Button type="submit" size="sm" className="h-7">
        {t('applyLink')}
      </Button>
      {refused && (
        <p role="alert" className="w-full px-2 pb-0.5 text-xs text-destructive">
          {t('linkRefused')}
        </p>
      )}
    </form>
  );
}
