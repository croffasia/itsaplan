import { PillNameContext } from '@/context/pillName';
import type { IssuePropertyRowSpec } from '../../hooks/useIssuePropertyRows';

// One property of the side panel as a bare pill, with no name beside it.
export default function IssuePropertyPill({ row }: { row: IssuePropertyRowSpec }) {
  return (
    <div className="min-w-0">
      {row.namesItself ? (
        row.node
      ) : (
        <PillNameContext.Provider value={row.label}>{row.node}</PillNameContext.Provider>
      )}
    </div>
  );
}
