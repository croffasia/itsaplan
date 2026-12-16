import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { setFavoriteKinds, type FavoriteKindSource } from '../../extension';
import { addFavorite, removeFavorite } from '../../service';

// A kind of favorite an extension adds (`setFavoriteKinds`): the core keeps the favorite's place
// and folder, and asks the kind what it marks as it lists them.

interface Widget {
  workspaceId: number;
  title: string;
  readers: Set<string>;
}

// An extension's objects, kept in memory: its readers open a widget, nobody else does.
function widgetKind(store: Map<number, Widget>): FavoriteKindSource {
  return {
    kind: 'widget',
    workspaceOf: async (id) => store.get(id)?.workspaceId ?? null,
    targets: async (ids, { workspaceId, userId }) => {
      const found = new Map<number, { title: string; projectRef: string | null }>();
      const gone: number[] = [];
      for (const id of ids) {
        const widget = store.get(id);
        if (!widget) gone.push(id);
        else if (widget.workspaceId === workspaceId && widget.readers.has(userId)) {
          found.set(id, { title: widget.title, projectRef: 'eng.MKT' });
        }
      }
      return { found, gone };
    },
  };
}

const list = (client: Api, workspaceId: number) =>
  client.workspaces({ workspaceId }).favorites.get();

async function shape(client: Api, workspaceId: number): Promise<string[]> {
  return (await list(client, workspaceId)).data!.map((entry) =>
    entry.type === 'favorite'
      ? `${entry.target.kind}:${entry.target.id}`
      : `folder:${entry.name}[${entry.favorites.map((f) => `${f.target.kind}:${f.target.id}`).join(',')}]`,
  );
}

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const project = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const workspaceId = owner.workspaceId!;
  const store = new Map<number, Widget>([
    [7, { workspaceId, title: 'Deploy', readers: new Set([owner.userId]) }],
  ]);
  setFavoriteKinds([widgetKind(store)]);
  return { owner, asOwner, workspaceId, store, projectId: project.id };
}

describe('favorites of a kind an extension adds', () => {
  beforeEach(resetDb);
  afterEach(() => setFavoriteKinds([]));

  it('lists the favorite among the others, as the kind names it, and arranges it', async () => {
    const { owner, asOwner, workspaceId, projectId } = await setup();
    const board = (
      await asOwner.boards.post({ name: 'Launch', teamIds: [], projectIds: [projectId] })
    ).data!;
    await addFavorite(owner.userId, 'widget', 7);
    await asOwner.boards({ boardId: board.id }).favorite.put();
    await addFavorite(owner.userId, 'widget', 7);

    const entries = (await list(asOwner, workspaceId)).data!;
    expect(entries.map((entry) => entry.type === 'favorite' && entry.target)).toEqual([
      { kind: 'extension', extensionKind: 'widget', id: 7, title: 'Deploy', projectRef: 'eng.MKT' },
      { kind: 'board', id: board.id, title: 'Launch', icon: null },
    ]);

    const folder = (
      await asOwner.workspaces({ workspaceId }).favorites.folders.post({ name: 'Ops' })
    ).data!;
    await asOwner.workspaces({ workspaceId }).favorites.layout.put({
      entries: [
        { type: 'favorite', id: entries[1]!.id },
        { type: 'folder', id: folder.id, favoriteIds: [entries[0]!.id] },
      ],
    });
    expect(await shape(asOwner, workspaceId)).toEqual([
      `board:${board.id}`,
      'folder:Ops[extension:7]',
    ]);

    await removeFavorite(owner.userId, 'widget', 7);
    expect(await shape(asOwner, workspaceId)).toEqual([`board:${board.id}`, 'folder:Ops[]']);
  });

  it('refuses an object the kind does not know, a kind nobody added, and a taken name', async () => {
    const { owner, store } = await setup();
    await expect(addFavorite(owner.userId, 'widget', 8)).rejects.toMatchObject({ status: 404 });
    await expect(addFavorite(owner.userId, 'gadget', 7)).rejects.toMatchObject({ status: 404 });
    expect(() => setFavoriteKinds([{ ...widgetKind(store), kind: 'issue' }])).toThrow();
    expect(() => setFavoriteKinds([widgetKind(store), widgetKind(store)])).toThrow();
  });

  it('keeps a favorite the user cannot open now, or whose kind is gone, until it opens again', async () => {
    const { owner, asOwner, workspaceId, store } = await setup();
    await addFavorite(owner.userId, 'widget', 7);

    store.get(7)!.readers.clear();
    expect(await shape(asOwner, workspaceId)).toEqual([]);
    store.get(7)!.readers.add(owner.userId);
    expect(await shape(asOwner, workspaceId)).toEqual(['extension:7']);

    setFavoriteKinds([]);
    expect(await shape(asOwner, workspaceId)).toEqual([]);
    setFavoriteKinds([widgetKind(store)]);
    expect(await shape(asOwner, workspaceId)).toEqual(['extension:7']);
  });

  it('deletes the favorites of an object that no longer exists', async () => {
    const { owner, asOwner, workspaceId, store } = await setup();
    await addFavorite(owner.userId, 'widget', 7);
    const widget = store.get(7)!;
    store.delete(7);
    expect(await shape(asOwner, workspaceId)).toEqual([]);

    store.set(7, widget);
    expect(await shape(asOwner, workspaceId)).toEqual([]);
  });
});
