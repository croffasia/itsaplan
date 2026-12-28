import { MAX_IMPORT_LOG_MESSAGE_LENGTH, type ImportLogEntry, type ImportLogLevel } from '@repo/db';
import type { ImportLog, ImportLogOptions } from './reader';
import type { ImportEntityType } from './import-store';

// The lines of one tick, written together once it ends, a failed tick's too. A line
// written again in the tick is counted, unless it is written once.
export class ImportLogBuffer implements ImportLog {
  private readonly entries = new Map<string, Required<ImportLogEntry>>();

  info(message: string, options?: ImportLogOptions): void {
    this.add('info', message, options);
  }

  warn(message: string, options?: ImportLogOptions): void {
    this.add('warn', message, options);
  }

  error(message: string, options?: ImportLogOptions): void {
    this.add('error', message, options);
  }

  // A message is cut to the length it is stored at before it is counted, so a source's
  // long text does not make each line it repeats cost its length.
  private add(level: ImportLogLevel, text: string, options?: ImportLogOptions): void {
    const message =
      text.length > MAX_IMPORT_LOG_MESSAGE_LENGTH
        ? `${text.slice(0, MAX_IMPORT_LOG_MESSAGE_LENGTH - 1)}…`
        : text;
    const key = `${level}\n${message}`;
    const entry = this.entries.get(key);
    if (!entry) this.entries.set(key, { level, message, count: 1, once: options?.once ?? false });
    else if (!entry.once) entry.count += 1;
  }

  drain(): ImportLogEntry[] {
    const entries = [...this.entries.values()];
    this.entries.clear();
    return entries;
  }
}

const NAMES: Record<ImportEntityType, [string, string]> = {
  issue: ['issue', 'issues'],
  comment: ['comment', 'comments'],
  label: ['label', 'labels'],
  state: ['column', 'columns'],
  cycle: ['cycle', 'cycles'],
  attachment: ['file', 'files'],
  checklist: ['checklist', 'checklists'],
  custom_field: ['custom field', 'custom fields'],
  issue_type: ['issue type', 'issue types'],
  initiative: ['initiative', 'initiatives'],
  worklog: ['time entry', 'time entries'],
  initiative_attachment: ['file', 'files'],
};

// "3 issues, 1 cycle" for each count, in the order given.
export function describeCounts(counts: [ImportEntityType, number][]): string {
  return counts.map(([type, n]) => `${n} ${NAMES[type][n === 1 ? 0 : 1]}`).join(', ');
}
