'use client';

import { useTranslations } from 'next-intl';
import { signOut } from '@/lib/auth-client';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';

// The signed-in account at the foot of the start screen, with the way out to another one.
export default function JoinAccountRow({
  name,
  email,
  image,
}: {
  name: string;
  email: string;
  image: string | null;
}) {
  const t = useTranslations('invite.start');
  return (
    <div className="mt-6 flex items-center gap-3 border-t pt-5">
      <Avatar name={name || email} image={image} className="size-8 text-xs" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name || email}</p>
        <p className="truncate text-[13px] text-muted-foreground">{email}</p>
      </div>
      <Button variant="ghost" size="sm" onClick={() => void signOut()}>
        {t('anotherAccount')}
      </Button>
    </div>
  );
}
