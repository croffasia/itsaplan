'use client';

import { useState } from 'react';
import { Check, ChevronDown, Mail } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { MemberCandidate } from '@/lib/api/endpoints/members';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { optionKey, optionLabel, type MemberOption } from '../../utils/memberOption';
import MemberAgentBadge from './MemberAgentBadge';

// Who to add: the picked people on the field, and a search over the team members the
// project does not have yet in the list it opens, plus an invite row for a typed
// address none of them carries.
export default function MemberPicker({
  candidates,
  value,
  onToggle,
  query,
  onQueryChange,
  invite,
  canAdd,
  canInvite,
  ownerPicked,
  disabled,
}: {
  candidates: MemberCandidate[];
  value: MemberOption[];
  onToggle: (option: MemberOption) => void;
  query: string;
  onQueryChange: (value: string) => void;
  // The typed address when it names nobody in the team, otherwise null. `pending`
  // means the project already invited it, so it is listed rather than offered.
  invite: { email: string; pending: boolean } | null;
  canAdd: boolean;
  canInvite: boolean;
  // An agent cannot be an owner, so it is then listed but not offered.
  ownerPicked: boolean;
  disabled: boolean;
}) {
  const t = useTranslations('members.add');
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  if (disabled && open) setOpen(false);
  const picked = value.map(optionKey);

  return (
    <Popover open={open} onOpenChange={(next) => !disabled && setOpen(next)}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-9 w-full justify-between rounded-full border-input bg-input/20 px-3 font-normal hover:bg-input/50 dark:bg-input/30 dark:hover:bg-input/50"
        >
          <span className={value.length > 0 ? 'truncate' : 'truncate text-muted-foreground'}>
            {value.length > 0
              ? format.list(value.map(optionLabel), { style: 'narrow' })
              : t('pickPlaceholder')}
          </span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="flex max-h-(--radix-popover-content-available-height) w-(--radix-popover-trigger-width) flex-col p-0"
        align="start"
      >
        <Command>
          <CommandInput
            placeholder={canInvite ? t('searchPlaceholder') : t('searchTeamPlaceholder')}
            value={query}
            onValueChange={onQueryChange}
          />
          <CommandList className="max-h-56">
            <CommandEmpty>{canInvite ? t('typeEmail') : t('noCandidates')}</CommandEmpty>
            {canAdd && (
              <CommandGroup
                heading={t('fromTeam')}
                // The search keeps the focus, so typing still works after a mouse pick.
                onMouseDown={(e) => e.preventDefault()}
              >
                {candidates.map((candidate) => (
                  <CommandItem
                    key={candidate.userId}
                    value={`${candidate.name} ${candidate.email}`}
                    disabled={ownerPicked && candidate.isAgent}
                    onSelect={() => onToggle({ kind: 'member', candidate })}
                    className="gap-2.5 py-2"
                  >
                    <Avatar
                      name={candidate.name || candidate.email}
                      image={candidate.image}
                      className="size-7 shrink-0 text-[10px]"
                    />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{candidate.name || candidate.email}</span>
                      {!candidate.isAgent && (
                        <span className="truncate text-xs text-muted-foreground">
                          {candidate.email}
                        </span>
                      )}
                      {ownerPicked && candidate.isAgent && (
                        <span className="text-xs text-muted-foreground">{t('agentNotOwner')}</span>
                      )}
                    </div>
                    {candidate.isAgent && <MemberAgentBadge />}
                    {picked.includes(candidate.userId) && <Check className="size-4 shrink-0" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {invite && (
              <CommandGroup heading={t('byEmail')}>
                <CommandItem
                  value={invite.email}
                  disabled={invite.pending}
                  onSelect={() => {
                    onToggle({ kind: 'invite', email: invite.email });
                    setOpen(false);
                  }}
                >
                  <Mail className="size-4 text-muted-foreground" />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {invite.pending
                      ? t('alreadyInvited', { email: invite.email })
                      : t('inviteEmail', { email: invite.email })}
                  </span>
                  {picked.includes(invite.email) && <Check className="size-4 shrink-0" />}
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
