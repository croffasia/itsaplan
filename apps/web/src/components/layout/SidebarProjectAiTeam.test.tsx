import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { Clock } from 'lucide-react';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import * as auth from '@/lib/auth-client';
import * as navGroups from '@/hooks/useSettingsNavGroups';
import * as apiDocs from '@/services/apiDocs.service';
import { ProjectAccessCtx } from '@/context/shellContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { SettingsSection } from '@/utils/settingsSections';
import { SidebarProvider } from '@/components/ui/sidebar';
import nav from '../../../messages/en/nav.json';
import sections from '../../../messages/en/sections.json';
import common from '../../../messages/en/common.json';

// A section is listed by the action it names to be viewed, as the settings menu and the work
// group list theirs, not by read alone. The command palette lists the same sections.

type SessionSnapshot = ReturnType<typeof auth.useSession>;
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn(
    target: object,
    method: string,
  ): {
    mockImplementation(implementation: () => unknown): { mockRestore(): void };
  };
};

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'MouseEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'matchMedia',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

// Read to view, edit to view the second: no AI Team section names a view action yet.
const aiTeamSections: SettingsSection[] = [
  { slug: 'workflows', icon: Clock, resource: 'ai_agents', group: 'ai-team' },
  { slug: 'schedules', icon: Clock, resource: 'ai_agents', viewAction: 'edit', group: 'ai-team' },
];

let dom: JSDOM;
let root: Root;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let restoreSpies: () => void;

beforeEach(async () => {
  descriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  const matchMedia = () =>
    ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
  Object.defineProperty(dom.window, 'matchMedia', { configurable: true, value: matchMedia });
  Object.defineProperties(globalThis, {
    matchMedia: { configurable: true, value: matchMedia },
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: dom.window.requestAnimationFrame.bind(dom.window),
    },
    cancelAnimationFrame: {
      configurable: true,
      value: dom.window.cancelAnimationFrame.bind(dom.window),
    },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const session = spyOn(auth, 'useSession').mockImplementation(
    () => ({ data: { user: { id: 'viewer' } } }) as SessionSnapshot,
  );
  const listed = spyOn(navGroups, 'useAiTeamSections').mockImplementation(() => aiTeamSections);
  const settings = spyOn(navGroups, 'useSettingsNavGroups').mockImplementation(() => ({
    groups: [],
    firstHref: null,
  }));
  const docs = spyOn(apiDocs, 'useApiDocsVisibilityQuery').mockImplementation(() => ({}));
  restoreSpies = () => {
    session.mockRestore();
    listed.mockRestore();
    settings.mockRestore();
    docs.mockRestore();
  };
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  restoreSpies();
  dom.window.close();
  // React work a frame queued before the window closed still reads `window`.
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderInProject(agents: { read: boolean; edit: boolean }, node: ReactNode) {
  const access = {
    viewer: { role: 'member', via: 'member' },
    permissions: { ai_agents: { ...agents, create: false, delete: false } },
  } as unknown as Pick<ProjectDetail, 'viewer' | 'permissions'>;
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ nav, sections, common }} timeZone="UTC">
        <PathParamsContext.Provider
          value={{ workspaceSlug: 'acme', teamRef: 'eng', projectKey: 'RUN' }}
        >
          <PathnameContext.Provider value="/acme/eng/RUN">
            <ProjectAccessCtx.Provider value={access}>
              <AppRouterContext.Provider value={{ push() {} } as never}>
                {node}
              </AppRouterContext.Provider>
            </ProjectAccessCtx.Provider>
          </PathnameContext.Provider>
        </PathParamsContext.Provider>
      </NextIntlClientProvider>,
    ),
  );
}

async function renderGroup(agents: { read: boolean; edit: boolean }) {
  const { default: SidebarProjectAiTeam } = await import('./SidebarProjectAiTeam');
  await renderInProject(
    agents,
    <SidebarProvider>
      <SidebarProjectAiTeam projectKey="eng.RUN" />
    </SidebarProvider>,
  );
}

function links(): string[] {
  return [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
}

it('leaves out a section whose view action the viewer lacks', async () => {
  await renderGroup({ read: true, edit: false });

  assert.ok(
    links().some((href) => href.endsWith('/agents/workflows')),
    links().join(' '),
  );
  assert.ok(!links().some((href) => href.endsWith('/agents/schedules')), links().join(' '));
});

it('lists a section whose view action the viewer has', async () => {
  await renderGroup({ read: true, edit: true });

  assert.ok(
    links().some((href) => href.endsWith('/agents/schedules')),
    links().join(' '),
  );
});

it('leaves the same section out of the command palette', async () => {
  const { useNavigationCommands } = await import('@/hooks/useNavigationCommands');
  let ids: string[] = [];
  function Palette() {
    ids = useNavigationCommands('eng.RUN')?.items.map((item) => item.id) ?? [];
    return null;
  }
  await renderInProject({ read: true, edit: false }, <Palette />);

  assert.ok(ids.includes('nav.ai-team.workflows'), ids.join(' '));
  assert.ok(!ids.includes('nav.ai-team.schedules'), ids.join(' '));
});
