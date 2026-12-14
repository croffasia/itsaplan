'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { safeDocumentImageSource } from '../DocumentMarkdownEditor';

export default function DocumentCoverLink({ onPick }: { onPick: (cover: string) => void }) {
  const t = useTranslations('documents');
  const [url, setUrl] = useState('');
  const source = safeDocumentImageSource(url);

  return (
    <form
      className="flex gap-2 p-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (source) onPick(source);
      }}
    >
      <input
        value={url}
        type="url"
        dir="ltr"
        className="h-8 min-w-0 flex-1 rounded-md bg-muted px-2.5 text-[13px] shadow-[inset_0_0_0_1px_var(--input)] outline-none placeholder:text-muted-foreground focus-visible:shadow-[inset_0_0_0_1px_var(--ring)]"
        placeholder="https://…"
        aria-label={t('toolbar.imageUrl')}
        onChange={(event) => setUrl(event.target.value)}
      />
      <Button type="submit" size="sm" className="h-8" disabled={!source}>
        {t('setCover')}
      </Button>
    </form>
  );
}
