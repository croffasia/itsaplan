import { db, agentSkill, agentSkillLink, aiAgent, type DbExecutor } from '@repo/db';
import { and, eq, ilike, inArray, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { transliterate } from 'transliteration';
import { iso, rethrowDuplicate, HttpError, likePattern } from '#shared/lib';
import { putObject, getObjectText, deleteObjects } from '@repo/storage';
import { availableSkill, bothSides, overridden, sharedSkill, type SkillLibrary } from './access';
import { hashBytes, hashContent, hashObject, skillMdKey } from './content-hash';
import { lockCopies, replacements } from './copies';
import {
  parseFrontmatter,
  isDisallowedRef,
  MAX_SKILL_BYTES,
  type ImportedRef,
} from './skill-format';

// Each skill has one owner. SKILL.md and references are stored under its S3 prefix;
// the row holds metadata and the list of reference files. Content is read from S3 on
// demand (the runtime pulls it through a tool; the editor pulls it to display).
// Skills are linked to agents through agent_skill_link.

type SkillSource = 'upload' | 'inline' | 'github';

export interface SkillRef {
  path: string; // relative path, e.g. "refs/example.md"
  s3Key: string;
  size: number;
  hash?: string; // SHA-256, absent for a file stored without one until the background pass
}

export interface SkillRow {
  id: number;
  teamId: number | null;
  workspaceId: number | null;
  name: string;
  description: string;
  source: SkillSource;
  sourceUrl: string | null;
  files: SkillRef[];
  createdAt: string;
}

const dtoColumns = {
  id: agentSkill.id,
  teamId: agentSkill.teamId,
  workspaceId: agentSkill.workspaceId,
  name: agentSkill.name,
  description: agentSkill.description,
  source: agentSkill.source,
  sourceUrl: agentSkill.sourceUrl,
  files: agentSkill.files,
  createdAt: agentSkill.createdAt,
};

function mapRow(row: {
  id: number;
  teamId: number | null;
  workspaceId: number | null;
  name: string;
  description: string;
  source: string;
  sourceUrl: string | null;
  files: unknown;
  createdAt: Date;
}): SkillRow {
  return {
    id: row.id,
    teamId: row.teamId,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    source: row.source as SkillSource,
    sourceUrl: row.sourceUrl,
    files: Array.isArray(row.files) ? (row.files as SkillRef[]) : [],
    createdAt: iso(row.createdAt),
  };
}

type PageWindow = { limit: number; offset: number };
type SkillFilter = { search?: string; sources?: string[] };

// A team can read shared skills. A write always requires the owning library.
function ownedBy(library: SkillLibrary) {
  return 'teamId' in library
    ? eq(agentSkill.teamId, library.teamId)
    : eq(agentSkill.workspaceId, library.workspaceId);
}

function readableBy(library: SkillLibrary) {
  return 'teamId' in library ? availableSkill(library.teamId) : ownedBy(library);
}

// One page of the selected skill library, by name, with how many match in all.
export function listSkills(library: SkillLibrary, window: PageWindow, filter: SkillFilter) {
  return skillPage(ownedBy(library), window, filter);
}

// The same page of the skills the team's workspace shares.
export function listSharedSkills(teamId: number, window: PageWindow, filter: SkillFilter) {
  return skillPage(sharedSkill(teamId), window, filter);
}

async function skillPage(
  scope: SQL,
  window: PageWindow,
  filter: SkillFilter,
): Promise<{ items: SkillRow[]; total: number }> {
  const term = filter.search?.trim();
  const where = and(
    scope,
    filter.sources ? inArray(agentSkill.source, filter.sources) : undefined,
    term
      ? or(
          ilike(agentSkill.name, likePattern(term)),
          ilike(agentSkill.description, likePattern(term)),
        )
      : undefined,
  );
  const [rows, counted] = await Promise.all([
    db
      .select(dtoColumns)
      .from(agentSkill)
      .where(where)
      .orderBy(agentSkill.name)
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(agentSkill)
      .where(where),
  ]);
  return { items: rows.map(mapRow), total: counted[0]?.count ?? 0 };
}

// Every skill the library's readers can use, by name: for a team, the shared ones too.
export async function listSkillOptions(library: SkillLibrary): Promise<SkillRow[]> {
  const rows = await db
    .select(dtoColumns)
    .from(agentSkill)
    .where(readableBy(library))
    .orderBy(agentSkill.name, agentSkill.id);
  return rows.map(mapRow);
}

export async function getSkill(id: number, library: SkillLibrary): Promise<SkillRow> {
  return mapRow(await getSkillRow(id, library));
}

// The full SKILL.md markdown from the object store. 404 if the skill is missing.
export async function getSkillMarkdown(id: number, library: SkillLibrary): Promise<string> {
  const skill = await getSkillRow(id, library);
  return getObjectText(skillMdKey(skill.s3Prefix));
}

// The content of one reference file of a skill, addressed by its relative path.
export async function getSkillRefContent(
  id: number,
  library: SkillLibrary,
  path: string,
): Promise<string> {
  const skill = await getSkillRow(id, library);
  const ref = (skill.files as SkillRef[]).find((f) => f.path === path);
  if (!ref) throw new HttpError(404, 'Reference file not found');
  return getObjectText(ref.s3Key);
}

// Loads the raw row (including s3_prefix, not in the DTO) or throws 404.
async function getSkillRow(id: number, library: SkillLibrary) {
  const rows = await db
    .select()
    .from(agentSkill)
    .where(and(eq(agentSkill.id, id), readableBy(library)));
  const row = rows[0];
  if (!row) throw new HttpError(404, 'Skill not found');
  return row;
}

interface NewSkillInput {
  // When omitted, name/description are taken from the SKILL.md frontmatter.
  name?: string | null;
  description?: string | null;
  markdown: string;
  source: SkillSource;
  sourceUrl?: string | null;
  refs: ImportedRef[];
}

// Transliterated so a name in another script does not turn into underscores only.
function safeRefName(name: string): string {
  return transliterate(name).replace(/[^A-Za-z0-9._-]/g, '_');
}

// Keeps a relative reference path safe as an object key: rejects traversal, makes each
// name safe, and drops disallowed (executable) file types. Returns null when the path
// cannot be used.
function sanitizeRefPath(path: string): string | null {
  const segs = path
    .split('/')
    .map(safeRefName)
    .filter((s) => s && s !== '.');
  if (segs.length === 0) return null;
  if (segs.includes('..')) return null;
  const rel = segs.join('/');
  return isDisallowedRef(segs[segs.length - 1]) ? null : rel;
}

// Creates a skill together with its reference files in one operation. SKILL.md and each
// reference are written to the object store under their sanitized relative paths, then the
// row is inserted. On any failure the written objects are removed so no orphans remain.
export async function createSkillFromFiles(
  library: SkillLibrary,
  input: NewSkillInput,
): Promise<SkillRow> {
  const fm = parseFrontmatter(input.markdown);
  const name = (input.name ?? fm.name ?? '').trim();
  if (!name) {
    throw new HttpError(400, 'Skill needs a name (in the request or SKILL.md frontmatter)');
  }
  const description = (input.description ?? fm.description ?? '').trim();
  const scope = 'teamId' in library ? `team/${library.teamId}` : `workspace/${library.workspaceId}`;
  const prefix = `skills/${scope}/${crypto.randomUUID()}`;

  const written: string[] = [];
  const files: SkillRef[] = [];
  try {
    const mdKey = skillMdKey(prefix);
    const markdown = Buffer.from(input.markdown, 'utf8');
    await putObject(mdKey, markdown, 'text/markdown');
    written.push(mdKey);

    for (const ref of input.refs) {
      const rel = sanitizeRefPath(ref.path);
      // Two names can become one safe path; the first file keeps it. SKILL.md is taken
      // first, so a name such as SKÍLL.md does not replace it.
      if (!rel || rel === 'SKILL.md' || files.some((f) => f.path === rel)) continue;
      const s3Key = `${prefix}/${rel}`;
      await putObject(s3Key, ref.bytes, ref.contentType);
      written.push(s3Key);
      files.push({ path: rel, s3Key, size: ref.bytes.length, hash: hashBytes(ref.bytes) });
    }

    const [row] = await db
      .insert(agentSkill)
      .values({
        ...library,
        name,
        description,
        source: input.source,
        sourceUrl: input.sourceUrl ?? null,
        s3Prefix: prefix,
        files,
        contentHash: hashContent(hashBytes(markdown), files),
      })
      .returning(dtoColumns);
    return mapRow(row);
  } catch (err) {
    if (written.length > 0) await deleteObjects(written);
    rethrowDuplicate(err, 'skill');
  }
}

interface SkillPatch {
  name?: string;
  description?: string;
  markdown?: string;
}

export async function updateSkill(
  id: number,
  library: SkillLibrary,
  patch: SkillPatch,
): Promise<SkillRow> {
  if (patch.markdown !== undefined && Buffer.byteLength(patch.markdown) > MAX_SKILL_BYTES)
    throw new HttpError(413, 'Skill markdown is too large');
  const set: Partial<typeof agentSkill.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.description !== undefined) set.description = patch.description;
  const markdown = patch.markdown === undefined ? null : Buffer.from(patch.markdown, 'utf8');
  try {
    await db.transaction(async (tx) => {
      const where = and(eq(agentSkill.id, id), ownedBy(library));
      const [skill] = await tx
        .select({ s3Prefix: agentSkill.s3Prefix, files: agentSkill.files })
        .from(agentSkill)
        .where(where)
        .for('no key update');
      if (!skill) throw new HttpError(404, 'Skill not found');
      if (markdown) set.contentHash = hashContent(hashBytes(markdown), skill.files as SkillRef[]);
      if (Object.keys(set).length > 0) {
        await tx.update(agentSkill).set(set).where(where);
      }
      // The text goes last, so a duplicate name is refused before the stored text is replaced.
      if (markdown) await putObject(skillMdKey(skill.s3Prefix), markdown, 'text/markdown');
    });
  } catch (err) {
    rethrowDuplicate(err, 'skill');
  }
  return getSkill(id, library);
}

// Adds a reference file to a skill. Rejects executable files (no scripts in a
// skill). The path is the file name under refs/.
export async function addReference(
  id: number,
  library: SkillLibrary,
  filename: string,
  bytes: Buffer,
  contentType: string,
) {
  const path = sanitizeRefPath(`refs/${safeRefName(filename)}`);
  if (!path) throw new HttpError(400, 'This file type is not allowed as a skill reference');
  return changeReferences(id, library, async (prefix, files) => {
    const s3Key = `${prefix}/${path}`;
    await putObject(s3Key, bytes, contentType);
    const added = { path, s3Key, size: bytes.length, hash: hashBytes(bytes) };
    return [...files.filter((f) => f.path !== path), added];
  });
}

export async function updateReference(
  id: number,
  library: SkillLibrary,
  path: string,
  bytes: Buffer,
) {
  return changeReferences(id, library, async (_, files) => {
    const ref = files.find((f) => f.path === path);
    if (!ref) throw new HttpError(404, 'Reference file not found');
    await putObject(ref.s3Key, bytes, 'text/markdown');
    const changed = { ...ref, size: bytes.length, hash: hashBytes(bytes) };
    return files.map((f) => (f === ref ? changed : f));
  });
}

export async function deleteReference(id: number, library: SkillLibrary, path: string) {
  return changeReferences(id, library, async (_, files) => {
    const ref = files.find((f) => f.path === path);
    if (!ref) throw new HttpError(404, 'Reference file not found');
    await deleteObjects([ref.s3Key]);
    return files.filter((f) => f.path !== path);
  });
}

// Editors replace one JSON array. Take the lock before reading it so two uploads
// to the same skill cannot erase one another's entries.
function changeReferences(
  id: number,
  library: SkillLibrary,
  change: (prefix: string, files: SkillRef[]) => Promise<SkillRef[]>,
) {
  return db.transaction(async (tx) => {
    const where = and(eq(agentSkill.id, id), ownedBy(library));
    const [row] = await tx.select().from(agentSkill).where(where).for('no key update');
    if (!row) throw new HttpError(404, 'Skill not found');
    // A SKILL.md that cannot be read does not block changes to the other files. The skill then
    // has no hash until the background pass.
    const markdownHash = await hashObject(skillMdKey(row.s3Prefix)).catch(() => null);
    const files = await change(row.s3Prefix, row.files as SkillRef[]);
    const contentHash = hashContent(markdownHash, files);
    const [updated] = await tx
      .update(agentSkill)
      .set({ files, contentHash })
      .where(where)
      .returning(dtoColumns);
    return mapRow(updated);
  });
}

export async function deleteSkill(id: number, library: SkillLibrary): Promise<boolean> {
  const where = and(eq(agentSkill.id, id), ownedBy(library));
  const skill = await db.transaction(async (tx) => {
    const [found] = await tx.select({ id: agentSkill.id }).from(agentSkill).where(where);
    if (!found) return null;
    await lockCopies(id, library, tx);
    // An agent deleted meanwhile must not get a link.
    const moves = await replacements([id], tx).for('key share', { of: aiAgent });
    const links = moves.flatMap(({ agentId, skillId }) =>
      skillId === null ? [] : { agentId, skillId },
    );
    if (links.length > 0) await tx.insert(agentSkillLink).values(links).onConflictDoNothing();
    const [deleted] = await tx
      .delete(agentSkill)
      .where(where)
      .returning({ s3Prefix: agentSkill.s3Prefix, files: agentSkill.files });
    return deleted;
  });
  if (!skill) return false;
  await deleteObjects(skillObjectKeys(skill));
  return true;
}

function skillObjectKeys(skill: { s3Prefix: string; files: unknown }): string[] {
  return [skillMdKey(skill.s3Prefix), ...(skill.files as SkillRef[]).map((f) => f.s3Key)];
}

// The object-store keys that a delete cascades through, read before the rows go.
export async function teamSkillObjectKeys(teamId: number): Promise<string[]> {
  const skills = await db
    .select({ s3Prefix: agentSkill.s3Prefix, files: agentSkill.files })
    .from(agentSkill)
    .where(eq(agentSkill.teamId, teamId));
  return skills.flatMap(skillObjectKeys);
}

export async function workspaceSkillObjectKeys(
  workspaceId: number,
  executor: DbExecutor,
): Promise<string[]> {
  const skills = await executor
    .select({ s3Prefix: agentSkill.s3Prefix, files: agentSkill.files })
    .from(agentSkill)
    .where(bothSides({ workspaceId }));
  return skills.flatMap(skillObjectKeys);
}

// Recheck the agent's current scope even when a link already exists. Of two skills with one name
// the agent gets the shared one.
export async function listAgentSkills(agentId: number): Promise<SkillRow[]> {
  const rows = await db
    .select(dtoColumns)
    .from(agentSkillLink)
    .innerJoin(aiAgent, eq(aiAgent.id, agentSkillLink.agentId))
    .innerJoin(agentSkill, eq(agentSkill.id, agentSkillLink.skillId))
    .where(and(eq(agentSkillLink.agentId, agentId), availableSkill(aiAgent.teamId)))
    .orderBy(agentSkill.name, agentSkill.id);
  const shared = new Set(rows.filter((row) => row.teamId === null).map((row) => row.name));
  return rows.filter((row) => row.teamId === null || !shared.has(row.name)).map(mapRow);
}

// Ignore unknown ids and those outside the team's two libraries. A team skill with the name of a
// shared one cannot be turned on. Where it was on, it stays until the shared one is turned on.
export async function setAgentSkills(
  agentId: number,
  teamId: number,
  skillIds: number[],
  previousSkillIds?: number[],
): Promise<void> {
  // A form can stay open across edits by others. Only change the links the editor toggled.
  const previous = previousSkillIds && new Set(previousSkillIds);
  const selected = new Set(skillIds);
  const add = [...selected].filter((id) => !previous?.has(id));
  const remove = previousSkillIds?.filter((id) => !selected.has(id));
  await db.transaction(async (tx) => {
    // Lock the agent even when it has no links, so two replacements cannot merge.
    const [agent] = await tx
      .select({ id: aiAgent.id })
      .from(aiAgent)
      .where(and(eq(aiAgent.id, agentId), eq(aiAgent.teamId, teamId)))
      .for('no key update');
    if (!agent) throw new HttpError(404, 'Agent not found');
    // Lock selected skills before their links, in the same order as a cascading delete.
    const valid = await tx
      .select({ skillId: agentSkill.id, teamId: agentSkill.teamId, name: agentSkill.name })
      .from(agentSkill)
      .where(and(availableSkill(teamId), inArray(agentSkill.id, add)))
      .orderBy(agentSkill.id)
      .for('key share');
    const linked = tx
      .select({ id: agentSkillLink.skillId })
      .from(agentSkillLink)
      .where(eq(agentSkillLink.agentId, agentId));
    const [blocked] = await tx
      .select({ name: agentSkill.name })
      .from(agentSkill)
      .where(
        and(inArray(agentSkill.id, add), overridden(teamId), notInArray(agentSkill.id, linked)),
      )
      .limit(1);
    if (blocked) {
      throw new HttpError(
        409,
        `The workspace has a skill named "${blocked.name}". Turn that one on or rename the team's.`,
      );
    }
    const sharedNames = valid.filter((skill) => skill.teamId === null).map((skill) => skill.name);
    const replaced = tx
      .select({ id: agentSkill.id })
      .from(agentSkill)
      .where(and(eq(agentSkill.teamId, teamId), inArray(agentSkill.name, sharedNames)));
    await tx
      .delete(agentSkillLink)
      .where(
        and(
          eq(agentSkillLink.agentId, agentId),
          remove &&
            or(inArray(agentSkillLink.skillId, remove), inArray(agentSkillLink.skillId, replaced)),
        ),
      );
    const links = valid
      .filter((skill) => skill.teamId === null || !sharedNames.includes(skill.name))
      .map(({ skillId }) => ({ agentId, skillId }));
    if (links.length > 0) await tx.insert(agentSkillLink).values(links).onConflictDoNothing();
  });
}
