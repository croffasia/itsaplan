import { forwardDocumentAsset } from '@/utils/protectedMedia';

type RouteParams = {
  projectKey: string;
  documentId: string;
  publicId: string;
};

// A page's file by the path it got while the page was in a project. The project in the path
// plays no part: the page may have moved since.
export async function GET(request: Request, { params }: { params: Promise<RouteParams> }) {
  const { documentId, publicId } = await params;
  return forwardDocumentAsset(request, documentId, publicId);
}
