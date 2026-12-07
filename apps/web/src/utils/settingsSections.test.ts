import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Bot } from 'lucide-react';
import {
  aiTeamEntries,
  workSectionsAfter,
  type SettingsSection,
  type WorkAnchor,
} from './settingsSections';

const section = (slug: string, menu?: string): SettingsSection => ({
  slug,
  icon: Bot,
  resource: 'ai_agents',
  group: 'ai-team',
  menu,
});

describe('aiTeamEntries', () => {
  it('folds the sections of one menu into one entry, where the first of them is', () => {
    const entries = aiTeamEntries([
      section('schedules'),
      section('flows', 'flows'),
      section('reports'),
      section('flow-runs', 'flows'),
    ]);
    assert.deepEqual(
      entries.map((entry) =>
        'section' in entry
          ? entry.section.slug
          : `${entry.menu}: ${entry.sections.map((s) => s.slug).join(', ')}`,
      ),
      ['schedules', 'flows: flows, flow-runs', 'reports'],
    );
  });
});

describe('workSectionsAfter', () => {
  it('lists a work section after the entry it names, after the inbox when it names none', () => {
    const work = (slug: string, after?: WorkAnchor): SettingsSection => ({
      slug,
      icon: Bot,
      resource: 'work_items',
      group: 'work',
      after,
    });
    const sections = [work('requests'), work('reports', 'dashboards'), work('review', 'inbox')];
    const slugs = (anchor: WorkAnchor) => workSectionsAfter(sections, anchor).map((s) => s.slug);
    assert.deepEqual(slugs('inbox'), ['requests', 'review']);
    assert.deepEqual(slugs('dashboards'), ['reports']);
    assert.deepEqual(slugs('notes'), []);
  });
});
