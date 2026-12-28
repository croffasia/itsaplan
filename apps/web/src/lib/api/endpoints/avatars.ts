import { request, uploadFile } from '@/lib/api/core/client';

export interface AvatarResponse {
  image: string;
}

// The API stores the image and writes its URL to the account's image column itself.
export const uploadMyAvatar = (file: File) =>
  uploadFile<AvatarResponse>('/me/avatar', 'POST', file);

export const removeMyAvatar = () => request<void>('/me/avatar', { method: 'DELETE' });
