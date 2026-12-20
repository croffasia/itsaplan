'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Bell, BellOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Discussion } from '@/lib/api/endpoints/discussions';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useSetDiscussionFollowing } from '@/services/discussions.service';
import DiscussionsKindIcon from './DiscussionsKindIcon';
import { discussionHref } from '../utils/discussionHref';

const SHOWN = 3;

// The chat's title bar: what it is about, who follows it, the way to the object itself, and
// following or leaving it.
export default function DiscussionsHeader({
  discussion,
  onBack,
}: {
  discussion: Discussion;
  onBack: () => void;
}) {
  const t = useTranslations('discussions');
  const tDocuments = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const follow = useSetDiscussionFollowing(discussion);
  const people = discussion.participants;

  async function toggleFollowing() {
    const next = !discussion.following;
    await follow.mutateAsync(next);
    toast.success(next ? t('followed') : t('left'));
  }

  return (
    <header className="flex h-15 shrink-0 items-center gap-3 border-b px-3 sm:px-5">
      <Button
        size="icon-sm"
        variant="ghost"
        className="md:hidden"
        onClick={onBack}
        aria-label={t('back')}
      >
        <ArrowLeft className="size-4 rtl:rotate-180" />
      </Button>
      <DiscussionsKindIcon
        kind={discussion.kind}
        stateType={discussion.state?.stateType ?? null}
        stateColor={discussion.state?.color ?? null}
        status={discussion.status}
        icon={discussion.icon}
      />
      <h2 className="min-w-0 flex-1 truncate font-semibold">
        {discussion.key && (
          <span className="me-2 font-mono text-xs font-normal text-muted-foreground" dir="ltr">
            {discussion.key}
          </span>
        )}
        <span dir="auto">{discussion.title || tDocuments('untitled')}</span>
      </h2>
      {people.length > 0 && (
        <span
          className="flex max-sm:hidden"
          aria-label={t('participants', { count: people.length })}
        >
          {people.slice(0, SHOWN).map((person) => (
            <Avatar
              key={person.id}
              name={person.name}
              image={person.image}
              className="-ms-1.5 size-6 text-[10px] ring-2 ring-background first:ms-0"
            />
          ))}
          {people.length > SHOWN && (
            <span className="-ms-1.5 inline-flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground ring-2 ring-background">
              +{people.length - SHOWN}
            </span>
          )}
        </span>
      )}
      <Button size="sm" variant="ghost" onClick={() => void toggleFollowing()}>
        {discussion.following ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
        <span className="max-sm:hidden">{discussion.following ? t('leave') : t('follow')}</span>
      </Button>
      <Button size="sm" variant="ghost" asChild>
        <Link href={discussionHref(ws, discussion)}>
          <ArrowUpRight className="size-3.5" />
          <span className="max-sm:hidden">{t(`open.${discussion.kind}`)}</span>
        </Link>
      </Button>
    </header>
  );
}
