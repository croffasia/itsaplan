import type { ToolIntegrationEntry } from '../../hooks/useAddTools';
import type { ToolRailRow } from '../../utils/toolCatalog';
import { ToolRailEntry } from './ToolRailEntry';
import { ToolRailFold } from './ToolRailFold';

// One titled group of rows in the add-tool dialog's list, an integration each, the
// recommended ones with a star.
export function ToolRailSection({
  title,
  rows,
  activeKey,
  searching,
  onOpen,
}: {
  title: string;
  rows: ToolRailRow<ToolIntegrationEntry>[];
  activeKey: string | null;
  searching: boolean;
  onOpen: (integrationKey: string) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="pb-1.5">
      <h3 className="sticky top-0 z-10 flex h-8 items-center gap-1.5 bg-card px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
        <span className="font-normal tabular-nums">{rows.length}</span>
      </h3>
      <div className="space-y-0.5">
        {rows.map((row) =>
          row.folds ? (
            <ToolRailFold
              key={row.key}
              row={row}
              activeKey={activeKey}
              searching={searching}
              onOpen={onOpen}
            />
          ) : (
            <ToolRailEntry
              key={row.key}
              entry={row.entries[0]}
              active={row.entries[0].integration.key === activeKey}
              star={row.recommended}
              onOpen={onOpen}
            />
          ),
        )}
      </div>
    </div>
  );
}
