import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_LOCALE } from '@/i18n/locales';
import { setDisplayLocale } from './dates';
import type { ProjectFeatureSet } from './projectFeatures';
import {
  defaultViewSettings,
  isFieldEnabled,
  normalizeSavedDisplay,
  normalizeViewSettings,
  offeredDisplayProperties,
  restoreHiddenSections,
  withoutHiddenSections,
  withoutSourceGrouping,
  type PropertyKey,
  type ViewSettings,
} from './viewSettings';

const features = (overrides: Partial<ProjectFeatureSet> = {}): ProjectFeatureSet => ({
  initiatives: true,
  cycles: true,
  dashboards: true,
  documents: true,
  notes: true,
  subtasks: true,
  checklists: true,
  issueStats: true,
  pointsEstimate: true,
  timeEstimate: true,
  timeLogging: false,
  projects: false,
  ...overrides,
});

describe('normalizeSavedDisplay', () => {
  it('falls back to the kanban defaults for a display that is not an object', () => {
    for (const blob of [null, undefined, 'kanban', 42, []]) {
      assert.deepEqual(normalizeSavedDisplay(blob), {
        layout: 'kanban',
        ...defaultViewSettings('kanban'),
      });
    }
  });

  it('falls back to kanban for an unknown layout', () => {
    assert.equal(normalizeSavedDisplay({ layout: 'board' }).layout, 'kanban');
  });

  it('keeps a known layout and its valid settings', () => {
    const display = normalizeSavedDisplay({ layout: 'table', showEmptyGroups: false });
    assert.equal(display.layout, 'table');
    assert.equal(display.showEmptyGroups, false);
  });

  it('shows image previews only when explicitly enabled on cards or table rows', () => {
    for (const layout of ['kanban', 'table']) {
      assert.equal(normalizeSavedDisplay({ layout }).showImagePreviews, false);
      assert.equal(
        normalizeSavedDisplay({ layout, showImagePreviews: 'true' }).showImagePreviews,
        false,
      );
      assert.equal(
        normalizeSavedDisplay({ layout, showImagePreviews: true }).showImagePreviews,
        true,
      );
    }
    for (const layout of ['calendar', 'timeline']) {
      assert.equal(
        normalizeSavedDisplay({ layout, showImagePreviews: true }).showImagePreviews,
        false,
      );
    }
  });

  it('keeps a grouping by source', () => {
    const display = normalizeSavedDisplay({
      layout: 'kanban',
      group: 'source',
      subgroup: 'assignee',
    });
    assert.equal(display.group, 'source');
  });

  it('forces a non-boolean flag to its default', () => {
    assert.equal(
      normalizeSavedDisplay({ layout: 'kanban', showEmptyGroups: 'yes' }).showEmptyGroups,
      defaultViewSettings('kanban').showEmptyGroups,
    );
  });

  it('keeps the sub-groups together unless the display sets them apart', () => {
    assert.equal(normalizeSavedDisplay({ layout: 'table' }).separateGroups, false);
    assert.equal(
      normalizeSavedDisplay({ layout: 'table', separateGroups: true }).separateGroups,
      true,
    );
  });

  it('opens issues by the account preference unless the display picks a mode', () => {
    for (const issueOpenMode of ['panel', 'dialog', 'page']) {
      const display = normalizeSavedDisplay({ layout: 'table', issueOpenMode });
      assert.equal(display.issueOpenMode, issueOpenMode);
    }
    assert.equal(normalizeSavedDisplay({ layout: 'table' }).issueOpenMode, 'account');
    assert.equal(normalizeSavedDisplay({ issueOpenMode: 'popup' }).issueOpenMode, 'account');
  });

  it('lists only the open subtasks unless a display keeps All', () => {
    for (const layout of ['kanban', 'table', 'timeline']) {
      assert.equal(normalizeSavedDisplay({ layout }).subtaskFilter, 'open');
      assert.equal(normalizeSavedDisplay({ layout, subtaskFilter: 'done' }).subtaskFilter, 'open');
      assert.equal(normalizeSavedDisplay({ layout, subtaskFilter: 'all' }).subtaskFilter, 'all');
      assert.equal(
        normalizeSavedDisplay({ layout, subtaskFilter: 'parentStatus' }).subtaskFilter,
        'parentStatus',
      );
    }
  });
});

describe('defaultViewSettings', () => {
  it('starts the week on Monday, and on Saturday in Persian', () => {
    assert.equal(defaultViewSettings('calendar').weekStart, 1);
    setDisplayLocale('fa');
    try {
      assert.equal(defaultViewSettings('calendar').weekStart, 6);
    } finally {
      setDisplayLocale(DEFAULT_LOCALE);
    }
  });

  it('leaves loggedTime off by default in every board view', () => {
    for (const view of ['kanban', 'table', 'timeline'] as const) {
      assert.equal(defaultViewSettings(view).properties.includes('loggedTime'), false);
    }
  });
});

describe('loggedTime normalization', () => {
  it('keeps loggedTime and the chosen order in a saved display', () => {
    const properties = ['priority', 'loggedTime', 'estimateTime', 'dueDate'];
    const display = normalizeSavedDisplay({ layout: 'table', properties });
    assert.equal(display.layout, 'table');
    assert.deepEqual(display.properties, properties);
  });

  it('keeps loggedTime and the chosen order in per-view settings', () => {
    const properties: PropertyKey[] = ['loggedTime', 'priority', 'dueDate'];
    const settings = normalizeViewSettings({ properties }, 'table');
    assert.deepEqual(settings.properties, properties);
  });
});

describe('loggedTime feature gating', () => {
  it('is enabled only while time logging is on', () => {
    assert.equal(isFieldEnabled('loggedTime', features({ timeLogging: true })), true);
    assert.equal(isFieldEnabled('loggedTime', features()), false);
  });

  it('is offered next to estimateTime only while time logging is on', () => {
    const offered = offeredDisplayProperties(features({ timeLogging: true }));
    assert.equal(offered.includes('loggedTime'), true);
    assert.equal(offered.indexOf('loggedTime'), offered.indexOf('estimateTime') + 1);
    assert.equal(offeredDisplayProperties(features()).includes('loggedTime'), false);
  });

  it('is hidden while time logging is off and restored at its saved index', () => {
    const stored: ViewSettings = {
      ...defaultViewSettings('table'),
      properties: ['priority', 'loggedTime', 'dueDate'],
    };
    const off = features();
    const on = features({ timeLogging: true });

    assert.deepEqual(withoutHiddenSections(stored, on).properties, stored.properties);

    const hidden = withoutHiddenSections(stored, off);
    assert.deepEqual(hidden.properties, ['priority', 'dueDate']);

    // An edit made while hidden, such as adding a column, carries through.
    const edited: ViewSettings = {
      ...hidden,
      properties: [...hidden.properties, 'assignee'],
    };
    assert.deepEqual(restoreHiddenSections(edited, stored, off).properties, [
      'priority',
      'loggedTime',
      'dueDate',
      'assignee',
    ]);
  });
});

describe('withoutSourceGrouping', () => {
  it('groups by state and drops a source sub-grouping', () => {
    const table = defaultViewSettings('table');
    assert.deepEqual(withoutSourceGrouping({ ...table, group: 'source', subgroup: 'status' }), {
      ...table,
      group: 'status',
      subgroup: 'none',
    });
    assert.deepEqual(withoutSourceGrouping({ ...table, group: 'assignee', subgroup: 'source' }), {
      ...table,
      group: 'assignee',
      subgroup: 'none',
    });
    const byPriority = { ...table, group: 'assignee' as const, subgroup: 'priority' as const };
    assert.deepEqual(withoutSourceGrouping(byPriority), byPriority);
  });
});

describe('statusOrder', () => {
  it('defaults to an empty array and keeps valid positive integer ids without duplicates', () => {
    assert.deepEqual(defaultViewSettings('kanban').statusOrder, []);
    assert.deepEqual(normalizeSavedDisplay({ layout: 'kanban' }).statusOrder, []);
    assert.deepEqual(
      normalizeSavedDisplay({ layout: 'table', statusOrder: [5, 2, 5, 1] }).statusOrder,
      [5, 2, 1],
    );
  });

  it('drops invalid entries and falls back to empty when not an array', () => {
    assert.deepEqual(
      normalizeViewSettings(
        { statusOrder: ['5', 0, -1, 1.5, null, Number.NaN, 3, 2] as unknown as number[] },
        'kanban',
      ).statusOrder,
      [3, 2],
    );
    for (const invalid of [null, '3,2', 42, {}]) {
      assert.deepEqual(
        normalizeViewSettings({ statusOrder: invalid as unknown as number[] }, 'kanban')
          .statusOrder,
        [],
      );
    }
  });

  it('survives the hidden-section and source-grouping round trips', () => {
    const stored: ViewSettings = {
      ...defaultViewSettings('table'),
      group: 'cycle',
      statusOrder: [4, 2, 1],
    };
    const off = features({ cycles: false });
    const hidden = withoutHiddenSections(stored, off);
    assert.deepEqual(hidden.statusOrder, [4, 2, 1]);
    assert.deepEqual(restoreHiddenSections(hidden, stored, off).statusOrder, [4, 2, 1]);

    const edited = { ...hidden, statusOrder: [2, 4, 1] };
    assert.deepEqual(restoreHiddenSections(edited, stored, off).statusOrder, [2, 4, 1]);

    const publicSettings = withoutSourceGrouping({ ...stored, group: 'source' });
    assert.deepEqual(publicSettings.statusOrder, [4, 2, 1]);
  });
});
