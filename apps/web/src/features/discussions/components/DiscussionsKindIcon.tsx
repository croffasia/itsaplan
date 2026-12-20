import { FileText, Navigation2 } from 'lucide-react';
import type { StateType } from '@/lib/api/endpoints/columns';
import type { DiscussionKind } from '@/lib/api/endpoints/discussions';
import StateIcon from '@/components/common/StateIcon';
import { STATUS_META } from '@/utils/initiativeMeta';

// What a discussion is about at a glance: an issue's state, a page's emoji, an initiative's
// status color. `plain` draws the state and status in the text color: the list leaves color
// to what needs a reaction.
export default function DiscussionsKindIcon({
  kind,
  stateType,
  stateColor,
  status,
  icon,
  plain = false,
}: {
  kind: DiscussionKind;
  stateType: StateType | null;
  stateColor: string | null;
  status: string | null;
  icon: string | null;
  plain?: boolean;
}) {
  if (kind === 'issue' && stateType)
    return (
      <StateIcon stateType={stateType} color={plain ? 'currentColor' : (stateColor ?? '#6b7280')} />
    );
  if (kind === 'document')
    return icon ? (
      <span className="text-sm leading-none">{icon}</span>
    ) : (
      <FileText className={plain ? 'size-3.5' : 'size-3.5 text-muted-foreground'} />
    );
  const color =
    !plain && status && status in STATUS_META ? STATUS_META[status as 'active'].color : undefined;
  return <Navigation2 className="size-3.5" style={{ color }} />;
}
