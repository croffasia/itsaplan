import { useTranslations } from 'next-intl';
import { History, MoreHorizontal, Pencil, RefreshCw, Trash } from 'lucide-react';
import type { Webhook } from '@/lib/api/endpoints/webhooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { TableCell, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { usePermissions } from '@/hooks/usePermissions';
import { cn } from '@/lib/utils';
import SettingsIconButton from '../SettingsIconButton';
import { useSettingsCan } from '../../context/settingsPermission';
import { SettingsWebhookSecret } from './SettingsWebhookSecret';

export function SettingsWebhookRow({
  webhook,
  onShowDeliveries,
  onEdit,
  onRotateSecret,
  onDelete,
}: {
  webhook: Webhook;
  onShowDeliveries: () => void;
  onEdit: () => void;
  onRotateSecret: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations('settings.webhooks');
  const can = useSettingsCan();
  // What a webhook sends holds work items.
  const readsWorkItems = usePermissions().can('work_items', 'read');

  return (
    <TableRow className="group/item">
      <TableCell className="px-3 py-4 align-top whitespace-normal">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className={cn(
              'mt-1.5 size-2 shrink-0 rounded-full',
              webhook.isActive ? 'bg-emerald-500' : 'bg-muted-foreground/40',
            )}
            title={t(webhook.isActive ? 'active' : 'disabled')}
          />
          <div className="min-w-0 space-y-1.5">
            <span className="block truncate text-sm font-medium" title={webhook.url}>
              {webhook.url}
            </span>
            {(can('edit') || can('create')) && (
              <SettingsWebhookSecret webhookId={webhook.id} className="text-xs" />
            )}
          </div>
        </div>
      </TableCell>
      <TableCell className="px-3 py-4 align-top whitespace-normal">
        <div className="flex flex-wrap gap-1">
          {webhook.events.map((event) => (
            <Badge key={event} variant="outline" className="font-mono text-[10px]">
              {event}
            </Badge>
          ))}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 align-top">
        <div className="flex items-center justify-end gap-1">
          {readsWorkItems && (
            <SettingsIconButton title={t('deliveryHistory')} onClick={onShowDeliveries}>
              <History className="size-4" />
            </SettingsIconButton>
          )}
          {(can('edit') || can('delete')) && (
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 text-muted-foreground hover:text-foreground sm:size-8"
                    >
                      <MoreHorizontal className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>{t('moreActions')}</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end">
                {can('edit') && readsWorkItems && (
                  <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={onEdit}>
                    <Pencil />
                    {t('edit')}
                  </DropdownMenuItem>
                )}
                {can('edit') && (
                  <DropdownMenuItem className="min-h-11 sm:min-h-8" onSelect={onRotateSecret}>
                    <RefreshCw />
                    {t('rotateSecret')}
                  </DropdownMenuItem>
                )}
                {can('delete') && can('edit') && <DropdownMenuSeparator />}
                {can('delete') && (
                  <DropdownMenuItem
                    className="min-h-11 sm:min-h-8"
                    variant="destructive"
                    onSelect={onDelete}
                  >
                    <Trash />
                    {t('delete')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
