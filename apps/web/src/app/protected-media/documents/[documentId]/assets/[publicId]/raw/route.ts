import { forwardDocumentAsset } from '@/utils/protectedMedia';

type RouteParams = { documentId: string; publicId: string };

export async function GET(request: Request, { params }: { params: Promise<RouteParams> }) {
  const { documentId, publicId } = await params;
  return forwardDocumentAsset(request, documentId, publicId);
}
