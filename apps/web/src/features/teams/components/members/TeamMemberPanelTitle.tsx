import type { TeamMember } from '@/lib/api/endpoints/teams';
import Avatar from '@/components/common/Avatar';

export default function TeamMemberPanelTitle({ member }: { member: TeamMember }) {
  const name = member.name || member.email;
  return (
    <span className="flex items-center gap-3.5">
      <Avatar name={name} image={member.image} className="size-11 text-sm" />
      <span className="min-w-0">
        <span className="block truncate">{name}</span>
        <span className="block truncate text-sm font-normal text-muted-foreground">
          {member.email}
        </span>
      </span>
    </span>
  );
}
