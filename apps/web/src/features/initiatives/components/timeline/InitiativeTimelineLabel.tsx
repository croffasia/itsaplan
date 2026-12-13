import Link from 'next/link';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { AssigneeAvatar } from '@/components/common/IssueBadges';
import { PriorityIcon } from '@/components/common/IssueIcons';
import InitiativeGlobalChip from '../shared/InitiativeGlobalChip';
import type { InitiativeTimelineField } from '../../utils/initiativesDisplay';

// The label of a timeline row: the initiative's name with the fields the display turned on. The
// team field names the lead team, or shows the Global chip of an initiative without one.
export default function InitiativeTimelineLabel({
  initiative,
  href,
  fields,
}: {
  initiative: Initiative;
  href: string;
  fields: InitiativeTimelineField[];
}) {
  const team = fields.includes('team');
  const owner = fields.includes('owner') ? initiative.owner : null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 px-3">
      {fields.includes('priority') && initiative.priority && (
        <PriorityIcon priority={initiative.priority} className="size-3.5 shrink-0" />
      )}
      <Link href={href} dir="auto" className="min-w-0 truncate text-sm">
        {initiative.title}
      </Link>
      {team && !initiative.team && <InitiativeGlobalChip projects={initiative.projects} />}
      {team && initiative.team && (
        <span dir="auto" className="shrink-0 truncate text-xs text-muted-foreground">
          {initiative.team.name}
        </span>
      )}
      {owner && (
        <span className="ms-auto shrink-0" title={owner.name}>
          <AssigneeAvatar name={owner.name} image={owner.image} />
        </span>
      )}
    </div>
  );
}
