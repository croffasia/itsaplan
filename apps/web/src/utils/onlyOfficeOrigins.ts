import { serverRuntimeEnv } from '@/utils/runtimeEnv';

// Document Server origins for CSP (script-src / frame-src / connect-src), read by
// the proxy at most once a minute. While the api does not answer, the last list
// stands; before the first answer it is empty.
const TTL_MS = 60_000;
const TIMEOUT_MS = 2_000;

let read: { at: number; origins: Promise<string[]> } = { at: 0, origins: Promise.resolve([]) };

async function fetchOnlyOfficeOrigins(): Promise<string[]> {
  const origin = process.env.SERVICE_URL_API || serverRuntimeEnv().apiUrl;
  const res = await fetch(`${origin}/onlyoffice-origins`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`onlyoffice origins: ${res.status}`);
  return ((await res.json()) as { origins: string[] }).origins;
}

export function readOnlyOfficeOrigins(): Promise<string[]> {
  if (Date.now() - read.at >= TTL_MS) {
    const last = read.origins;
    read = { at: Date.now(), origins: fetchOnlyOfficeOrigins().catch(() => last) };
  }
  return read.origins;
}

export function forgetOnlyOfficeOrigins(): void {
  read = { at: 0, origins: Promise.resolve([]) };
}
