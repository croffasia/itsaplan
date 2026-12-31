import { z } from 'zod';
import type { ToolConfig } from '../../types';

// Facebook Pages API. A credential is the access token of one Page, and with a Page token
// `me` is that Page.
export const FB_VERSION = 'v27.0';
export const FB_BASE = `https://graph.facebook.com/${FB_VERSION}`;

export function pageToken(credential: ToolConfig): string {
  return String(credential.pageAccessToken ?? '');
}

interface Answer {
  error?: { message?: string; code?: number; error_user_msg?: string };
  // How the video upload host reports a failure.
  debug_info?: { message?: string };
}

export async function readAnswer<T>(res: Response): Promise<T> {
  const raw = await res.text();
  let body: Answer = {};
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    /* non-JSON error page */
  }
  // The Graph API can answer 200 with an error.
  if (!res.ok || body.error) {
    const { error, debug_info: upload } = body;
    const message = (
      error?.error_user_msg ||
      error?.message ||
      upload?.message ||
      raw.slice(0, 300)
    ).replace(/\.$/, '');
    const hint =
      error?.code === 190
        ? '. A person has to create a new Page access token and save it in the Facebook credential.'
        : '';
    throw new Error(
      `Facebook API error (${error?.code ?? res.status})${message ? `: ${message}` : ''}${hint}`,
    );
  }
  return body as T;
}

// Values left undefined are not sent.
export async function fbRequest<T>(
  credential: ToolConfig,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  // An approved call replays its stored arguments without the schema check.
  const url = new URL(`${FB_BASE}/${path.split('/').map(encodeURIComponent).join('/')}`);
  const values: [string, unknown][] = Object.entries({
    ...params,
    access_token: pageToken(credential),
  }).filter(([, v]) => v !== undefined);
  if (method !== 'POST') {
    for (const [k, v] of values) url.searchParams.set(k, String(v));
    return readAnswer<T>(await fetch(url, { method }));
  }
  const body = new FormData();
  for (const [k, v] of values) body.set(k, v instanceof Blob ? v : String(v));
  return readAnswer<T>(await fetch(url, { method, body }));
}

// An id becomes the node of the request, so only the forms Facebook uses are let through:
// `me` or a path would reach other nodes with the Page's token.
export const postId = z
  .string()
  .regex(/^\d+_\d+$/, 'A Facebook post id is two numbers joined by "_".')
  .describe('Id of the post, two numbers joined by "_".');

export const videoId = z
  .string()
  .regex(/^\d+$/, 'A Facebook video id has only digits.')
  .describe('Id of the video or reel.');

export const nodeId = z
  .string()
  .regex(/^\d+(_\d+)?$/, 'A Facebook id is a number, or two numbers joined by "_".');

// Facebook redirects this address to the post, video or reel with that id.
export function facebookUrl(id: string): string {
  return `https://www.facebook.com/${id}`;
}
