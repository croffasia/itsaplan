import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { ToolSourceEntry } from '../../types/toolSource';

// The buttons of the Tools page: the button of each source the team defines tools with, then a
// catalog tool, or with `addFirst` the catalog tool before them.
export default function ToolAddActions({
  sources,
  onCreate,
  onAdd,
  addFirst = false,
}: {
  sources: ToolSourceEntry[];
  onCreate: (source: string) => void;
  onAdd: () => void;
  addFirst?: boolean;
}) {
  const t = useTranslations('teams.tools');
  const own = sources.map((source) => (
    <source.CreateButton key={source.key} onCreate={() => onCreate(source.key)} />
  ));
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {!addFirst && own}
      <Button size="sm" className="h-8 gap-1.5" onClick={onAdd}>
        <Plus className="size-3.5" />
        {t('add')}
      </Button>
      {addFirst && own}
    </div>
  );
}
