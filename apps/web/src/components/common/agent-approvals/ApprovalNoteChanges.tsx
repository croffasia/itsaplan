'use client';

import { useTranslations } from 'next-intl';
import type { ApprovalNoteChange } from '@/lib/api/endpoints/agentApprovals';

export default function ApprovalNoteChanges({ changes }: { changes: ApprovalNoteChange[] }) {
  const t = useTranslations('approvals.card.notes');
  return (
    <div className="flex flex-col gap-3">
      {changes.map(({ kind, count, texts }) => (
        <div key={kind} className="flex flex-col gap-1">
          <p className="text-xs font-medium text-muted-foreground">{t(kind, { count })}</p>
          {texts.map((text, at) => (
            <p key={at} dir="auto" className="break-words whitespace-pre-wrap">
              {text}
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
