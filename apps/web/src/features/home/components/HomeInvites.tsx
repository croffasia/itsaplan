import { useTranslations } from 'next-intl';
import { useReceivedInvitesQuery } from '@/services/invites.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import HomeAsideLink from './HomeAsideLink';
import HomeInviteRow from './HomeInviteRow';
import HomeInvitesEmpty from './HomeInvitesEmpty';

const PAGE = { page: 1, pageSize: 20 };

// The invitations waiting for the user, with a link to all of them when one page does not hold
// them all. An unverified email reads none.
export default function HomeInvites({
  user,
}: {
  user: { id: string; email: string; emailVerified: boolean };
}) {
  const t = useTranslations('home.invites');
  const query = useReceivedInvitesQuery(user, PAGE);

  if (user.emailVerified && query.isPending) return <ListSkeleton rows={3} />;
  const { items, total } = query.data ?? { items: [], total: 0 };
  if (items.length === 0) return <HomeInvitesEmpty />;
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col">
        {items.map((invite) => (
          <HomeInviteRow key={invite.token} invite={invite} />
        ))}
      </ul>
      {total > items.length && (
        <div>
          <HomeAsideLink link={{ href: '/account/invitations', label: t('all') }} />
        </div>
      )}
    </div>
  );
}
