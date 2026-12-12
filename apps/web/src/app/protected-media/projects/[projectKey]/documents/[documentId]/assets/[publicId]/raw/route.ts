import { forwardProtectedMedia, PUBLIC_ID } from '@/utils/protectedMedia';

const DOCUMENT_ID = /^[1-9]\d*$/;

type RouteParams = {
  projectKey: string;
  documentId: string;
  publicId: string;
};

export async function GET(request: Request, { params }: { params: Promise<RouteParams> }) {
  const { projectKey, documentId, publicId } = await params;
  if (!validProjectKey(projectKey) || !DOCUMENT_ID.test(documentId) || !PUBLIC_ID.test(publicId)) {
    return new Response(null, { status: 404 });
  }
  return forwardProtectedMedia(
    request,
    `/projects/${encodeURIComponent(projectKey)}/documents/${documentId}/assets/${publicId}/raw`,
  );
}

function validProjectKey(value: string): boolean {
  const hasUnsafeCharacter = [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return character === '/' || codePoint <= 0x1f || codePoint === 0x7f;
  });
  return (
    value.length > 0 &&
    value.length <= 128 &&
    value !== '.' &&
    value !== '..' &&
    !hasUnsafeCharacter
  );
}
