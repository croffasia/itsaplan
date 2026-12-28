import { HttpError } from '#shared/lib';
import type { createSkillBody } from './model';
import { MAX_SKILL_BYTES, importGithubSkill } from './skill-format';
import {
  addReference,
  createSkillFromFiles,
  updateReference,
  type SkillLibrary,
  type SkillRow,
} from './service';

export function requireSkill(skill: SkillRow | null) {
  if (!skill) throw new HttpError(404, 'Skill not found');
  return skill;
}

export async function createLibrarySkill(
  library: SkillLibrary,
  body: typeof createSkillBody.static,
) {
  const { name, description, source, sourceUrl } = body;
  if (source === 'github' && !sourceUrl)
    throw new HttpError(400, 'A GitHub URL is required for a github skill');
  const imported = source === 'github' && sourceUrl ? await importGithubSkill(sourceUrl) : null;
  const markdown = imported?.markdown ?? body.markdown ?? '';
  if (!markdown.trim()) throw new HttpError(400, 'Skill markdown is required');
  if (Buffer.byteLength(markdown) > MAX_SKILL_BYTES)
    throw new HttpError(413, 'Skill markdown is too large');
  return createSkillFromFiles(library, {
    name,
    description,
    source,
    sourceUrl,
    markdown,
    refs: imported?.refs ?? [],
  });
}

export async function uploadSkillReference(library: SkillLibrary, id: number, file: File) {
  if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded (form field "file")');
  if (file.size === 0) throw new HttpError(400, 'Uploaded file is empty');
  if (file.size > MAX_SKILL_BYTES) throw new HttpError(413, 'Reference file is too large');
  return addReference(
    id,
    library,
    file.name || 'file',
    Buffer.from(await file.arrayBuffer()),
    file.type || 'application/octet-stream',
  );
}

export async function saveSkillReference(
  library: SkillLibrary,
  id: number,
  body: { path: string; content: string },
) {
  const bytes = Buffer.from(body.content, 'utf8');
  if (bytes.length > MAX_SKILL_BYTES) throw new HttpError(413, 'Reference file is too large');
  return updateReference(id, library, body.path, bytes, 'text/markdown');
}
