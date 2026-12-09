'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/utils/dates';
import { auditActionLabel } from './auditActionLabel';
import type { AuditEvent } from './useAuditLog';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children ?? '—'}</dd>
    </div>
  );
}

export default function AuditEventDialog({
  event,
  onClose,
}: {
  event: AuditEvent | null;
  onClose: () => void;
}) {
  const t = useTranslations('zuna.auditLog.detail');
  return (
    <Dialog open={event !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {event && (
          <>
            <DialogHeader>
              <DialogTitle>{auditActionLabel(event.action)}</DialogTitle>
              <DialogDescription>
                <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
              </DialogDescription>
            </DialogHeader>
            <dl className="divide-y">
              <Field label={t('action')}>
                <code className="text-xs">{event.action}</code>
              </Field>
              <Field label={t('actor')}>
                {event.actorName && [event.actorName, event.actorEmail].filter(Boolean).join(' · ')}
              </Field>
              <Field label={t('target')}>{event.target}</Field>
              <Field label={t('place')}>{event.place}</Field>
              <Field label={t('ip')}>{event.ip}</Field>
              <Field label={t('userAgent')}>{event.userAgent}</Field>
            </dl>
            <div className="space-y-1.5">
              <div className="text-sm text-muted-foreground">{t('details')}</div>
              <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs" dir="ltr">
                {JSON.stringify(event.details, null, 2)}
              </pre>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
