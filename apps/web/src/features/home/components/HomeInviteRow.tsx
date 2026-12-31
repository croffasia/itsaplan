import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { ReceivedInvite } from '@/lib/api/endpoints/invites';
import { homePath, projectPath, projectRefOf } from '@/utils/paths';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { useAcceptReceivedInvite, useDeclineReceivedInvite } from '@/services/invites.service';
import HomeScopePath from '@/components/common/home-scope/HomeScopePath';
import TeamMark from '@/components/common/TeamMark';
import { Button } from '@/components/ui/button';

const EXPIRY_SHOWN_MS = 3 * 24 * 60 * 60 * 1000;

// An invitation into a project or a team, answered in place.
export default function HomeInviteRow({ invite }: { invite: ReceivedInvite }) {
  const t = useTranslations('home.invites');
  const tRole = useTranslations('teams.manage.roles');
  const relative = useRelativeTime();
  const router = useRouter();
  const accept = useAcceptReceivedInvite();
  const decline = useDeclineReceivedInvite();
  const busy = accept.isPending || decline.isPending;

  const name = invite.projectName ?? invite.teamName;
  const place = [invite.workspaceName, invite.projectName && invite.teamName].filter(
    (one): one is string => !!one,
  );
  const projectRole =
    invite.role === 'owner' ? tRole('owner') : (invite.roleName ?? tRole('member'));
  const role = invite.projectName ? projectRole : tRole(invite.teamRole);
  const expiring =
    invite.expiresAt != null && new Date(invite.expiresAt).getTime() - Date.now() < EXPIRY_SHOWN_MS;
  const meta = [
    invite.invitedByName
      ? t('invitedBy', { name: invite.invitedByName, role })
      : t('invitedAs', { role }),
    relative(invite.createdAt),
    expiring && t('expires', { when: relative(invite.expiresAt!) }),
  ].filter(Boolean);

  const onAccept = () =>
    accept.mutate(invite.token, {
      onSuccess: ({ teamRef, workspaceSlug, projectKey }) => {
        const href = projectKey
          ? projectPath(workspaceSlug, projectRefOf(teamRef, projectKey))
          : homePath(workspaceSlug);
        toast.success(t('joined', { name }), {
          action: { label: t('open'), onClick: () => router.push(href) },
        });
      },
    });

  return (
    <li className="flex items-center gap-3 rounded-lg px-3 py-2.5">
      {invite.projectKey ? (
        <span
          dir="ltr"
          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-[10px] font-medium tracking-wider uppercase"
        >
          {invite.projectKey}
        </span>
      ) : (
        <TeamMark name={invite.teamName} image={invite.teamImage} className="size-8 text-[11px]" />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {place.length > 0 && <HomeScopePath names={place} />}
        <span dir="auto" className="truncate text-sm font-medium">
          {name}
        </span>
        <span className="truncate text-xs text-muted-foreground">{meta.join(' · ')}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => decline.mutate(invite.token)}
        >
          {decline.isPending ? t('declining') : t('decline')}
        </Button>
        <Button size="sm" disabled={busy} onClick={onAccept}>
          {accept.isPending ? t('accepting') : t('accept')}
        </Button>
      </div>
    </li>
  );
}
