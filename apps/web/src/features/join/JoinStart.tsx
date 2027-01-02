'use client';

import { useState } from 'react';
import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { BrandMark } from '@/cloud';
import { useSession } from '@/lib/auth-client';
import { ApiError } from '@/lib/api/core/client';
import type { JoinableWorkspace } from '@/lib/api/endpoints/joinRequests';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useReceivedInvitesQuery } from '@/services/invites.service';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { Button } from '@/components/ui/button';
import SearchInput from '@/components/common/SearchInput';
import StartEmpty from '@/components/layout/StartEmpty';
import JoinAccountRow from './components/JoinAccountRow';
import JoinStartList from './components/JoinStartList';
import { useJoinStartContinue, useJoinableWorkspacesQuery } from './services/join.service';
import { groupInvites } from './utils/groupInvites';

const INVITES = { page: 1, pageSize: 100 };

// The start screen of an account in no team: its invitations to accept and the workspaces it may
// ask to join, ticked and sent with one Continue. An answered request opens the app on its own.
export default function JoinStart() {
  const t = useTranslations('invite.start');
  const tShell = useTranslations('shell');
  useDocumentTitle(t('title'));
  const session = useSession();
  const user = session.data?.user;
  const verified = user?.emailVerified === true;
  const invites = useReceivedInvitesQuery(user, INVITES);
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const joinable = useJoinableWorkspacesQuery(term, verified);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [asked, setAsked] = useState<Map<number, JoinableWorkspace>>(new Map());
  const proceed = useJoinStartContinue();
  useLiveRefresh({
    scope: revScope.joinRequests,
    targets: [qk.teams, qk.projects, qk.workspaces, qk.joinableWorkspaces],
  });

  if (session.isPending || (verified && invites.isPending) || joinable.isPending) {
    return (
      <p role="status" className="p-6 text-sm text-muted-foreground">
        {t('loading')}
      </p>
    );
  }
  if (!user) return null;

  const groups = groupInvites(invites.data?.items ?? []);
  const found = joinable.data ?? { items: [], total: 0 };
  // A refusal, such as an address that must be confirmed first, answers the same on every retry
  // while the account stays as it is, so its reason is shown in place of a retry.
  const refusal =
    joinable.error instanceof ApiError && joinable.error.status === 403
      ? joinable.error.message
      : null;
  const failed = invites.isError || (joinable.isError && refusal === null);
  if (!failed && refusal === null && groups.length === 0 && found.total === 0) {
    return (
      <StartEmpty
        icon={<Users />}
        title={tShell('noTeamsTitle')}
        hint={tShell('noTeamsMemberHint')}
      />
    );
  }

  const listed = new Set(found.items.map((workspace) => workspace.id));
  const workspaces = [...[...asked.values()].filter((one) => !listed.has(one.id)), ...found.items];
  const tokens = groups.flatMap((group) =>
    group.invites.filter((invite) => !skipped.has(invite.token)).map((invite) => invite.token),
  );

  function toggleInvite(token: string, checked: boolean) {
    const next = new Set(skipped);
    if (checked) next.delete(token);
    else next.add(token);
    setSkipped(next);
  }

  function toggleWorkspace(workspace: JoinableWorkspace, checked: boolean) {
    const next = new Map(asked);
    if (checked) next.set(workspace.id, workspace);
    else next.delete(workspace.id);
    setAsked(next);
  }

  function submit() {
    proceed.mutate(
      { tokens, workspaceIds: [...asked.keys()] },
      { onSuccess: () => setAsked(new Map()) },
    );
  }

  return (
    <main className="relative">
      <header className="absolute start-4 top-3">
        <BrandMark className="size-8" />
      </header>
      <div className="flex min-h-svh items-center justify-center px-6 py-20">
        <div className="flex w-full max-w-[520px] flex-col">
          <h1 className="text-xl font-semibold">{t('title')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t('description')}</p>
          {(search !== '' || found.total > found.items.length) && (
            <SearchInput
              className="mt-6"
              value={search}
              onChange={setSearch}
              placeholder={t('search')}
            />
          )}
          <JoinStartList
            groups={groups}
            skipped={skipped}
            onToggleInvite={toggleInvite}
            workspaces={workspaces}
            asked={asked}
            onToggleWorkspace={toggleWorkspace}
            busy={proceed.isPending}
          />
          {term !== '' && found.items.length === 0 && (
            <p className="mt-3 text-sm text-muted-foreground">{t('noMatches')}</p>
          )}
          {!verified && <p className="mt-3 text-[13px] text-muted-foreground">{t('unverified')}</p>}
          {refusal && <p className="mt-3 text-sm text-muted-foreground">{refusal}</p>}
          {failed && (
            <div role="alert" className="mt-3 flex items-center gap-2">
              <p className="text-sm text-destructive">{t('loadFailed')}</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void Promise.all([invites.refetch(), joinable.refetch()])}
              >
                {t('retry')}
              </Button>
            </div>
          )}
          {tokens.length + asked.size > 0 && (
            <Button className="mt-4 self-start" disabled={proceed.isPending} onClick={submit}>
              {t('continue')}
            </Button>
          )}
          <JoinAccountRow
            name={user.name}
            email={user.email}
            image={(user as { image?: string | null }).image ?? null}
          />
        </div>
      </div>
    </main>
  );
}
