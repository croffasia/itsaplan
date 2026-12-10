import { Lock, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { byKey } from '@/utils/messageKey';
import { VIEWS, type WorkItemsView } from '@/utils/viewTypes';
import { Button } from '@/components/ui/button';
import BoardChoiceMenu from './BoardChoiceMenu';

// A board's layout, for a new one only (`layout` is null otherwise), and who sees it.
// `shared` is null for a person who may only keep a board private.
export default function BoardDialogOptions({
  layout,
  onLayoutChange,
  shared,
  onSharedChange,
}: {
  layout: WorkItemsView | null;
  onLayoutChange: (layout: WorkItemsView) => void;
  shared: boolean | null;
  onSharedChange: (shared: boolean) => void;
}) {
  const t = useTranslations('workItems.boards');
  const tLayout = byKey(useTranslations('display.layouts'));
  const LayoutIcon = VIEWS.find(({ value }) => value === layout)?.icon;
  return (
    <div className="flex items-center gap-1">
      {layout !== null && (
        <BoardChoiceMenu
          value={layout}
          options={VIEWS.map(({ value }) => ({ value, label: tLayout(value) }))}
          onChange={onLayoutChange}
        >
          <Button variant="ghost" size="sm" className="text-muted-foreground">
            {LayoutIcon && <LayoutIcon size={16} />}
            {tLayout(layout)}
          </Button>
        </BoardChoiceMenu>
      )}
      {shared !== null && (
        <BoardChoiceMenu
          value={shared ? 'workspace' : 'me'}
          options={[
            { value: 'me', label: t('onlyMe') },
            { value: 'workspace', label: t('workspace') },
          ]}
          onChange={(value) => onSharedChange(value === 'workspace')}
        >
          <Button variant="ghost" size="sm" className="text-muted-foreground">
            {shared ? <Users /> : <Lock />}
            {shared ? t('workspace') : t('onlyMe')}
          </Button>
        </BoardChoiceMenu>
      )}
    </div>
  );
}
