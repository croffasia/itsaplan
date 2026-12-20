import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { cn } from '@/lib/utils';
import { BARE_PILLS } from '@/utils/barePills';
import type { IssuePropertyRowsInput } from '@/hooks/useIssuePropertyRows';
import { useIssueVisibleProperties } from '../../hooks/useIssueVisibleProperties';
import { isSummaryRow } from '@/utils/propertySummary';
import IssueAddFieldMenu from './IssueAddFieldMenu';
import IssueSectionAddButton from './IssueSectionAddButton';
import IssuePropertyPill from '@/components/common/issue-properties/IssuePropertyPill';
import IssuePropertyRow from './IssuePropertyRow';
import IssueSection from './IssueSection';
import IssueSectionHeading from './IssueSectionHeading';
import { useTranslations } from 'next-intl';

// The Properties section of the side panel, without the state, priority, people and due
// date the quick row under the title shows. Open, it shows every other control that
// names its own field in one wrapping row of pills, then the custom fields that hold a
// value as name and value, and a markdown field as a block; the plus on the heading adds
// an empty one.
export default function IssuePanelProperties(input: IssuePropertyRowsInput) {
  const t = useTranslations('issue.fields');
  const tFields = useTranslations('issue.customFields');
  const section = usePersistedOpen('issue-panel-properties-open');
  const properties = useIssueVisibleProperties(input, 'custom');
  const shown = properties.groups
    .flatMap((group) => group.rows)
    .filter((row) => !isSummaryRow(row) && !properties.isHidden(row));
  const pills = shown.filter((row) => row.kind === 'pill');
  const named = shown.filter((row) => row.kind === 'named');
  const blocks = shown.filter((row) => row.kind === 'block');

  return (
    <IssueSection collapsed={!section.open}>
      <IssueSectionHeading
        label={t('properties')}
        open={section.open}
        onToggle={section.toggle}
        actions={
          !input.readOnly &&
          properties.addable.length > 0 && (
            <IssueAddFieldMenu
              groups={properties.addable}
              onPick={(key) => {
                if (!section.open) section.toggle();
                properties.add(key);
              }}
            >
              <IssueSectionAddButton label={tFields('addField')} />
            </IssueAddFieldMenu>
          )
        }
      />
      {section.open && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {pills.map((row) => (
              <IssuePropertyPill key={row.key} row={row} />
            ))}
          </div>
          {named.length > 0 && (
            <div
              className={cn(
                'mt-3 grid grid-cols-[minmax(0,min(40%,180px))_minmax(0,1fr)] items-start gap-x-2 gap-y-1',
                BARE_PILLS,
              )}
            >
              {named.map((row) => (
                <IssuePropertyRow key={row.key} label={row.label}>
                  {row.node}
                </IssuePropertyRow>
              ))}
            </div>
          )}
          {blocks.map((row) => (
            <div key={row.key}>{row.node}</div>
          ))}
        </>
      )}
    </IssueSection>
  );
}
