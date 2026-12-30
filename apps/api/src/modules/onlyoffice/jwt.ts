import { createHmac, timingSafeEqual } from 'node:crypto';

// HS256 JWT for OnlyOffice Document Server. The header may be Authorization (Bearer)
// or a custom name from the instance settings.

function b64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function signOnlyOfficeJwt(payload: Record<string, unknown>, secret: string): string {
  const header = b64urlJson({ alg: 'HS256', typ: 'JWT' });
  const body = b64urlJson(payload);
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyOnlyOfficeJwt(
  token: string,
  secret: string,
): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  if (!header || !body || !signature) return null;
  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// Custom header first when set; otherwise Authorization Bearer.
export function readOnlyOfficeToken(
  headers: Headers,
  jwtHeader: string,
): string | null {
  const custom = jwtHeader.trim();
  if (custom.length > 0) {
    const value = headers.get(custom) ?? headers.get(custom.toLowerCase());
    if (value) return value.replace(/^Bearer\s+/i, '').trim() || null;
  }
  const auth = headers.get('authorization');
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  return match?.[1]?.trim() || null;
}
