import type { AuditEvent } from './useAuditLog';

const COLUMNS = [
  'createdAt',
  'action',
  'actorName',
  'actorEmail',
  'target',
  'place',
  'ip',
  'userAgent',
  'details',
] as const;

// A cell a spreadsheet would run as a formula starts with one of these, so it gets a quote.
function cell(value: unknown): string {
  let text = '';
  if (typeof value === 'string') text = value;
  else if (value != null) text = JSON.stringify(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function auditCsv(events: AuditEvent[]): string {
  const rows = events.map((event) => COLUMNS.map((column) => cell(event[column])).join(','));
  return [COLUMNS.join(','), ...rows].join('\r\n');
}
