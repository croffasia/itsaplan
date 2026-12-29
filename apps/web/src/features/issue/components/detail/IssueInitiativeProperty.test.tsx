import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import type { IssuePropertyRowsInput } from '@/hooks/useIssuePropertyRows';
import { ProjectAccessCtx } from '@/context/shellContext';
import common from '../../../../../messages/en/common.json';
import discussions from '../../../../../messages/en/discussions.json';
import initiatives from '../../../../../messages/en/initiatives.json';
import issue from '../../../../../messages/en/issue.json';
import IssueInitiativeProperty from '@/components/common/issue-properties/IssueInitiativeProperty';
import IssuePanelProperties from './IssuePanelProperties';
import IssueProperties from './IssueProperties';

function render(
  panel: boolean,
  {
    read = true,
    readOnly = false,
    linked = true,
    enabled = true,
    direct = false,
    cycle = false,
  } = {},
) {
  const props: IssuePropertyRowsInput = {
    project: {
      project: {
        workspaceSlug: 'acme',
        ref: 'ops.MKT',
        initiativesEnabled: enabled,
        cyclesEnabled: cycle,
        pointsEstimateEnabled: false,
        timeEstimateEnabled: false,
        timeLoggingEnabled: false,
      } as ProjectScaffold['project'],
      viewer: { role: 'member', via: 'member', teamRole: null },
      permissions: (read
        ? { initiatives: { read: true }, cycles: { read: true } }
        : {}) as ProjectScaffold['permissions'],
      columns: [],
      labels: [],
      assignees: [],
      issueTypes: [],
      labelGroups: [],
      customFields: [],
      issueTemplates: [],
      sharingEnabled: false,
    },
    issue: {
      id: 3,
      initiative: linked ? { id: 17, title: 'Mobile launch', status: 'active' } : null,
      cycle: cycle ? { id: 9, name: 'Sprint 12', status: 'active' } : null,
    } as IssuePropertyRowsInput['issue'],
    fieldDefs: [],
    readOnly,
    onPatch: () => {},
    onSetField: () => {},
    onToggleLabel: () => {},
  };
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale="en"
        messages={{ common, discussions, initiatives, issue }}
        timeZone="UTC"
      >
        <ProjectAccessCtx.Provider
          value={{ ...props.project, viewer: { ...props.project.viewer, role: 'owner' } }}
        >
          {direct ? (
            <IssueInitiativeProperty
              project={props.project}
              value={null}
              onChange={() => {}}
              readOnly
              defaultOpen={false}
            />
          ) : panel ? (
            <IssuePanelProperties {...props} />
          ) : (
            <IssueProperties
              {...props}
              open
              onToggle={() => {}}
              groupsOpen={{ isOpen: () => true, toggle: () => {} }}
            />
          )}
        </ProjectAccessCtx.Provider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return JSDOM.fragment(html);
}

it('renders an inactive, named pill for an empty read-only value', () => {
  const root = render(false, { direct: true });
  const pill = root.querySelector('[data-pill]');
  assert.equal(pill?.textContent, initiatives.select.label);
  assert.ok(pill?.classList.contains('text-muted-foreground'));
  assert.equal(root.querySelector('a'), null);
});

for (const panel of [true, false]) {
  describe(panel ? 'issue panel' : 'issue page', () => {
    it('opens the linked initiative separately from the assignment picker', () => {
      const root = render(panel);
      const link = root.querySelector('a');
      assert.ok(link);
      assert.equal(link.getAttribute('href'), '/acme/ops/MKT/initiatives/17');
      assert.equal(link.getAttribute('aria-label'), discussions.open.initiative);
      assert.equal(link.closest('button'), null);
      const picker = [...root.querySelectorAll('button')].find(
        (b) => b.textContent === 'Mobile launch',
      );
      assert.ok(picker && !link.contains(picker));
    });

    it('opens the cycle beside its picker for those who read cycles', () => {
      for (const readOnly of [true, false]) {
        const root = render(panel, { cycle: true, linked: false, readOnly });
        const link = root.querySelector('a');
        assert.equal(link?.getAttribute('href'), '/acme/ops/MKT/cycles/9');
        assert.equal(link?.getAttribute('aria-label'), issue.cycleSelect.open);
        const denied = render(panel, { cycle: true, linked: false, read: false, readOnly });
        assert.ok(denied.textContent?.includes('Sprint 12'));
        assert.equal(denied.querySelector('a'), null);
      }
    });

    it('allows initiative readers without issue edit access to open it', () => {
      assert.ok(render(panel, { readOnly: true }).querySelector('a'));
    });

    it('checks the issue project even when the surrounding project grants access', () => {
      for (const readOnly of [true, false]) {
        const root = render(panel, { read: false, readOnly });
        assert.ok(root.textContent?.includes('Mobile launch'));
        assert.equal(root.querySelector('a'), null);
      }
      assert.equal(render(panel, { linked: false }).querySelector('a'), null);
      assert.equal(render(panel, { enabled: false }).querySelector('a'), null);
    });
  });
}
