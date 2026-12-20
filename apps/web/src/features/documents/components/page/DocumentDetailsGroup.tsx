import { Fragment, type ReactNode } from 'react';
import DocumentDetailsSection from './DocumentDetailsSection';

// A section of label and value rows in the page details. The labels share one column, as
// wide as the longest of them within its bounds.
export default function DocumentDetailsGroup({
  id,
  label,
  rows,
}: {
  id: string;
  label: string;
  rows: [string, ReactNode][];
}) {
  return (
    <DocumentDetailsSection id={id} title={label}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 text-[13px]">
        {rows.map(([rowLabel, value]) => (
          <Fragment key={rowLabel}>
            <div className="max-w-36 min-w-24 truncate text-muted-foreground" title={rowLabel}>
              {rowLabel}
            </div>
            <div className="min-w-0">{value}</div>
          </Fragment>
        ))}
      </div>
    </DocumentDetailsSection>
  );
}
