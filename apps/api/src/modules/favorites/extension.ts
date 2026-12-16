import type { FavoriteKind } from './service';

// Kinds of favorite an extension of the api adds beside the core's: objects it keeps itself, by
// an integer id. The core keeps each favorite's place and folder, and asks the kind what the
// favorite marks as it lists them.

// What a favorite of an extension's kind shows and links to: its title, and the ref of the
// project it is in ("<teamRef>.<key>"), or null for one outside a project.
export interface ExtensionFavoriteTarget {
  title: string;
  projectRef: string | null;
}

export interface FavoriteKindSource {
  // The name the favorites of the kind are kept and listed under.
  kind: string;
  // The workspace the object is in, or null when there is no such object.
  workspaceOf(id: number): Promise<number | null>;
  // Of these ids, what the user may open now in the workspace (`found`), and the objects that no
  // longer exist (`gone`), whose favorites are deleted for everyone. An id in neither is left out
  // of the list and kept, as a favorite of the core's kinds is while its access is lost.
  targets(
    ids: number[],
    context: { workspaceId: number; userId: string },
  ): Promise<{ found: Map<number, ExtensionFavoriteTarget>; gone: number[] }>;
}

const CORE_KINDS: Record<FavoriteKind, true> = {
  issue: true,
  board: true,
  initiative: true,
  view: true,
  document: true,
};

let sources = new Map<string, FavoriteKindSource>();

// Each call replaces the kinds before it. A kind the core has, or one named twice, throws. The
// favorites of a kind no source answers for are kept and left out of the list.
export function setFavoriteKinds(next: FavoriteKindSource[] = []): void {
  const kinds = new Map<string, FavoriteKindSource>();
  for (const source of next) {
    if (Object.hasOwn(CORE_KINDS, source.kind) || kinds.has(source.kind)) {
      throw new Error(`Favorite kind '${source.kind}' is taken`);
    }
    kinds.set(source.kind, source);
  }
  sources = kinds;
}

export function favoriteKindSource(kind: string): FavoriteKindSource | undefined {
  return sources.get(kind);
}
