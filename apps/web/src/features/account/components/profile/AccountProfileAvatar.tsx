'use client';

import { useSession } from '@/lib/auth-client';
import { removeMyAvatar, uploadMyAvatar } from '@/lib/api/endpoints/avatars';
import Avatar from '@/components/common/Avatar';
import AvatarUpload from '@/components/common/AvatarUpload';

// Every avatar of the person renders from the session, so a change reads it again.
export default function AccountProfileAvatar() {
  const { data: session, refetch: refetchSession } = useSession();
  const user = session?.user;
  const image = user?.image ?? null;

  return (
    <AvatarUpload
      preview={
        <Avatar name={user?.name || user?.email || '?'} image={image} className="size-16 text-lg" />
      }
      hasImage={!!image}
      onUpload={async (file) => {
        await uploadMyAvatar(file);
        await refetchSession();
      }}
      onRemove={async () => {
        await removeMyAvatar();
        await refetchSession();
      }}
    />
  );
}
