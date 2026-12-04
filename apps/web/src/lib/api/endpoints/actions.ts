import type { FilterSet } from '@/utils/filters';
import { request } from '@/lib/api/core/client';
import type { IssuePatch } from '@/lib/api/endpoints/issues';

// A manual action: a saved macro on a project. `condition` is a FilterSet (empty
// = always available) that decides which issues the action shows on; `effect`
// is a partial issue patch over built-in fields applied in one update when the
// action runs. A present effect key sets that field (value may be null); an
// absent key leaves it unchanged. `extensions` are the blocks of an edition's
// extensions, run after the effect (useActionExtensions).
export type ActionEffect = Pick<
  IssuePatch,
  'columnId' | 'assigneeUserId' | 'priority' | 'typeId' | 'startDate' | 'dueDate' | 'labelIds'
>;

export interface ActionDef {
  id: number;
  projectId: number;
  name: string;
  icon: string;
  condition: FilterSet;
  effect: ActionEffect;
  extensions: ActionBlocks;
  position: number;
  createdAt: string;
}

export type ActionBlocks = Record<string, unknown>;
export type ActionInputs = Record<string, unknown>;

export interface NewActionInput {
  name: string;
  icon?: string;
  condition?: FilterSet;
  effect?: ActionEffect;
  extensions?: ActionBlocks;
}

export interface ActionPatch {
  name?: string;
  icon?: string;
  condition?: FilterSet;
  effect?: ActionEffect;
  extensions?: ActionBlocks;
}

// Every action, with those no issue offers the reader, for whoever manages them.
export const listActions = (projectKey: string) =>
  request<ActionDef[]>(`/projects/${projectKey}/actions`);

// The actions the issues offer the reader, which any project member may read.
export const listQuickActions = (projectKey: string) =>
  request<ActionDef[]>(`/projects/${projectKey}/actions/quick`);

export const createAction = (projectKey: string, input: NewActionInput) =>
  request<ActionDef>(`/projects/${projectKey}/actions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateAction = (actionId: number, patch: ActionPatch) =>
  request<ActionDef>(`/actions/${actionId}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteAction = (actionId: number) =>
  request<void>(`/actions/${actionId}`, { method: 'DELETE' });

export const reorderActions = (projectKey: string, orderedIds: number[]) =>
  request<ActionDef[]>(`/projects/${projectKey}/actions/reorder`, {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
