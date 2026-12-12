import { forwardProtectedMedia, PUBLIC_ID } from '@/utils/protectedMedia';

const WORKSPACE_ID = /^[1-9]\d*$/;

type RouteParams = { workspaceId: string; publicId: string };

// A file an edition keeps for a whole workspace, such as an image in one of its document
// templates. The api decides who may read it; the core serves none.
export async function GET(request: Request, { params }: { params: Promise<RouteParams> }) {
  const { workspaceId, publicId } = await params;
  if (!WORKSPACE_ID.test(workspaceId) || !PUBLIC_ID.test(publicId)) {
    return new Response(null, { status: 404 });
  }
  return forwardProtectedMedia(request, `/workspaces/${workspaceId}/files/${publicId}/raw`);
}
