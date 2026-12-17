import type { ComponentProps, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectLabel } from '@/utils/mergedProjects';
import PopoverPick from '@/components/common/fields/PopoverPick';

// The project a new issue is created in, picked on a board: in the dialog header, or from
// the `trigger` of a quick add.
export default function NewIssueProjectPick({
  project,
  choices,
  onChange,
  trigger,
  ...pick
}: {
  project: ProjectDetail;
  choices: ProjectDetail[];
  onChange: (projectId: number) => void;
  trigger?: ReactNode;
} & Pick<
  ComponentProps<typeof PopoverPick>,
  'open' | 'onOpenChange' | 'align' | 'onCloseAutoFocus'
>) {
  const t = useTranslations('issue.create');
  return (
    <PopoverPick
      {...pick}
      trigger={
        trigger ?? (
          <button type="button" className="flex items-center gap-1">
            {project.project.ref}
            <ChevronDown className="size-3.5" />
          </button>
        )
      }
      inputPlaceholder={t('pickProject')}
      emptyText={t('noProject')}
      items={choices.map(({ project: p }) => ({
        key: String(p.id),
        search: `${p.name} ${p.key}`,
        icon: null,
        label: projectLabel(p),
        selected: p.id === project.project.id,
        onSelect: () => onChange(p.id),
      }))}
    />
  );
}
