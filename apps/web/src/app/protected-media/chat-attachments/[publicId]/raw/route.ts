import { forwardProtectedMedia, PUBLIC_ID } from '@/utils/protectedMedia';

type RouteParams = { publicId: string };

// A file attached in an agent chat. The chat shows only its name, so it is always a download.
export async function GET(request: Request, { params }: { params: Promise<RouteParams> }) {
  const { publicId } = await params;
  if (!PUBLIC_ID.test(publicId)) return new Response(null, { status: 404 });
  return forwardProtectedMedia(request, `/chat-attachments/${publicId}/raw?download=1`);
}
