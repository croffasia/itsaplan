import { useTranslations } from 'next-intl';
import { byKey } from '@/utils/messageKey';
import { VIEWS, type WorkItemsView } from '@/utils/viewTypes';
import ChoiceMenu from '@/components/common/project-sources/ChoiceMenu';
import { Button } from '@/components/ui/button';

// The layout a new board starts with.
export default function BoardLayoutChoice({
  layout,
  onChange,
}: {
  layout: WorkItemsView;
  onChange: (layout: WorkItemsView) => void;
}) {
  const tLayout = byKey(useTranslations('display.layouts'));
  const LayoutIcon = VIEWS.find(({ value }) => value === layout)?.icon;
  return (
    <ChoiceMenu
      value={layout}
      options={VIEWS.map(({ value }) => ({ value, label: tLayout(value) }))}
      onChange={onChange}
    >
      <Button variant="ghost" size="sm" className="text-muted-foreground">
        {LayoutIcon && <LayoutIcon size={16} />}
        {tLayout(layout)}
      </Button>
    </ChoiceMenu>
  );
}
