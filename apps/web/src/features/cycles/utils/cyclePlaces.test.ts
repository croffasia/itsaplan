import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cyclePlaces } from './cyclePlaces';

const teams = [
  { id: 1, name: 'Core', ref: 'core', image: null },
  { id: 2, name: 'Apps', ref: 'apps', image: null },
];
const projects = [
  {
    id: 10,
    name: 'Web',
    ref: 'core.WEB',
    key: 'WEB',
    teamId: 1,
    teamName: 'Core',
    teamImage: null,
  },
  {
    id: 11,
    name: 'Api',
    ref: 'core.API',
    key: 'API',
    teamId: 1,
    teamName: 'Core',
    teamImage: null,
  },
  {
    id: 12,
    name: 'Ios',
    ref: 'apps.IOS',
    key: 'IOS',
    teamId: 2,
    teamName: 'Apps',
    teamImage: null,
  },
];

describe('cyclePlaces', () => {
  it('lists the teams, then the projects by team, where cycles may be created', () => {
    const places = cyclePlaces(teams, projects, {
      createTeams: [1],
      createProjects: [10, 11, 12],
    });
    assert.deepEqual(
      places.map((place) => `${place.kind}:${place.name}`),
      ['team:Core', 'project:Ios', 'project:Api', 'project:Web'],
    );
  });

  it('leaves out the places the person may not create in', () => {
    assert.deepEqual(cyclePlaces(teams, projects, { createTeams: [], createProjects: [] }), []);
  });
});
