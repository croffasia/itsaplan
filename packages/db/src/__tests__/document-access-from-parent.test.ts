import { describe, expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { inArray, sql, TransactionRollbackError } from 'drizzle-orm';
import { db, type DbExecutor } from '../client';
import { project, projectDocument, projectDocumentMember, team, user, workspace } from '../schema';

// The data steps of migration 0229, which gives every page below a private page the access it
// takes from its parent in 2.x, and of 0264, which takes out the members an earlier 0229 left on
// instances that ran it. Each test seeds pages, runs the migration and reads the pages in one
// transaction, then rolls it back: the migrations walk every page in the database.

type Page = {
  title: string;
  owner: string;
  private: boolean;
  parent?: string;
  members?: string[];
};

type PageAccess = { private: boolean; members: string[] };
type Migrated = { before: Record<string, PageAccess>; after: Record<string, PageAccess> };

async function migrate(name: string, pages: Page[]): Promise<Migrated> {
  const file = new URL(`../../drizzle/${name}.sql`, import.meta.url);
  const statements = (await Bun.file(file).text()).split('--> statement-breakpoint');
  const results: Migrated[] = [];
  try {
    await db.transaction(async (tx) => {
      const readPages = await seedPages(tx, pages);
      const before = await readPages();
      for (const statement of statements) await tx.execute(sql.raw(statement));
      results.push({ before, after: await readPages() });
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
  return results[0]!;
}

async function seedPages(tx: DbExecutor, pages: Page[]) {
  const [ws] = await tx
    .insert(workspace)
    .values({ name: 'Docs', slug: `docs-${randomUUID()}` })
    .returning({ id: workspace.id });
  const [teamRow] = await tx
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Docs' })
    .returning({ id: team.id });
  const [projectRow] = await tx
    .insert(project)
    .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Docs' })
    .returning({ id: project.id });
  const people = new Map<string, string>();
  for (const name of new Set(pages.flatMap((page) => [page.owner, ...(page.members ?? [])]))) {
    const id = randomUUID();
    people.set(name, id);
    await tx.insert(user).values({ id, name, email: `${id}@example.test` });
  }
  const ids = new Map<string, number>();
  for (const page of pages) {
    const [row] = await tx
      .insert(projectDocument)
      .values({
        workspaceId: ws!.id,
        teamId: teamRow!.id,
        projectId: projectRow!.id,
        title: page.title,
        ownerUserId: people.get(page.owner)!,
        isPrivate: page.private,
        parentId: page.parent ? ids.get(page.parent)! : null,
      })
      .returning({ id: projectDocument.id });
    ids.set(page.title, row!.id);
    for (const member of page.members ?? []) {
      await tx
        .insert(projectDocumentMember)
        .values({ documentId: row!.id, userId: people.get(member)! });
    }
  }
  const nameOf = new Map([...people].map(([name, id]) => [id, name]));

  return async function readPages(): Promise<Record<string, PageAccess>> {
    const rows = await tx
      .select({
        id: projectDocument.id,
        title: projectDocument.title,
        isPrivate: projectDocument.isPrivate,
      })
      .from(projectDocument)
      .where(inArray(projectDocument.id, [...ids.values()]));
    const members = await tx
      .select()
      .from(projectDocumentMember)
      .where(inArray(projectDocumentMember.documentId, [...ids.values()]));
    return Object.fromEntries(
      rows.map((row) => [
        row.title,
        {
          private: row.isPrivate,
          members: members
            .filter((member) => member.documentId === row.id)
            .map((member) => nameOf.get(member.userId)!)
            .sort(),
        },
      ]),
    );
  };
}

describe('taking access from a parent page on upgrade to 2.0', () => {
  it('passes one audience down through a public page between two private pages', async () => {
    const { after } = await migrate('0229_document_access_from_parent', [
      { title: 'W', owner: 'alice', private: true, members: ['bob'] },
      { title: 'X', owner: 'carol', private: false, parent: 'W' },
      { title: 'Y', owner: 'dave', private: true, parent: 'X', members: ['erin'] },
      { title: 'G', owner: 'dave', private: false, parent: 'Y' },
      { title: 'H', owner: 'frank', private: true, parent: 'Y' },
    ]);

    expect(after).toEqual({
      W: { private: true, members: ['bob'] },
      X: { private: true, members: ['alice', 'bob'] },
      Y: { private: true, members: ['alice', 'bob', 'carol'] },
      G: { private: true, members: ['alice', 'bob', 'carol'] },
      H: { private: true, members: ['alice', 'bob', 'carol', 'dave'] },
    });
  });

  it('passes one audience down through two public pages between private pages', async () => {
    const { after } = await migrate('0229_document_access_from_parent', [
      { title: 'W', owner: 'alice', private: true, members: ['bob'] },
      { title: 'X', owner: 'carol', private: false, parent: 'W' },
      { title: 'Y', owner: 'dave', private: true, parent: 'X', members: ['erin'] },
      { title: 'Z', owner: 'frank', private: false, parent: 'Y' },
      { title: 'V', owner: 'grace', private: true, parent: 'Z', members: ['heidi'] },
    ]);

    expect(after).toEqual({
      W: { private: true, members: ['bob'] },
      X: { private: true, members: ['alice', 'bob'] },
      Y: { private: true, members: ['alice', 'bob', 'carol'] },
      Z: { private: true, members: ['alice', 'bob', 'carol', 'dave'] },
      V: { private: true, members: ['alice', 'bob', 'carol', 'dave', 'frank'] },
    });
  });
});

describe('removing the members an earlier upgrade left below a private page', () => {
  it('keeps on each page below a private page only the members its parent opens to', async () => {
    const { after } = await migrate('0264_document_inherited_members', [
      { title: 'W', owner: 'alice', private: true, members: ['bob'] },
      { title: 'X', owner: 'carol', private: true, parent: 'W', members: ['alice', 'bob'] },
      { title: 'Y', owner: 'dave', private: true, parent: 'X', members: ['alice', 'bob', 'carol'] },
      {
        title: 'G',
        owner: 'dave',
        private: true,
        parent: 'Y',
        members: ['alice', 'bob', 'carol', 'erin'],
      },
      {
        title: 'H',
        owner: 'frank',
        private: true,
        parent: 'Y',
        members: ['alice', 'bob', 'carol', 'dave', 'erin'],
      },
      { title: 'K', owner: 'frank', private: true, parent: 'G', members: ['alice', 'erin'] },
    ]);

    expect(after).toEqual({
      W: { private: true, members: ['bob'] },
      X: { private: true, members: ['alice', 'bob'] },
      Y: { private: true, members: ['alice', 'bob', 'carol'] },
      G: { private: true, members: ['alice', 'bob', 'carol'] },
      H: { private: true, members: ['alice', 'bob', 'carol', 'dave'] },
      K: { private: true, members: ['alice'] },
    });
  });

  it('adds nobody and leaves a private page below a public page with its own access', async () => {
    const { before, after } = await migrate('0264_document_inherited_members', [
      { title: 'P', owner: 'alice', private: true, members: ['bob', 'carol'] },
      { title: 'S', owner: 'bob', private: true, parent: 'P', members: ['alice'] },
      { title: 'Q', owner: 'alice', private: false },
      { title: 'R', owner: 'dave', private: true, parent: 'Q', members: ['erin'] },
    ]);

    expect(after).toEqual(before);
  });
});
