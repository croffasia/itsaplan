import { serverRuntimeEnv } from '@/utils/runtimeEnv';

export const PUBLIC_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PASSTHROUGH_HEADERS = [
  'content-type',
  'content-length',
  'content-disposition',
  'cache-control',
  'etag',
  'vary',
  'x-content-type-options',
  'content-security-policy',
];

// Streams a private file from the api with the request's session cookie, and nothing else of
// the request but its cache validator. Each route builds `path` from parts it checked, so it
// stays one fixed shape: an arbitrary path would make the web app an authenticated api proxy.
export async function forwardProtectedMedia(request: Request, path: string): Promise<Response> {
  const cookie = request.headers.get('cookie');
  if (!cookie) return new Response(null, { status: 401 });

  const origin = process.env.SERVICE_URL_API || serverRuntimeEnv().apiUrl;
  const upstream = await fetch(`${origin}${path}`, {
    headers: forwardedHeaders(request, cookie),
    cache: 'no-store',
    redirect: 'error',
  });

  const headers = new Headers();
  for (const name of PASSTHROUGH_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

function forwardedHeaders(request: Request, cookie: string): HeadersInit {
  const headers: Record<string, string> = { cookie };
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch) headers['if-none-match'] = ifNoneMatch;
  return headers;
}

const DOCUMENT_ID = /^[1-9]\d*$/;

// A file of a Docs page. The api checks the caller's access to the page where it is now.
export async function forwardDocumentAsset(
  request: Request,
  documentId: string,
  publicId: string,
): Promise<Response> {
  if (!DOCUMENT_ID.test(documentId) || !PUBLIC_ID.test(publicId)) {
    return new Response(null, { status: 404 });
  }
  return forwardProtectedMedia(request, `/documents/${documentId}/assets/${publicId}/raw`);
}
