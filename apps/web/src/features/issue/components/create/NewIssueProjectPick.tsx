import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import PopoverPick from '@/components/common/fields/PopoverPick';

// The project a new issue is created in, picked in the dialog header on the All
// projects board.
export default function NewIssueProjectPick({
  project,
  choices,
  onChange,
}: {
  project: ProjectDetail;
  choices: ProjectDetail[];
  onChange: (projectId: number) => void;
}) {
  const t = useTranslations('issue.create');
  return (
    <PopoverPick
      trigger={
        <button type="button" className="flex items-center gap-1">
          {project.project.ref}
          <ChevronDown className="size-3.5" />
        </button>
      }
      inputPlaceholder={t('pickProject')}
      emptyText={t('noProject')}
      items={choices.map(({ project: p }) => ({
        key: String(p.id),
        search: `${p.name} ${p.key}`,
        icon: null,
        label: p.name,
        selected: p.id === project.project.id,
        onSelect: () => onChange(p.id),
      }))}
    />
  );
}
