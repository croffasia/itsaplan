// The api origin is trusted for CSRF, so the script these pages load is fixed to one published
// file by its hash: a new Scalar release or a changed CDN response does not run there. The file is
// the npm package's own build (jsDelivr's .min.js is minified by the CDN and can change), at the
// version the web app bundles. A bump changes both constants.
const SCALAR_SCRIPT =
  'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.76.0/dist/browser/standalone.js';
const SCALAR_INTEGRITY = 'sha384-oH1C0RwqcwbVXkC+r8A+4qRoyEUQdtxAzOwumkxZtQBBcsy61FOoPt7B50OVJYYQ';

// `specUrl` is relative to the page, as @elysiajs/swagger writes it, so the page still finds its
// document when a proxy serves the api under a path.
export function apiReferencePage(title: string, specUrl: string): Response {
  const html = `<!doctype html>
<html>
  <head>
    <title>${title}</title>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>
    <script id="api-reference" data-url="${specUrl}" data-configuration='{"theme":"default"}'></script>
    <script src="${SCALAR_SCRIPT}" integrity="${SCALAR_INTEGRITY}" crossorigin="anonymous"></script>
  </body>
</html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}
