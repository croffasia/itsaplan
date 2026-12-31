import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Label, LabelGroup } from '@/lib/api/endpoints/labels';
import { planLabelsImport } from './labelsTransfer';

const groups = [{ id: 1, projectId: 1, name: 'Area', color: '#111111' }] as LabelGroup[];
const labels = [
  { id: 10, projectId: 1, groupId: 1, name: 'Backend', color: '#222222' },
  { id: 11, projectId: 1, groupId: null, name: 'Urgent', color: '#333333' },
] as Label[];

describe('planLabelsImport', () => {
  it('names the current group of a matched label, which the paste keeps', () => {
    const plan = planLabelsImport(
      {
        groups: [{ name: 'Team', color: '#444444' }],
        labels: [
          { name: 'backend', color: '#555555', group: 'Team' },
          { name: 'Urgent', color: '#333333', group: 'Team' },
          { name: 'Frontend', color: '#666666', group: 'Team' },
        ],
      },
      groups,
      labels,
    );
    assert.deepEqual(
      plan.labels.map((label) => [label.name, label.group, label.action]),
      [
        ['backend', 'Area', 'update'],
        ['Urgent', null, 'unchanged'],
        ['Frontend', 'Team', 'create'],
      ],
    );
  });
});
