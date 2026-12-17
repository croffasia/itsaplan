import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { analyticsSource } from './analyticsSource';
import { cycleProject } from './cycleProject';

const project = (id: number, cyclesEnabled = false) =>
  ({ project: { id, ref: `ops.P${id}`, cyclesEnabled } }) as ProjectDetail;
const merged = (...projects: ProjectDetail[]) =>
  ({ project: { id: -1, ref: '' }, merged: { projects } }) as ProjectDetail;

describe('analyticsSource', () => {
  it('counts the project, or every project of a Home dashboard', () => {
    assert.deepEqual(analyticsSource(project(1)), { projectKey: 'ops.P1' });
    assert.deepEqual(analyticsSource(merged(project(1), project(2))), { projectIds: [1, 2] });
  });
});

describe('cycleProject', () => {
  const home = merged(project(1), project(2, true), project(3, true));

  it('is the project itself outside Home', () => {
    assert.equal(cycleProject(project(1), 2).project.id, 1);
  });

  it('is the picked project, else the first with cycles on', () => {
    assert.equal(cycleProject(home, 3).project.id, 3);
    assert.equal(cycleProject(home).project.id, 2);
    assert.equal(cycleProject(home, 9).project.id, 2);
  });

  it('is the first project when none uses cycles', () => {
    assert.equal(cycleProject(merged(project(4), project(5))).project.id, 4);
  });
});
