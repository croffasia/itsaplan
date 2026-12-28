import { db, team, user, workspace, getStorageSettings, MB } from '@repo/db';
import { eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { HttpError } from '#shared/lib';
import { putObject, getObject, deleteObjects } from '@repo/storage';

// Avatar images of people, agents (through their bot user), workspaces and teams. The
// bytes are stored in the S3-compatible object store under `avatars/<uuid>`; the owner's
// `image` column holds the relative serve URL.

// Raster image types only. SVG is excluded on purpose: it can carry script and
// the raw route is public and same-origin, so an inline SVG would be stored XSS.
const ALLOWED_TYPES = /^image\/(png|jpe?g|gif|webp|avif)$/i;

// The relative URL stored in an image column for one of our avatars. The frontend
// prefixes it with the API origin when rendering.
const avatarUrl = (id: string) => `/avatars/${id}/raw`;

const avatarKey = (id: string) => `avatars/${id}`;

// Pulls the avatar id out of a stored image URL, or null if it is not one of our
// avatars (an external/OAuth image or empty).
function avatarIdFromImage(image: string | null | undefined): string | null {
  if (!image) return null;
  const match = image.match(/^\/avatars\/([^/]+)\/raw$/);
  return match ? match[1] : null;
}

type WriteImage = (image: string | null) => Promise<unknown>;

// Deletes the objects behind these image URLs that no user, workspace or team points at
// any more. A person sets their own user.image through better-auth, so a URL there can
// name an object another owner still shows.
export async function deleteUnusedAvatars(images: (string | null | undefined)[]): Promise<void> {
  const ids = [...new Set(images.map(avatarIdFromImage).filter((id) => id !== null))];
  if (ids.length === 0) return;
  const urls = ids.map(avatarUrl);
  const used = await db
    .select({ image: user.image })
    .from(user)
    .where(inArray(user.image, urls))
    .union(
      db.select({ image: workspace.image }).from(workspace).where(inArray(workspace.image, urls)),
    )
    .union(db.select({ image: team.image }).from(team).where(inArray(team.image, urls)));
  const usedUrls = new Set(used.map((row) => row.image));
  await deleteObjects(ids.filter((id) => !usedUrls.has(avatarUrl(id))).map(avatarKey));
}

// Stores the image, points the owner at it, then deletes the previous object; a failed
// cleanup only orphans bytes. The size limit is an instance setting (see
// modules/settings/service.ts), read per call so a change in god mode takes effect
// without a restart.
export async function uploadAvatarImage(
  previous: string | null | undefined,
  file: unknown,
  write: WriteImage,
): Promise<string> {
  if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded (form field "file")');
  if (file.size === 0) throw new HttpError(400, 'Uploaded file is empty');
  const { maxAvatarMb } = await getStorageSettings();
  if (file.size > maxAvatarMb * MB) {
    throw new HttpError(413, `Image exceeds the ${maxAvatarMb} MB limit`);
  }
  const contentType = file.type || '';
  if (!ALLOWED_TYPES.test(contentType)) {
    throw new HttpError(400, 'Avatar must be a PNG, JPEG, GIF, WebP, or AVIF image');
  }

  const id = randomUUID();
  const key = avatarKey(id);
  try {
    await putObject(key, Buffer.from(await file.arrayBuffer()), contentType);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[planner] avatar PUT failed (key=${key}, size=${file.size}):`, err);
    throw new HttpError(502, `Object store error: ${msg}`);
  }

  const url = avatarUrl(id);
  await write(url);
  await deleteUnusedAvatars([previous]);
  return url;
}

export async function removeAvatarImage(
  previous: string | null | undefined,
  write: WriteImage,
): Promise<void> {
  await write(null);
  await deleteUnusedAvatars([previous]);
}

async function setUserImage(userId: string, image: string | null): Promise<void> {
  await db.update(user).set({ image }).where(eq(user.id, userId));
}

// A person's avatar, or an agent's through its bot user. The caller passes the image the
// account has now: the session user's own carries it.
export function replaceUserAvatar(
  userId: string,
  currentImage: string | null | undefined,
  file: unknown,
): Promise<string> {
  return uploadAvatarImage(currentImage, file, (image) => setUserImage(userId, image));
}

export function clearUserAvatar(
  userId: string,
  currentImage: string | null | undefined,
): Promise<void> {
  return removeAvatarImage(currentImage, (image) => setUserImage(userId, image));
}

export async function readAvatar(id: string) {
  try {
    return await getObject(avatarKey(id));
  } catch (err) {
    throw new HttpError(404, err instanceof Error ? err.message : 'Object not found');
  }
}
