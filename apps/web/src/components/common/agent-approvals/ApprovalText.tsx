'use client';

import { useTranslations } from 'next-intl';
import Markdown from '@/components/common/Markdown';
import { hidesText } from '@/lib/markdown';

// A text an action writes. `formatted` is for one the app itself shows as Markdown. A text sent
// elsewhere, or one Markdown would hide a part of, is shown as it was written.
export default function ApprovalText({ text, formatted }: { text: string; formatted: boolean }) {
  const t = useTranslations('approvals.card');
  if (!text) return <p className="text-muted-foreground">{t('empty')}</p>;
  if (formatted && !hidesText(text)) {
    return (
      <Markdown agentBlocks={false} imageNames>
        {text}
      </Markdown>
    );
  }
  return (
    <p dir="auto" className="break-words whitespace-pre-wrap">
      {text}
    </p>
  );
}
