import { Navigation2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePermissions } from '@/hooks/usePermissions';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import { initiativeLink } from '@/utils/paths';
import { Pill } from '@/components/common/fields/Pill';
import ReadOnlyPill from '@/components/common/fields/ReadOnlyPill';
import InitiativeSelect from '@/components/common/fields/InitiativeSelect';
import type { PickedInitiative } from '@/components/common/fields/IssueInitiativePicker';
import LinkedPill from './LinkedPill';

export default function IssueInitiativeProperty({
  project,
  value,
  onChange,
  readOnly,
  defaultOpen,
}: {
  project: ProjectScaffold;
  value: PickedInitiative | null;
  onChange: (initiative: PickedInitiative | null) => void;
  readOnly?: boolean;
  defaultOpen: boolean;
}) {
  const { can } = usePermissions(project);
  const t = useTranslations();
  const { workspaceSlug, ref } = project.project;
  return (
    <LinkedPill
      href={
        value && can('initiatives', 'read') ? initiativeLink(workspaceSlug, value.id, ref) : null
      }
      label={t('discussions.open.initiative')}
    >
      {readOnly ? (
        <ReadOnlyPill>
          <Pill active={!!value}>
            <Navigation2 />
            <span className="truncate" dir="auto">
              {value?.title ?? t('initiatives.select.label')}
            </span>
          </Pill>
        </ReadOnlyPill>
      ) : (
        <InitiativeSelect
          project={project}
          value={value}
          onChange={onChange}
          defaultOpen={defaultOpen}
        />
      )}
    </LinkedPill>
  );
}
