import type { ReactNode } from 'react';
import type { FilterOperator, FilterValue } from '@/utils/filters';

// The kind of value a field holds, which decides its operators and value editor.
export type FieldKind = 'set' | 'date' | 'dueDate' | 'text' | 'number' | 'boolean';

export interface FieldOption {
  value: FilterValue;
  label: string;
  // Drawn before the label in the filter menu and on a condition: what the issue
  // fields show for the value, such as an avatar or a colour dot.
  icon?: ReactNode;
  // More words the filter menu search matches, besides the label.
  keywords?: string[];
  // Draws a rule above this option, which splits a list into groups — the values
  // that stand for a whole status of the cycle or the initiative, then the ones
  // that name a single one.
  dividerBefore?: boolean;
}

// One filterable field: how it is labeled, what kind of value it holds, and (for
// set fields) the choices. `field` is the persisted key (a builtin name or
// `cf:<id>`). Built by useFilterFields, which names the builtins in the reader's
// language.
export interface FieldSpec {
  field: string;
  label: string;
  icon: ReactNode;
  kind: FieldKind;
  options?: FieldOption[];
}

export const ROLLING_DUE_OPERATORS = ['overdue', 'today', 'next_3_days', 'next_7_days'] as const;

export function isRollingDueOperator(op: unknown): op is (typeof ROLLING_DUE_OPERATORS)[number] {
  return ROLLING_DUE_OPERATORS.some((candidate) => candidate === op);
}

export function needsFilterValue(op: FilterOperator): boolean {
  return op !== 'is_set' && op !== 'is_not_set' && !isRollingDueOperator(op);
}

const DATE_OPERATORS: FilterOperator[] = ['before', 'after', 'is_set', 'is_not_set'];

// Operators available for each field kind, in menu order. The name of an
// operator is a message under `filters.operators`.
export const OPERATORS_BY_KIND: Record<FieldKind, FilterOperator[]> = {
  set: ['is', 'is_not'],
  date: DATE_OPERATORS,
  dueDate: [...DATE_OPERATORS, ...ROLLING_DUE_OPERATORS],
  text: ['contains', 'not_contains', 'is_set', 'is_not_set'],
  number: ['is', 'is_not', 'is_set', 'is_not_set'],
  boolean: ['is'],
};

// The builtin filterable fields, in menu order. Their options come from the
// project (see useFilterFields); the custom fields follow them.
export const BUILTIN_FILTER_FIELDS = [
  'status',
  'statusType',
  'assignee',
  'delegate',
  'creator',
  'source',
  'priority',
  'type',
  'initiative',
  'initiativeLabels',
  'cycle',
  'labels',
  'project',
  'dueDate',
  'startDate',
  'created',
  'updated',
] as const;

export type BuiltinFilterField = (typeof BUILTIN_FILTER_FIELDS)[number];

// How the search of a pick list matches a row: it is part of one of its keywords. The default
// fuzzy match of the command list would also offer rows whose letters merely appear in order.
export function matchWords(_value: string, search: string, keywords?: string[]): number {
  const q = search.trim().toLowerCase();
  return keywords?.some((word) => word.toLowerCase().includes(q)) ? 1 : 0;
}
