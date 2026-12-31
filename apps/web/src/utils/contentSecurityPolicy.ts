import { serverRuntimeEnv } from '@/utils/runtimeEnv';

// The api origin is read from the running server, so the policy is built per
// request (src/proxy.ts) rather than frozen into the build with the other headers
// in next.config.ts. A value that is not an absolute URL contributes nothing: the
// policy then only allows same-origin requests.
function apiOrigin(): string {
  try {
    return new URL(serverRuntimeEnv().apiUrl).origin;
  } catch {
    return '';
  }
}

// Inline scripts stay allowed: Next's own flight payload, the next-themes bootstrap
// and RuntimeEnvScript are inline and carry no nonce. A nonce policy is the step
// after this one. Inline styles are what tiptap, Radix, recharts and Scalar emit.
// Images and media come from anywhere: markdown embeds by URL, OAuth profile
// pictures, and the /media proxy on this origin. blob: is fetched too: the image
// annotator reads a file picked in the new issue modal through its blob: URL. React
// evals in development only, to rebuild server error stacks in the browser.
// The attachment previews run WebAssembly engines: 'wasm-unsafe-eval' lets them
// compile and allows no JavaScript eval. The PDF engine starts its worker from a
// blob: URL, and a document's embedded fonts are loaded from blob: URLs.
// `frameAncestors` are the sites that may show the page in a frame; none by default.
// `documentServerOrigins` are OnlyOffice Document Server origins: the browser loads
// their api.js and embeds their editor frames when god mode has OnlyOffice on.
export function contentSecurityPolicy(
  frameAncestors: string[] = [],
  documentServerOrigins: string[] = [],
): string {
  const scriptSources =
    process.env.NODE_ENV === 'development'
      ? "'self' 'unsafe-inline' 'unsafe-eval'"
      : "'self' 'unsafe-inline' 'wasm-unsafe-eval'";
  const documentServers = documentServerOrigins.join(' ');
  const scriptSrc = documentServers
    ? `script-src ${scriptSources} ${documentServers}`
    : `script-src ${scriptSources}`;
  const connectSrc = [`connect-src 'self' blob:`, apiOrigin(), documentServers]
    .filter(Boolean)
    .join(' ');
  const frameSrc = documentServers ? `frame-src 'self' ${documentServers}` : "frame-src 'self'";
  return [
    "default-src 'self'",
    scriptSrc,
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https: http:",
    "media-src 'self' data: blob: https: http:",
    "font-src 'self' data: blob:",
    connectSrc,
    frameSrc,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${frameAncestors.length > 0 ? frameAncestors.join(' ') : "'none'"}`,
  ].join('; ');
}
