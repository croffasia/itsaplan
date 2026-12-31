import { describe, it, expect } from 'bun:test';
import {
  readerForJob,
  registerImportSource,
  sourceKeepsNumbersForJob,
  sourceProjectKeyForJob,
} from '../../import-sources';
import { LinearReader } from '../../linear-adapter';
import { PlaneReader } from '../../plane-adapter';
import { TrelloReader } from '../../trello-adapter';
import type { SourceReader } from '../../reader';
import { ImportLogBuffer } from '../../import-log';

const log = new ImportLogBuffer();

const planeCredential = {
  baseUrl: 'https://plane.example.test',
  workspaceSlug: 'acme',
  apiKey: 'plane-api-key',
};

const linearCredential = { apiKey: 'lin_api_test' };

const trelloCredential = { apiKey: 'trellokey1', token: 'ATTAtoken1' };
const trelloConfig = { boardId: 'board1', archivedCards: 'archive' };

describe('readerForJob', () => {
  it('builds a Plane reader for a Plane job', () => {
    const job = {
      id: 7,
      source: 'plane',
      timezone: 'UTC',
      config: { planeProjectId: 'project-1' },
    };
    expect(readerForJob(job, planeCredential, log)).toBeInstanceOf(PlaneReader);
  });

  it('refuses a Plane job with no source project', () => {
    const job = { id: 7, source: 'plane', timezone: 'UTC', config: {} };
    expect(() => readerForJob(job, planeCredential, log)).toThrow(
      'import job 7 has no source project configured',
    );
  });

  it('builds a Linear reader for a team, one of its projects, or its issues with no project', () => {
    const forTeam = {
      id: 8,
      source: 'linear',
      timezone: 'UTC',
      config: { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'all', projectId: null },
    };
    const forProject = {
      id: 8,
      source: 'linear',
      timezone: 'UTC',
      config: { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'project', projectId: 'p-1' },
    };
    const forNoProject = {
      id: 8,
      source: 'linear',
      timezone: 'UTC',
      config: { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'none', projectId: null },
    };
    expect(readerForJob(forTeam, linearCredential, log)).toBeInstanceOf(LinearReader);
    expect(readerForJob(forProject, linearCredential, log)).toBeInstanceOf(LinearReader);
    expect(readerForJob(forNoProject, linearCredential, log)).toBeInstanceOf(LinearReader);
  });

  it.each([
    { teamKey: 'ATO', projectFilter: 'none', projectId: null },
    { teamKey: 'ATO', projectFilter: 'all', projectId: null },
    { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'project', projectId: null },
    { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'some', projectId: null },
    { teamId: 'team-1', teamKey: 'ATO' },
  ])('refuses a Linear job with no complete scope: %o', (config) => {
    const job = { id: 8, source: 'linear', timezone: 'UTC', config };
    expect(() => readerForJob(job, linearCredential, log)).toThrow(
      'import job 8 has no source project configured',
    );
  });

  it.each([
    ['a Plane-shaped credential', planeCredential],
    ['an empty apiKey', { apiKey: '' }],
    ['a non-string apiKey', { apiKey: 42 }],
  ])('refuses a Linear job whose credential is %s', (_name, credential) => {
    const job = {
      id: 8,
      source: 'linear',
      timezone: 'UTC',
      config: { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'none', projectId: null },
    };
    expect(() => readerForJob(job, credential as never, log)).toThrow(
      'import job 8 has a credential that is not a Linear API key',
    );
  });

  it('builds a Trello reader for a board', () => {
    const job = { id: 9, source: 'trello', timezone: 'UTC', config: trelloConfig };
    expect(readerForJob(job, trelloCredential, log)).toBeInstanceOf(TrelloReader);
  });

  it.each([
    { archivedCards: 'archive' },
    { boardId: 'board1' },
    { boardId: 'board1', archivedCards: 'keep' },
  ])('refuses a Trello job with no complete board config: %o', (config) => {
    const job = { id: 9, source: 'trello', timezone: 'UTC', config };
    expect(() => readerForJob(job, trelloCredential, log)).toThrow(
      'import job 9 has no source board configured',
    );
  });

  it.each([
    ['a Linear-shaped credential', linearCredential],
    ['an empty token', { apiKey: 'trellokey1', token: '' }],
    ['an extra field', { ...trelloCredential, baseUrl: 'https://trello.example.test' }],
  ])('refuses a Trello job whose credential is %s', (_name, credential) => {
    const job = { id: 9, source: 'trello', timezone: 'UTC', config: trelloConfig };
    expect(() => readerForJob(job, credential as never, log)).toThrow(
      'import job 9 has a credential that is not a Trello key and token',
    );
  });

  it.each(['jira', 'toString', ''])('refuses the unsupported source "%s"', (source) => {
    const job = { id: 7, source, timezone: 'UTC', config: { planeProjectId: 'project-1' } };
    expect(() => readerForJob(job, planeCredential, log)).toThrow(
      `import job 7 has unsupported source "${source}"`,
    );
  });
});

describe('registerImportSource', () => {
  it('adds a source that jobs of that name are read with', () => {
    const reader = {} as SourceReader;
    const seen: unknown[] = [];
    registerImportSource<{ token: string }, { boardKey: string }>('registered-test', {
      buildReader(credential, config, jobId, jobLog, timezone) {
        seen.push(credential, config, jobId, jobLog, timezone);
        return reader;
      },
      projectKey: (config) => config.boardKey ?? null,
    });
    const job = {
      id: 11,
      source: 'registered-test',
      timezone: 'Asia/Tokyo',
      config: { boardKey: 'KEY' },
    };

    expect(readerForJob(job, { token: 't' }, log)).toBe(reader);
    expect(seen).toEqual([{ token: 't' }, { boardKey: 'KEY' }, 11, log, 'Asia/Tokyo']);
    expect(sourceProjectKeyForJob(job)).toBe('KEY');
  });

  it('refuses a name that is already taken', () => {
    expect(() =>
      registerImportSource('trello', {
        buildReader: () => ({}) as SourceReader,
        projectKey: () => null,
      }),
    ).toThrow('import source "trello" is already registered');
  });
});

describe('sourceProjectKeyForJob', () => {
  it("returns a Plane job's project identifier", () => {
    const job = {
      id: 7,
      source: 'plane',
      timezone: 'UTC',
      config: { planeProjectId: 'p', planeProjectKey: 'ROOMS' },
    };
    expect(sourceProjectKeyForJob(job)).toBe('ROOMS');
  });

  it('returns null for a Plane job created before the Rewrite phase existed', () => {
    const job = { id: 7, source: 'plane', timezone: 'UTC', config: { planeProjectId: 'p' } };
    expect(sourceProjectKeyForJob(job)).toBeNull();
  });

  it("returns a Linear job's team key", () => {
    const job = {
      id: 8,
      source: 'linear',
      timezone: 'UTC',
      config: { teamId: 'team-1', teamKey: 'ATO', projectFilter: 'none', projectId: null },
    };
    expect(sourceProjectKeyForJob(job)).toBe('ATO');
  });

  it('returns null for a Trello job: a card has no key-style identifier', () => {
    expect(
      sourceProjectKeyForJob({ id: 9, source: 'trello', timezone: 'UTC', config: trelloConfig }),
    ).toBeNull();
  });
});

describe('sourceKeepsNumbersForJob', () => {
  it.each([
    ['all', true],
    ['project', false],
    ['none', false],
  ])('asks to keep the numbers for a Linear %s job: %p', (projectFilter, keeps) => {
    const job = {
      id: 8,
      source: 'linear',
      timezone: 'UTC',
      config: { teamId: 'team-1', teamKey: 'ATO', projectFilter, projectId: null },
    };
    expect(sourceKeepsNumbersForJob(job)).toBe(keeps);
  });

  it('never asks for Plane or Trello jobs', () => {
    expect(sourceKeepsNumbersForJob({ id: 7, source: 'plane', timezone: 'UTC', config: {} })).toBe(
      false,
    );
    expect(
      sourceKeepsNumbersForJob({ id: 9, source: 'trello', timezone: 'UTC', config: trelloConfig }),
    ).toBe(false);
  });
});
