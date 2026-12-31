import { createHash } from 'node:crypto';
import { agentSkill, db } from '@repo/db';
import { getObject } from '@repo/storage';
import { and, eq, isNull } from 'drizzle-orm';
import type { SkillRef } from './service';

export function skillMdKey(prefix: string): string {
  return `${prefix}/SKILL.md`;
}

export function hashBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function hashObject(key: string): Promise<string> {
  const { body } = await getObject(key);
  return hashBytes(new Uint8Array(await new Response(body).arrayBuffer()));
}

// Two skills with the same SKILL.md and the same reference files get the same hash, whatever
// their names and descriptions are. Null while the hash of a file is not known.
export function hashContent(markdownHash: string | null, files: SkillRef[]): string | null {
  if (markdownHash === null || files.some((file) => !file.hash)) return null;
  const refs = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const lines = [`SKILL.md ${markdownHash}`, ...refs.map(({ path, hash }) => `${path} ${hash}`)];
  return hashBytes(Buffer.from(lines.join('\n')));
}

// Hashes the skills stored without a hash. A skill whose files cannot be read is left for the
// next pass.
export async function hashStoredSkills(): Promise<number> {
  const skills = await db
    .select({ id: agentSkill.id })
    .from(agentSkill)
    .where(isNull(agentSkill.contentHash));
  let hashed = 0;
  for (const { id } of skills) {
    try {
      if (await hashStoredSkill(id)) hashed++;
    } catch (error) {
      console.error(`[background] could not hash agent skill ${id}:`, error);
    }
  }
  return hashed;
}

// The lock keeps the files from changing between the read and the update. They are read one at a
// time, since a skill can have any number of them.
function hashStoredSkill(id: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [skill] = await tx
      .select({ s3Prefix: agentSkill.s3Prefix, files: agentSkill.files })
      .from(agentSkill)
      .where(and(eq(agentSkill.id, id), isNull(agentSkill.contentHash)))
      .for('no key update');
    if (!skill) return false;
    const files: SkillRef[] = [];
    for (const file of skill.files as SkillRef[]) {
      files.push({ ...file, hash: await hashObject(file.s3Key) });
    }
    const contentHash = hashContent(await hashObject(skillMdKey(skill.s3Prefix)), files);
    await tx.update(agentSkill).set({ files, contentHash }).where(eq(agentSkill.id, id));
    return true;
  });
}
