import assert from 'node:assert/strict';
import { it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { buildMaps } from '@/utils/project';
import type { PropertyKey } from '@/utils/viewSettings';
import { IssueCardBody } from './IssueCardBody';

const project = {
  issueTypes: [],
  labels: [],
  columns: [],
  customFields: [
    { id: 7, name: 'Reviewer', fieldType: 'member', issueTypeId: null },
    { id: 8, name: 'QA', fieldType: 'multi_member', issueTypeId: 5 },
    { id: 9, name: 'Notes', fieldType: 'text', issueTypeId: null },
  ],
  assignees: ['Alex Kim', 'Jill Lee', 'Test Agent', 'Dana Fox', 'Mira West'].map((name, i) => ({
    name,
    userId: String(i),
    kind: i === 2 ? 'agent' : 'member',
  })),
} as unknown as ProjectDetail;
const issue = {
  title: 'Fix login redirect',
  typeId: 5,
  labelIds: [],
  links: [],
  fieldValues: [
    { fieldId: 7, value: '0' },
    { fieldId: 8, userIds: ['1', 'missing', '2', '3', '4'] },
    { fieldId: 9, value: '0' },
  ],
} as unknown as BoardIssue;

function render(properties: PropertyKey[], row = issue, detail = project) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={{}}>
      <IssueCardBody maps={buildMaps(detail)} issue={row} properties={properties} />
    </NextIntlClientProvider>,
  );
}

it('shows selected member fields independently and limits avatars without dropping names', () => {
  const reviewer = render(['cf:7']);
  assert.match(reviewer, /Reviewer: Alex Kim/);
  assert.doesNotMatch(reviewer, /Jill Lee/);
  assert.equal(render(['cf:7', 'cf:07', 'cf:7']), reviewer);
  const both = render(['cf:7', 'cf:8']);
  assert.match(both, /Reviewer: Alex Kim/);
  assert.match(both, /QA: Jill Lee, Test Agent, Dana Fox, Mira West/);
  assert.doesNotMatch(both, /missing/);
  assert.match(both, />\+1</);
});

it('leaves no extra row for empty, unavailable, retyped or inapplicable fields', () => {
  const plain = render([]);
  assert.equal(render(['cf:9', 'cf:10']), plain);
  const stale = { ...issue.fieldValues[1], fieldId: 7, value: null };
  assert.equal(render(['cf:7'], { ...issue, fieldValues: [stale] }), plain);
  assert.equal(render(['cf:8'], { ...issue, typeId: 3 }), plain);
  assert.equal(render(['cf:7', 'cf:8'], { ...issue, fieldValues: [] }), plain);
  assert.equal(render(['cf:7', 'cf:8'], issue, { ...project, assignees: [] }), plain);
  assert.equal(render(['cf:7', 'cf:8'], issue, { ...project, customFields: [] }), plain);
});
