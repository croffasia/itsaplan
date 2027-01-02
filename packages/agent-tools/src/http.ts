// Reads a response as JSON, throwing a useful message when the call failed, so a
// tool surfaces the error to the model instead of a parse error.
export async function jsonOrThrow(res: Response, what: string): Promise<unknown> {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${what} failed (${res.status})${body ? `: ${body.slice(0, 300)}` : ''}`);
  }
  return res.json();
}

// The origin a redirect from `url` points to, when it is not the origin of `url`: the
// configured address redirects then, whatever was asked of it.
export function redirectedOrigin(res: Response, url: string): string | null {
  const location = res.headers.get('location');
  if (res.status < 300 || res.status >= 400 || !location) return null;
  const origin = URL.parse(location, url)?.origin;
  return origin && origin !== new URL(url).origin ? origin : null;
}
