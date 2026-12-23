import { startOfDay } from 'date-fns';
import type {
  Initiative,
  InitiativeFilter,
  InitiativeGroup,
  InitiativeGrouping,
  InitiativeScope,
} from '@/lib/api/endpoints/initiatives';
import { SCALE_DAY_W, TIMELINE_GROUP_H, TIMELINE_ROW_H } from '@/utils/timelineTrack';
import type { TimelineScale } from '@/utils/viewSettings';
import { TimelineBoard, type TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { useInitiativeGroupsRows } from '../../hooks/useInitiativeGroupsRows';
import type { InitiativeTimelineField } from '../../utils/initiativesDisplay';
import {
  daysLate,
  initiativeDateRange,
  initiativeLabelWidthKey,
} from '../../utils/initiativeTimeline';
import InitiativeTimelineGroupRow from './InitiativeTimelineGroupRow';
import InitiativeTimelineMoreRow from './InitiativeTimelineMoreRow';
import InitiativeTimelineRow from './InitiativeTimelineRow';

type Row =
  | { kind: 'group'; group: InitiativeGroup; gap: number }
  | { kind: 'initiative'; groupKey: string; initiative: Initiative }
  | { kind: 'more'; groupKey: string; loading: boolean; onMore: () => void };

const rowKey = (row: Row) => {
  if (row.kind === 'group') return `g-${row.group.key}`;
  if (row.kind === 'more') return `m-${row.groupKey}`;
  return `i-${row.groupKey}-${row.initiative.id}`;
};
const rowHeight = (row: Row) =>
  row.kind === 'group' ? TIMELINE_GROUP_H + row.gap : TIMELINE_ROW_H;
const pinnedRow = (row: Row) => (row.kind === 'group' ? { level: 0 as const, gap: row.gap } : null);

// The empty room above each block after the first.
const BLOCK_GAP = 32;

// The initiatives of a list on a day track, in the same groups as the table: each group's
// header, its initiatives, and a "Show more" row while the server holds more of them. A list
// without groups has no header. `separate` sets the groups apart as blocks.
export default function InitiativesTimeline({
  scope,
  grouping,
  groups,
  filter,
  separate,
  isCollapsed,
  onToggleGroup,
  home,
  fields,
  scale,
  place,
}: {
  scope: InitiativeScope;
  grouping: InitiativeGrouping;
  groups: InitiativeGroup[];
  filter: InitiativeFilter;
  separate: boolean;
  isCollapsed: (groupKey: string) => boolean;
  onToggleGroup: (groupKey: string) => void;
  home: boolean;
  fields: InitiativeTimelineField[];
  scale: TimelineScale;
  // The project or workspace the dragged label width is kept for.
  place: string;
}) {
  const dayW = SCALE_DAY_W[scale];
  const today = startOfDay(new Date());
  const groupRows = useInitiativeGroupsRows(scope, grouping, groups, filter);

  const rows: Row[] = groups.flatMap((group, i) => {
    const { items, hasMore, loadingMore, loadMore } = groupRows[i];
    const gap = separate && i > 0 ? BLOCK_GAP : 0;
    const header = grouping === 'none' ? [] : [{ kind: 'group' as const, group, gap }];
    if (isCollapsed(group.key)) return header;
    return [
      ...header,
      ...items.map((initiative) => ({
        kind: 'initiative' as const,
        groupKey: group.key,
        initiative,
      })),
      ...(hasMore
        ? [{ kind: 'more' as const, groupKey: group.key, loading: loadingMore, onMore: loadMore }]
        : []),
    ];
  });

  function renderRow(row: Row, track: TimelineTrack) {
    if (row.kind === 'group') {
      return (
        <InitiativeTimelineGroupRow
          grouping={grouping}
          group={row.group}
          separate={separate}
          height={rowHeight(row)}
          collapsed={isCollapsed(row.group.key)}
          onToggle={() => onToggleGroup(row.group.key)}
          track={track}
        />
      );
    }
    if (row.kind === 'more') {
      return <InitiativeTimelineMoreRow track={track} loading={row.loading} onMore={row.onMore} />;
    }
    return (
      <InitiativeTimelineRow
        initiative={row.initiative}
        track={track}
        home={home}
        fields={fields}
        late={daysLate(row.initiative, today)}
      />
    );
  }

  return (
    <TimelineBoard
      rows={rows}
      rowKey={rowKey}
      rowHeight={rowHeight}
      pinnedRow={pinnedRow}
      renderRow={renderRow}
      range={initiativeDateRange(groupRows.flatMap((group) => group.items))}
      dayW={dayW}
      labelWidthKey={initiativeLabelWidthKey(place)}
      className="border-t"
    />
  );
}
