import { isDeepStrictEqual } from 'node:util';
import type { AuthUser } from '#shared/access';
import { HttpError } from '#shared/lib';
import type { IssueRow } from '#modules/issues/service';
import type { CopyIdMaps } from '#modules/projects/copy';

// The blocks the extensions keep on an action, each under its extension's key.
export type ActionBlocks = Record<string, unknown>;

// What the person gave the extensions as they applied an action, under each extension's key.
export type ActionInputs = Record<string, unknown>;

// The action as it is saved. `id` is null while it is created.
export interface ActionInfo {
  id: number | null;
  name: string;
  condition: unknown;
  effect: unknown;
  extensions: ActionBlocks;
}

export interface ActionContext {
  projectId: number;
  user: AuthUser;
  action: ActionInfo;
}

export interface ActionRunContext extends ActionContext {
  // Before the effect in `check`, after it in `run`.
  issue: IssueRow;
}

// An extension of a project's actions: a block of data it keeps on an action, which the core
// stores and never reads, and what the extension does with it at each step of the action's life.
export interface ActionExtension {
  key: string;
  // Refuses the block as it is saved, with an HttpError naming why. A block saved unchanged is
  // not checked again, so anyone who may edit the action can still rename it.
  validate(context: ActionContext, block: unknown): Promise<void>;
  // Whether the issues offer the action to this person. One that is not offered is not applied.
  offered(context: ActionContext, block: unknown): Promise<boolean>;
  // Refuses with why, before anything of the action is applied, a block that would not run for
  // this person. It is asked before `offered` so the person learns the reason; someone who may
  // not learn it is refused first with none. `input` is what the person gave the extension as
  // they applied the action, if anything.
  check(context: ActionRunContext, block: unknown, input: unknown): Promise<void>;
  run(context: ActionRunContext, block: unknown, input: unknown): Promise<void>;
  // The block in a copy of the project or a project made from a template, with the copy's ids,
  // or null when the copy holds nothing it can run on. A block a template file brought, which
  // anyone may have written, comes through here too.
  copy(block: unknown, maps: CopyIdMaps): unknown;
  // The block in a template file, which holds no ids of the instance, or null to leave it out.
  // Without it the block is left out.
  share?(block: unknown): unknown;
}

let extensions = new Map<string, ActionExtension>();

// Each call replaces the previous ones. A block no extension takes stays on its action: the
// action is listed for its editors, and no issue offers or applies it.
export function setActionExtensions(next: ActionExtension[] = []): void {
  const byKey = new Map<string, ActionExtension>();
  for (const extension of next) {
    if (byKey.has(extension.key)) throw new Error(`Action extension '${extension.key}' is taken`);
    byKey.set(extension.key, extension);
  }
  extensions = byKey;
}

function filled(value: unknown): boolean {
  return value != null && typeof value === 'object' && Object.keys(value).length > 0;
}

export function hasBlocks(blocks: unknown): boolean {
  return filled(blocks);
}

export async function validateBlocks(
  context: ActionContext,
  saved: ActionBlocks = {},
): Promise<void> {
  for (const [key, block] of Object.entries(context.action.extensions)) {
    if (key in saved && isDeepStrictEqual(saved[key], block)) continue;
    const extension = extensions.get(key);
    if (!extension) throw new HttpError(400, `No extension takes the action block '${key}'`);
    await extension.validate(context, block);
  }
}

export async function actionOffered(context: ActionContext): Promise<boolean> {
  for (const [key, block] of Object.entries(context.action.extensions)) {
    const extension = extensions.get(key);
    if (!extension || !(await extension.offered(context, block))) return false;
  }
  return true;
}

export async function checkBlocks(
  context: ActionRunContext,
  inputs: ActionInputs = {},
): Promise<void> {
  const blocks = context.action.extensions;
  for (const key of Object.keys(inputs)) {
    if (!(key in blocks))
      throw new HttpError(400, `No block of the action takes the input '${key}'`);
  }
  for (const [key, block] of Object.entries(blocks)) {
    const extension = extensions.get(key);
    if (extension) await extension.check(context, block, inputs[key]);
    if (!extension || !(await extension.offered(context, block))) {
      throw new HttpError(403, 'You may not run this action');
    }
  }
}

// Runs the blocks once the effect is applied. A block that fails once part of the action is done,
// the effect written (`applied`) or another block run, answers ACTION_RUN_FAILED, so the person
// does not apply the action again.
export async function runBlocks(
  context: ActionRunContext,
  inputs: ActionInputs = {},
  applied = false,
): Promise<void> {
  let done = applied;
  for (const [key, block] of Object.entries(context.action.extensions)) {
    try {
      const extension = extensions.get(key);
      // Gone since the check, as when the license ended.
      if (!extension) throw new HttpError(409, 'This action can no longer run');
      await extension.run(context, block, inputs[key]);
    } catch (error) {
      if (!done) throw error;
      if (!(error instanceof HttpError)) console.error('[actions] a block failed to run:', error);
      const reason = error instanceof HttpError ? error.message : 'an error occurred';
      throw new HttpError(
        409,
        `Part of the action is applied, then it failed: ${reason}`,
        'ACTION_RUN_FAILED',
      );
    }
    done = true;
  }
}

// A block no extension takes, or one its extension cannot carry over, is left out.
export function copyBlocks(blocks: unknown, maps: CopyIdMaps): ActionBlocks {
  return mapBlocks(blocks, (extension, block) => extension.copy(block, maps));
}

export function shareBlocks(blocks: unknown): ActionBlocks {
  return mapBlocks(blocks, (extension, block) => extension.share?.(block));
}

// An action that held blocks, kept none of them in a copy or a file, and sets no field there
// (`effect` as the copy or the file holds it), so it would do nothing there.
export function emptiedAction(blocks: unknown, kept: ActionBlocks, effect: unknown): boolean {
  return hasBlocks(blocks) && !hasBlocks(kept) && !filled(effect);
}

function mapBlocks(
  blocks: unknown,
  map: (extension: ActionExtension, block: unknown) => unknown,
): ActionBlocks {
  if (!hasBlocks(blocks)) return {};
  const mapped: ActionBlocks = {};
  for (const [key, block] of Object.entries(blocks as ActionBlocks)) {
    const extension = extensions.get(key);
    const next = extension && map(extension, block);
    if (next != null) mapped[key] = next;
  }
  return mapped;
}
