import { createContext, useContext } from 'react';
import { mediaUrl } from '@/lib/api/core/media';
import type { BoardIssue } from '@/lib/api/endpoints/issues';

const PREVIEW_PATH =
  /^\/attachments\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/raw\?v=[\w-]{22}$/;

export const ImagePreviewsContext = createContext(false);

export function useImagePreview({ imagePreviewUrl }: BoardIssue) {
  const enabled = useContext(ImagePreviewsContext);
  return enabled && imagePreviewUrl && PREVIEW_PATH.test(imagePreviewUrl)
    ? mediaUrl(imagePreviewUrl)
    : null;
}
