'use client';

import { Mail, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { optionKey, optionLabel, type MemberOption } from '../../utils/memberOption';
import MemberAgentBadge from './MemberAgentBadge';

export default function MemberAddTargets({
  targets,
  teamName,
  disabled,
  onRemove,
}: {
  targets: MemberOption[];
  teamName: string;
  disabled: boolean;
  onRemove: (option: MemberOption) => void;
}) {
  const t = useTranslations('members.add');

  function detail(target: MemberOption) {
    if (target.kind === 'invite') return t('willJoinTeam', { teamName });
    return target.candidate.isAgent ? null : target.candidate.email;
  }

  return (
    <ul className="max-h-60 space-y-3 overflow-y-auto overscroll-contain">
      {targets.map((target) => {
        const label = optionLabel(target);
        return (
          <li key={optionKey(target)} className="flex items-center gap-3">
            {target.kind === 'member' ? (
              <Avatar
                name={label}
                image={target.candidate.image}
                className="size-8 shrink-0 text-[10px]"
              />
            ) : (
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Mail className="size-4" />
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col items-start">
              <p className="max-w-full truncate text-sm font-medium" dir="auto">
                {label}
              </p>
              {target.refusal ? (
                <p className="text-xs wrap-anywhere text-destructive">{target.refusal}</p>
              ) : (
                <p className="max-w-full truncate text-xs text-muted-foreground">
                  {detail(target)}
                </p>
              )}
            </div>
            {target.kind === 'member' && target.candidate.isAgent && <MemberAgentBadge />}
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={t('remove', { name: label })}
              title={t('remove', { name: label })}
              disabled={disabled}
              onClick={() => onRemove(target)}
            >
              <X />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
