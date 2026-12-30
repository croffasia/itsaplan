// Issue imports: a chat attachment an agent mapped into issues, awaiting confirmation.

import { request } from '@/lib/api/core/client';

export type ImportField = 'title' | 'description' | 'priority' | 'dueDate' | 'labels' | 'assignee';

// Why the confirm passes a row over. `value` is the text of the cell it is about; for
// `rejected`, which only confirm returns, why the API refused the issue.
export interface ImportSkipReason {
  code: 'emptyTitle' | 'duplicateTitle' | 'invalidDate' | 'rejected';
  value: string;
}

export interface ImportPreview {
  columns: { field: ImportField; header: string }[];
  rows: { cells: string[]; skip: ImportSkipReason | null }[];
  totalRows: number;
}

export interface IssueImport {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  status: 'mapped' | 'confirmed' | 'canceled' | 'failed';
  mapping: Record<string, string> | null;
  errorText: string | null;
  createdAt: string;
  preview?: ImportPreview;
}

export interface ImportConfirmResult {
  imported: { key: string; title: string }[];
  skipped: { row: number; reason: ImportSkipReason }[];
}

export async function getImport(importId: string): Promise<IssueImport> {
  return request(`/imports/${importId}`);
}

export async function confirmImport(importId: string): Promise<ImportConfirmResult> {
  return request(`/imports/${importId}/confirm`, { method: 'POST' });
}

export async function discardImport(importId: string): Promise<void> {
  await request(`/imports/${importId}/cancel`, { method: 'POST' });
}
