import { serverRuntimeEnv } from '@/utils/runtimeEnv';

// Avatars and attachments live on the api, on another origin. Serving them through
// the web origin keeps stored URLs same-origin and lets next/image optimize avatars
// without baking an instance-specific API origin into the build.
//
// Only exact allowlisted media routes are reachable here. Session cookies are forwarded
// only for issue and initiative attachments (which require project access when
// storage.requireAttachmentAuth is on), never for avatars or public share routes.
const MEDIA_ROOTS = ['avatars', 'attachments', 'initiative-attachments'];
const COOKIE_ROOTS = ['attachments', 'initiative-attachments'];
const SHARE_ATTACHMENT_KINDS = ['issue', 'view', 'document'];
const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type UpstreamTarget = { path: string; forwardCookie: boolean };

// The api path a media path names, or null for any other shape: `<root>/<id>/raw`,
// `share/document/<token>/assets/<id>/raw`, or `share/<kind>/<token>/attachments/<id>/raw`.
function upstreamPath(path: string[]): UpstreamTarget | null {
  const [root, publicId, raw] = path;
  if (path.length === 3 && MEDIA_ROOTS.includes(root) && PUBLIC_ID.test(publicId) && raw === 'raw')
    return { path: path.join('/'), forwardCookie: COOKIE_ROOTS.includes(root) };
  const [share, kind, token, collection, fileId, last] = path;
  if (
    path.length === 6 &&
    share === 'share' &&
    PUBLIC_ID.test(token) &&
    PUBLIC_ID.test(fileId) &&
    last === 'raw' &&
    ((kind === 'document' && collection === 'assets') ||
      (SHARE_ATTACHMENT_KINDS.includes(kind) && collection === 'attachments'))
  )
    return { path: path.join('/'), forwardCookie: false };
  return null;
}

// Copied from the api's response, including the headers that keep attacker-controlled
// bytes inert (nosniff, the disposition that forces a download, the sandbox CSP).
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

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  // A copied link to a chat file can name this route. The file needs a session, which only
  // the protected route forwards.
  if (path.length === 3 && path[0] === 'chat-attachments' && PUBLIC_ID.test(path[1])) {
    const location = `/protected-media/chat-attachments/${path[1]}/raw`;
    return new Response(null, { status: 308, headers: { location } });
  }
  const upstream = upstreamPath(path);
  if (!upstream) return new Response(null, { status: 404 });

  // The public origin is what the browser uses; inside a compose network the api is
  // reached by service name, which is what SERVICE_URL_API carries (as for the worker).
  const origin = process.env.SERVICE_URL_API || serverRuntimeEnv().apiUrl;
  const { search } = new URL(request.url);
  const response = await fetch(`${origin}/${upstream.path}${search}`, {
    // The api answers 304 to it, and passing it on keeps a cached avatar cached.
    headers: forwardedHeaders(request, upstream.forwardCookie),
    cache: 'no-store',
    redirect: 'error',
  });

  const headers = new Headers();
  for (const name of PASSTHROUGH_HEADERS) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (upstream.forwardCookie) {
    if (!headers.has('cache-control')) headers.set('cache-control', 'private, no-store');
    ensureVaryCookie(headers);
  }
  return new Response(response.body, { status: response.status, headers });
}

function ensureVaryCookie(headers: Headers): void {
  const current = headers.get('vary');
  const existing = current
    ? current
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
    : [];
  if (existing.some((part) => part === '*' || part.toLowerCase() === 'cookie')) return;
  headers.set('vary', existing.length > 0 ? `${existing.join(', ')}, Cookie` : 'Cookie');
}

function forwardedHeaders(request: Request, forwardCookie: boolean): HeadersInit {
  const headers: Record<string, string> = {};
  if (forwardCookie) {
    const cookie = request.headers.get('cookie');
    if (cookie) headers.cookie = cookie;
  }
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch) headers['if-none-match'] = ifNoneMatch;
  return headers;
}
