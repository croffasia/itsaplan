import { api } from './app';

// The serve URL an upload answers with.
export const AVATAR_URL = /^\/avatars\/[0-9a-f-]{36}\/raw$/;

// A file to upload. The routes check its type, not its bytes, and Bun sends the type its
// name gives, so the name decides what the server sees.
export function imageFile(name = 'avatar.png', content = 'png'): File {
  return new File([content], name);
}

// What the public raw route answers for a stored avatar URL: 404 once its object is deleted.
export async function avatarStatus(image: string): Promise<number> {
  const id = image.split('/')[2]!;
  return (await api.avatars({ id }).raw.get()).status;
}
