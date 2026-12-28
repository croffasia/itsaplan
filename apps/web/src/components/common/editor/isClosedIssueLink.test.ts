import assert from 'node:assert/strict';
import { it } from 'node:test';
import { markdownNodes } from '@/lib/markdown';
import { isClosedIssueLink } from './isClosedIssueLink';

const ORIGIN = 'https://plan.test';
const isClosed = (href: string) => isClosedIssueLink(href, ORIGIN, ['ops.SYR']);

it('finds the links to the issues of a closed project alone', () => {
  assert.equal(isClosed('/acme/ops/issue/SYR-5'), true);
  assert.equal(isClosed(`${ORIGIN}/acme/ops/issue/SYR-5#comment-7`), true);
  assert.equal(isClosed('/acme/ops/issue/MKT-5'), false);
  assert.equal(isClosed('/acme/ops/SYR/docs/5'), false);
  assert.equal(isClosed('https://example.com/acme/ops/issue/SYR-5'), false);
  assert.equal(isClosed('http://'), false);
});

it('leaves such a link as its text in markdown', () => {
  const [paragraph] = markdownNodes(
    'Closed [**SYR-5**](/acme/ops/issue/SYR-5), see [MKT-5](/acme/ops/issue/MKT-5)',
    { isTextLink: isClosed },
  ) as Element[];
  assert.equal(paragraph.textContent, 'Closed SYR-5, see MKT-5');
  const links = [...paragraph.querySelectorAll('a')].map((link) => link.textContent);
  assert.deepEqual(links, ['MKT-5']);
});
