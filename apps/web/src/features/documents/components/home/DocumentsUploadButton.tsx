'use client';

import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

// Picks a Markdown file to make a page of.
export default function DocumentsUploadButton({
  disabled,
  onUpload,
}: {
  disabled: boolean;
  onUpload: (file: File) => void;
}) {
  const t = useTranslations('documents');
  const input = useRef<HTMLInputElement>(null);

  return (
    <>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept=".md,.markdown,text/markdown"
        aria-label={t('uploadMarkdown')}
        tabIndex={-1}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = '';
          if (file) onUpload(file);
        }}
      />
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <Upload />
        {t('uploadMarkdown')}
      </Button>
    </>
  );
}
