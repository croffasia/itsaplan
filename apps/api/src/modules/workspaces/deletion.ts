import { HttpError } from '#shared/lib';

let refusal: string | null = null;

// The reason no owner deletes a workspace here, for a build that removes them elsewhere.
export function setWorkspaceDeletionRefusal(message: string | null = null): void {
  refusal = message;
}

export function assertWorkspaceDeletionOn(): void {
  if (refusal !== null) throw new HttpError(403, refusal);
}
