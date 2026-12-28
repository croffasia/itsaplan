import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Copy, Pencil, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ActionDef } from '@/lib/api/endpoints/actions';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useFilterFields } from '@/hooks/useFilterFields';
import { useEffectText } from '@/hooks/useEffectText';
import { useActionExtensions } from '@/cloud';
import { describeEffect, extensionsOf } from '@/utils/actions';
import { actionIcon } from '@/utils/actionIcons';
import { Badge } from '@/components/ui/badge';
import { TableCell, TableRow } from '@/components/ui/table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import SettingsIconButton from '../SettingsIconButton';
import { useSettingsCan } from '../../context/settingsPermission';
import { isAnyMatch } from '@/utils/filters';

// Badges on one line however many there are, so a row keeps its height: as many as fit, then
// how many more, which open in a popover.
function BadgeLine({ items }: { items: { key: string; node: ReactNode }[] }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(items.length);

  // A copy of every badge and of the count, out of sight and at their own width, gives their
  // widths; room is kept for the count while some do not fit.
  useLayoutEffect(() => {
    const row = rowRef.current;
    const copy = copyRef.current;
    if (!row || !copy) return;
    const fit = () => {
      const widths = [...copy.children].map((child) => child.getBoundingClientRect().width);
      const count = widths.pop() ?? 0;
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      let used = 0;
      let fitting = 0;
      for (const [i, width] of widths.entries()) {
        const next = used + (i > 0 ? gap : 0) + width;
        if (next + (i < widths.length - 1 ? gap + count : 0) > row.clientWidth) break;
        used = next;
        fitting = i + 1;
      }
      setShown(Math.max(1, fitting));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  });

  const badge = (item: { key: string; node: ReactNode }) => (
    <Badge key={item.key} variant="secondary" className="max-w-full min-w-0 font-normal">
      <span className="truncate">{item.node}</span>
    </Badge>
  );
  const rest = items.slice(shown);

  return (
    <div ref={rowRef} className="relative flex min-w-0 flex-1 items-center gap-1">
      {items.slice(0, shown).map(badge)}
      {rest.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <Badge asChild variant="secondary" className="font-normal hover:bg-accent">
              <button type="button">+{rest.length}</button>
            </Badge>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="flex w-auto max-w-80 flex-col items-start gap-1 p-2"
          >
            {rest.map(badge)}
          </PopoverContent>
        </Popover>
      )}
      <div aria-hidden className="invisible absolute inset-0 overflow-hidden">
        <div ref={copyRef} className="flex w-max gap-1">
          {items.map(badge)}
          <Badge variant="secondary" className="font-normal">
            +{items.length}
          </Badge>
        </div>
      </div>
    </div>
  );
}

export function SettingsActionRow({
  action,
  project,
  customFields,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  action: ActionDef;
  project: ProjectDetail;
  customFields: CustomField[];
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('settings.actions');
  const can = useSettingsCan();
  const { describeConditions } = useFilterFields(project.project.ref, action.condition);
  const effectText = useEffectText();
  const conditions = describeConditions(action.condition, project, customFields);
  const effects = describeEffect(action.effect, project, effectText);
  const extensions = extensionsOf(action.extensions, useActionExtensions(project));
  const changes = [
    ...effects.map((e) => ({ key: e.key, node: e.text })),
    ...extensions.map(({ key, Summary }) => ({
      key,
      node: <Summary project={project} value={action.extensions[key]} />,
    })),
  ];
  const Icon = actionIcon(action.icon);
  return (
    <TableRow className="group/item">
      <TableCell className="px-3 py-3 align-top whitespace-normal">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Icon className="size-4" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-1">
            <span className="truncate text-sm font-medium">{action.name}</span>
            {conditions.length > 0 ? (
              <div className="flex min-w-0 items-center gap-1">
                <span className="shrink-0 text-xs text-muted-foreground">
                  {isAnyMatch(action.condition) ? t('whenAny') : t('when')}
                </span>
                <BadgeLine items={conditions.map((text, i) => ({ key: `${i}`, node: text }))} />
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">{t('alwaysAvailable')}</span>
            )}
          </div>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 pt-4 align-top whitespace-normal">
        {changes.length > 0 ? (
          <BadgeLine items={changes} />
        ) : (
          <span className="text-xs text-muted-foreground">{t('noChanges')}</span>
        )}
      </TableCell>
      <TableCell className="px-3 py-2 pt-3 align-top">
        <div className="flex items-center justify-end gap-1">
          {can('edit') && (
            <SettingsIconButton title={t('edit')} onClick={onEdit}>
              <Pencil className="size-4" />
            </SettingsIconButton>
          )}
          {can('create') && (
            <SettingsIconButton title={t('duplicate')} onClick={onDuplicate}>
              <Copy className="size-4" />
            </SettingsIconButton>
          )}
          {can('delete') && (
            <SettingsIconButton title={t('delete')} destructive onClick={onDelete}>
              <Trash className="size-4" />
            </SettingsIconButton>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
