import type { CredentialCheck, Integration, ToolConfig } from '@repo/agent-tools';
import { pinnedFetch, UrlNotAllowedError } from '@repo/net';
import type { HttpToolParam } from './model';

export const HTTP_SERVICE_KEY = 'http_service';

// The answer the model gets is cut here: a larger one would fill its context.
const MAX_ANSWER_BYTES = 200_000;
const TIMEOUT_MS = 30_000;

// The credential an HTTP tool sends its request with: where the service is, and the
// header its key goes in. A service with no key leaves the key empty.
export function httpServiceIntegration(): Integration {
  return {
    key: HTTP_SERVICE_KEY,
    label: 'HTTP service',
    description: 'A base URL and an API key that your HTTP tools send requests to.',
    kind: 'service',
    credentialSchema: [
      {
        key: 'baseUrl',
        label: 'Base URL',
        type: 'url',
        required: true,
        placeholder: 'https://api.example.com/v1',
      },
      {
        key: 'apiKey',
        label: 'API key',
        type: 'secret',
        required: false,
        help: 'Sent in the header below with every request. Leave empty for a service with no key.',
      },
      {
        key: 'header',
        label: 'Key header',
        type: 'string',
        required: false,
        placeholder: 'Authorization',
        help: 'With `Authorization`, the key is sent as `Bearer <key>`. Any other header gets the key as it is.',
      },
    ],
    tools: [],
    verify: verifyService,
  };
}

// There is no common request to check a key with, so this only checks that the base URL
// answers. Any answer below 500 counts: many APIs answer their root with 404.
async function verifyService(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  try {
    const res = await pinnedFetch(String(credential.baseUrl ?? ''), {
      headers: authHeaders(credential),
      signal,
      maxBytes: 1024,
      truncateBody: true,
    });
    if (res.status === 401 || res.status === 403) return 'rejected';
    return res.status < 500 ? 'valid' : 'unavailable';
  } catch (err) {
    return err instanceof UrlNotAllowedError ? 'unknown' : 'unavailable';
  }
}

function authHeaders(credential: ToolConfig): Record<string, string> {
  const key = String(credential.apiKey ?? '');
  if (!key) return {};
  const header = String(credential.header ?? '').trim() || 'Authorization';
  return { [header]: header.toLowerCase() === 'authorization' ? `Bearer ${key}` : key };
}

// The URL and body of one call: path parameters fill `{name}`, query parameters go after
// `?`, body parameters into a JSON object. A parameter the model left out is left out.
export function buildRequest(
  baseUrl: string,
  path: string,
  params: HttpToolParam[],
  input: Record<string, unknown>,
): { url: string; body?: string } {
  let filled = path;
  const query = new URLSearchParams();
  const body: Record<string, unknown> = {};
  for (const param of params) {
    const value = input[param.name];
    if (value === undefined || value === null) continue;
    if (param.in === 'path') {
      filled = filled.replaceAll(`{${param.name}}`, pathSegment(String(value)));
    } else if (param.in === 'query') {
      query.set(param.name, String(value));
    } else {
      body[param.name] = value;
    }
  }
  const search = query.size > 0 ? `?${query}` : '';
  const url = `${baseUrl.replace(/\/+$/, '')}${filled}${search}`;
  return Object.keys(body).length > 0 ? { url, body: JSON.stringify(body) } : { url };
}

// The URL parser resolves `.` and `..`, also encoded, so such a value would move the call
// to another path of the service.
function pathSegment(value: string): string {
  if (value === '.' || value === '..') throw new Error(`A path parameter cannot be "${value}".`);
  return encodeURIComponent(value);
}

// Sends the call and hands back what the service answered: the parsed JSON when it is
// JSON, else the text. A failed status is still an answer the model can read.
export async function sendRequest(
  credential: ToolConfig,
  tool: { method: string; path: string; params: HttpToolParam[] },
  input: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<unknown> {
  const { url, body } = buildRequest(
    String(credential.baseUrl ?? ''),
    tool.path,
    tool.params,
    input,
  );
  const res = await pinnedFetch(url, {
    method: tool.method,
    headers: {
      accept: 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...authHeaders(credential),
    },
    body,
    signal,
    timeoutMs: TIMEOUT_MS,
    maxBytes: MAX_ANSWER_BYTES,
    truncateBody: true,
  });
  const text = await res.text();
  let data: unknown = text;
  if (res.headers.get('content-type')?.includes('json')) {
    try {
      data = JSON.parse(text);
    } catch {
      // A body cut at the byte limit is not valid JSON; the text still says what came back.
    }
  }
  return res.ok ? data : { status: res.status, body: data };
}
