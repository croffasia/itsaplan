import { Plus } from 'lucide-react';
import DocsButton from '@/components/common/docs/DocsButton';
import { Button } from '@/components/ui/button';
import { EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty';
import { useSettingsCan } from '../../context/settingsPermission';

export function SettingsEmpty({
  title,
  description,
  docs,
  addLabel,
  onAdd,
}: {
  title: string;
  description: string;
  docs?: string;
  // Optional: pages whose add action lives in the page header omit it here.
  addLabel?: string;
  onAdd?: () => void;
}) {
  const can = useSettingsCan();
  const canAdd = onAdd && can('create');
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg p-6 text-center">
      <EmptyHeader className="gap-1">
        <EmptyTitle className="text-sm">{title}</EmptyTitle>
        <EmptyDescription className="text-xs">{description}</EmptyDescription>
      </EmptyHeader>
      {(canAdd || docs) && (
        <EmptyContent className="flex-row flex-wrap justify-center gap-2">
          {canAdd && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={onAdd}>
              <Plus className="size-3.5" />
              {addLabel}
            </Button>
          )}
          {docs && <DocsButton page={docs} />}
        </EmptyContent>
      )}
    </div>
  );
}
