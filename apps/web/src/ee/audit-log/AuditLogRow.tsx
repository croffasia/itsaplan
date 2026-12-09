'use client';

import { TableCell, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/utils/dates';
import { auditActionLabel, auditDetails } from './auditActionLabel';
import type { AuditEvent } from './useAuditLog';

export default function AuditLogRow({ event, onOpen }: { event: AuditEvent; onOpen: () => void }) {
  const details = auditDetails(event.details);
  return (
    <TableRow
      tabIndex={0}
      className="cursor-pointer"
      onClick={onOpen}
      onKeyDown={(keyEvent) => {
        if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
          keyEvent.preventDefault();
          onOpen();
        }
      }}
    >
      <TableCell className="whitespace-nowrap text-muted-foreground">
        <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
      </TableCell>
      <TableCell>
        <div className="truncate" dir="auto">
          {event.actorName ?? event.target ?? '—'}
        </div>
        {event.actorEmail && (
          <div className="truncate text-xs text-muted-foreground">{event.actorEmail}</div>
        )}
      </TableCell>
      <TableCell>
        <div>{auditActionLabel(event.action)}</div>
        {details && (
          <div className="truncate text-xs text-muted-foreground" dir="auto">
            {details}
          </div>
        )}
      </TableCell>
      <TableCell className="truncate" dir="ltr">
        {[event.place, event.actorName ? event.target : null].filter(Boolean).join(' · ') || '—'}
      </TableCell>
      <TableCell>
        <div className="truncate" dir="ltr">
          {event.ip ?? '—'}
        </div>
        {event.userAgent && (
          <div className="truncate text-xs text-muted-foreground" title={event.userAgent}>
            {event.userAgent}
          </div>
        )}
      </TableCell>
    </TableRow>
  );
}
