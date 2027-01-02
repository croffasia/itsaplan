import { pinnedFetch, ResponseTooLargeError, UrlNotAllowedError } from '@repo/net';

// Facebook's limit for a photo.
const MAX_PHOTO_MB = 10;
const MAX_REDIRECTS = 5;

// The file is sent to Facebook rather than its URL, so an image attached to a work item works
// on an instance Facebook cannot reach. Each hop goes through the SSRF guard again, so a
// redirect cannot lead to an address the first check never saw. An error names only the given
// URL: the agent reads it, and the file server chooses where it redirects.
export async function downloadPhoto(url: string): Promise<File> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res: Response;
    try {
      res = await pinnedFetch(current, {
        publicOnly: true,
        ownFiles: hop === 0 ? 'caller' : 'anyone',
        timeoutMs: 30_000,
        maxBytes: MAX_PHOTO_MB * 1024 * 1024,
      });
    } catch (err) {
      if (err instanceof UrlNotAllowedError)
        throw new Error(`Cannot fetch ${url}: ${err.message}.`);
      if (err instanceof ResponseTooLargeError)
        throw new Error(`The image ${url} is larger than ${MAX_PHOTO_MB} MB.`);
      throw new Error(`Could not fetch ${url}.`);
    }
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      current = URL.parse(location, current)?.href ?? '';
      continue;
    }
    if (!res.ok) throw new Error(`Could not fetch ${url} (status ${res.status}).`);
    // Facebook takes a part of the form for a file only when it has a file name.
    return new File([await res.arrayBuffer()], 'photo', {
      type: res.headers.get('content-type') ?? '',
    });
  }
  throw new Error(`${url} redirects more than ${MAX_REDIRECTS} times.`);
}
