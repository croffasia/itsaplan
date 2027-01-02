import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ProjectAccessCtx, ShellCtx, type ShellContext } from '@/context/shellContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useNavigationCommands } from './useNavigationCommands';

type SessionSnapshot = ReturnType<(typeof import('@/lib/auth-client'))['useSession']>;
// Loading the test helper without Bun's globals preserves the web app's fetch type.
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (
    target: object,
    method: string,
  ) => {
    mockImplementation: (implementation: () => SessionSnapshot) => { mockRestore: () => void };
  };
};

let restoreSession: () => void;

beforeEach(async () => {
  const auth = await import('@/lib/auth-client');
  const sessionSpy = spyOn(auth, 'useSession').mockImplementation(
    () => ({ data: null, isPending: false, error: null, refetch: async () => {} }) as never,
  );
  restoreSession = () => sessionSpy.mockRestore();
});

afterEach(() => restoreSession());

function Ids() {
  const section = useNavigationCommands('ops.SUP');
  return <>{section?.items.map((item) => item.id).join(' ')}</>;
}

// The ids of the palette's destinations for a member with these grants in a project with
// cycles and notes on.
function destinations(permissions: Record<string, Record<string, boolean>>): string[] {
  const project = {
    project: { id: 1, ref: 'ops.SUP', name: 'Support', cyclesEnabled: true, notesEnabled: true },
    viewer: { role: 'member', teamRole: null, via: 'member' },
    permissions,
  } as unknown as ProjectDetail;
  const shell = { project } as unknown as ShellContext;
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  const html = renderToStaticMarkup(
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value="/acme/ops/SUP">
        <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
          <QueryClientProvider client={new QueryClient()}>
            <NextIntlClientProvider
              locale="en"
              timeZone="UTC"
              messages={{}}
              onError={() => {}}
              getMessageFallback={({ key }) => key}
            >
              <ShellCtx.Provider value={shell}>
                <ProjectAccessCtx.Provider value={project}>
                  <Ids />
                </ProjectAccessCtx.Provider>
              </ShellCtx.Provider>
            </NextIntlClientProvider>
          </QueryClientProvider>
        </PathParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
  return html.split(' ');
}

describe('useNavigationCommands', () => {
  it('offers the cycles, notes and public links the project panel lists', () => {
    const ids = destinations({ cycles: { read: true }, note_boards: { read: true } });
    for (const id of ['nav.cycles', 'nav.notes', 'nav.public']) assert.ok(ids.includes(id), id);
  });

  it('leaves out what the member may not read', () => {
    const ids = destinations({});
    for (const id of ['nav.cycles', 'nav.notes', 'nav.members']) assert.ok(!ids.includes(id), id);
  });

  it('offers members only to whoever may read them', () => {
    assert.ok(destinations({ members_manage: { read: true } }).includes('nav.members'));
  });
});
