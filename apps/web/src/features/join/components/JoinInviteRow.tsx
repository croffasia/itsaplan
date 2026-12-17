'use client';

import { useTranslations } from 'next-intl';
import type { ReceivedInvite } from '@/lib/api/endpoints/invites';
import { Checkbox } from '@/components/ui/checkbox';

// An invitation under its workspace: the project it opens, or the team when it names none.
export default function JoinInviteRow({
  invite,
  checked,
  disabled,
  onCheckedChange,
}: {
  invite: ReceivedInvite;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const t = useTranslations('invite.start');
  const name = invite.projectName ?? invite.teamName;
  let meta: string | null = null;
  if (invite.projectName && invite.invitedByName) {
    meta = t('inviteTeamFrom', { team: invite.teamName, name: invite.invitedByName });
  } else if (invite.projectName) {
    meta = invite.teamName;
  } else if (invite.invitedByName) {
    meta = t('inviteFrom', { name: invite.invitedByName });
  }

  return (
    <label className="-mx-2 flex h-10 cursor-pointer items-center gap-2.5 rounded-md ps-[3.25rem] pe-2 hover:bg-accent/40">
      <Checkbox
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        aria-label={t('acceptInvite', { name })}
      />
      {invite.projectKey && (
        <span
          dir="ltr"
          className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] font-medium tracking-wide text-muted-foreground"
        >
          {invite.projectKey}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">
        {name}
        {meta && <span className="text-[13px] text-muted-foreground"> · {meta}</span>}
      </span>
    </label>
  );
}
