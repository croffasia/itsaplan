'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import Modal from '@/components/common/overlay/Modal';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useAddMembers,
  useInvitesQuery,
  useMemberCandidatesQuery,
} from '@/services/members.service';
import { useTeamRoleOptionsQuery } from '@/services/roles.service';
import MemberAddTargets from './MemberAddTargets';
import MemberPicker from './MemberPicker';
import { OWNER_VALUE, chosenRole, ownerOffered } from '../../utils/addMemberRole';
import { optionKey, type MemberOption } from '../../utils/memberOption';

// The message for each refusal the API can answer with; any other error falls back
// to 'refused'.
type RefusalKey =
  'alreadyMember' | 'alreadyInTeam' | 'alreadyInvited' | 'domainNotAllowed' | 'refused';

const REFUSAL_KEY: Record<string, RefusalKey> = {
  ALREADY_PROJECT_MEMBER: 'alreadyMember',
  ALREADY_TEAM_MEMBER: 'alreadyInTeam',
  INVITE_ALREADY_PENDING: 'alreadyInvited',
  EMAIL_DOMAIN_NOT_ALLOWED: 'domainNotAllowed',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Adds people to the project. A member of the team joins straight away; anyone else
// is invited by email and joins the team along with the project. All carry the same
// role, so the dialog asks for who first and for the role second.
export default function MemberAddDialog({
  projectKey,
  teamId,
  teamName,
  canAdd,
  canInvite,
  canGrantOwner,
  canReadInvites,
  onClose,
}: {
  projectKey: string;
  teamId: number;
  teamName: string;
  canAdd: boolean;
  canInvite: boolean;
  // An owner bypasses the role matrix, so only a project owner or someone who runs
  // the team hands that rank out, whether by adding a member or by inviting one.
  canGrantOwner: boolean;
  // Reading the pending invites is a permission of its own: whoever may invite
  // without it goes without the "already invited" marker.
  canReadInvites: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('members.add');
  const tCommon = useTranslations('common');
  const [query, setQuery] = useState('');
  const [targets, setTargets] = useState<MemberOption[]>([]);
  const [roleValue, setRoleValue] = useState('');
  const candidatesQuery = useMemberCandidatesQuery(projectKey, canAdd);
  const rolesQuery = useTeamRoleOptionsQuery(teamId);
  const addMembers = useAddMembers(projectKey);
  const invitesQuery = useInvitesQuery(projectKey, canInvite && canReadInvites);

  const candidates = candidatesQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  // Start on the default role until another option is picked. Empty until
  // the roles load, so a submit before that cannot fall back to Owner.
  const defaultRoleId = roles.find((r) => r.isDefault)?.id ?? roles[0]?.id;
  const offerOwner = ownerOffered(canGrantOwner, targets);
  const role = chosenRole(roleValue, defaultRoleId, offerOwner);

  const typed = query.trim().toLowerCase();
  // An address nobody in the team carries is offered as an invite — unless the
  // project already invited it, which cannot be done a second time.
  const pendingEmails = (invitesQuery.data ?? [])
    .filter((one) => one.status === 'pending')
    .map((one) => one.email.toLowerCase());
  const typedIsNew =
    canInvite &&
    EMAIL_PATTERN.test(typed) &&
    !candidates.some((c) => c.email.toLowerCase() === typed);
  const invite = typedIsNew ? { email: typed, pending: pendingEmails.includes(typed) } : null;
  const busy = addMembers.isPending;
  const submitting = useRef(false);
  const onlyInvites = targets.length > 0 && targets.every((target) => target.kind === 'invite');

  function close() {
    if (busy || submitting.current) return;
    onClose();
  }

  function toggle(option: MemberOption) {
    const others = targets.filter((target) => optionKey(target) !== optionKey(option));
    setTargets(others.length < targets.length ? others : [...targets, option]);
  }

  function refusalText(target: MemberOption, error: unknown) {
    const code = error instanceof ApiError ? (error.code ?? '') : '';
    const email = target.kind === 'invite' ? target.email : target.candidate.email;
    return t(REFUSAL_KEY[code] ?? 'refused', { email });
  }

  function clearRefusals() {
    setTargets((current) => current.map((target) => ({ ...target, refusal: undefined })));
  }

  async function submit() {
    if (targets.length === 0 || !role || submitting.current) return;
    submitting.current = true;
    clearRefusals();
    try {
      const results = await addMembers.mutateAsync({
        targets: targets.map((target) =>
          target.kind === 'member' ? { userId: target.candidate.userId } : { email: target.email },
        ),
        ...(role === OWNER_VALUE
          ? { role: 'owner' as const }
          : { role: 'member' as const, roleId: Number(role) }),
      });
      const refused = targets.flatMap((target, i) => {
        const result = results[i];
        return result.status === 'rejected'
          ? [{ ...target, refusal: refusalText(target, result.reason) }]
          : [];
      });
      if (refused.length === 0) onClose();
      else setTargets(refused);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Modal
      title={t('title')}
      onClose={close}
      hideClose={busy}
      wide
      className="top-[7.5vh] translate-y-0"
    >
      <div className="space-y-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{t('personLabel')}</p>
            <MemberPicker
              candidates={candidates}
              value={targets}
              onToggle={(option) => {
                toggle(option);
                if (option.kind === 'invite') setQuery('');
              }}
              query={query}
              onQueryChange={setQuery}
              invite={invite}
              canAdd={canAdd}
              canInvite={canInvite}
              ownerPicked={role === OWNER_VALUE}
              disabled={busy}
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{t('roleLabel')}</p>
            <Select
              value={role}
              onValueChange={(value) => {
                setRoleValue(value);
                clearRefusals();
              }}
              disabled={busy}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t('rolePlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={String(r.id)}>
                    {r.name}
                  </SelectItem>
                ))}
                {offerOwner && <SelectItem value={OWNER_VALUE}>{tCommon('owner')}</SelectItem>}
              </SelectContent>
            </Select>
          </div>
        </div>

        {targets.length > 0 && (
          <MemberAddTargets
            targets={targets}
            teamName={teamName}
            disabled={busy}
            onRemove={toggle}
          />
        )}

        <div className="flex justify-end border-t pt-5">
          <Button disabled={targets.length === 0 || !role || busy} onClick={submit}>
            {onlyInvites ? t('sendInvite', { count: targets.length }) : t('submit')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
