import { useState, type ReactNode } from 'react';
import { CircleDashed, Navigation2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { Pill } from '@/components/common/fields/Pill';
import IssueInitiativePicker, { type PickedInitiative } from './IssueInitiativePicker';

// A Pill trigger opening the search for the initiative an issue of `project` joins.
export default function InitiativeSelect({
  project,
  value,
  onChange,
  trigger,
  defaultOpen = false,
}: {
  project: ProjectScaffold;
  value: PickedInitiative | null;
  onChange: (initiative: PickedInitiative | null) => void;
  // Replaces the pill where a caller needs its own (a Timeline cell).
  trigger?: ReactNode;
  // Opens the search on mount, for a field the person has just added.
  defaultOpen?: boolean;
}) {
  const t = useTranslations('initiatives.select');
  const [open, setOpen] = useState(defaultOpen);

  return (
    <>
      <span className="contents" onClickCapture={() => setOpen(true)}>
        {trigger ?? (
          <Pill active={value != null}>
            {value != null ? <Navigation2 /> : <CircleDashed />}
            <span className="truncate" dir="auto">
              {value?.title ?? t('label')}
            </span>
          </Pill>
        )}
      </span>
      {open && (
        <IssueInitiativePicker
          project={project}
          value={value?.id ?? null}
          onPick={onChange}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
