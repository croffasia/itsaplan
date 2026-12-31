import { Eye, Trash } from 'lucide-react';
import { formatDate } from '@/utils/dates';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { IntegrationIcon } from '@/components/common/IntegrationIcon';
import NeedsProLink from '@/components/common/NeedsProLink';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';
import type { ToolRowProps } from '../../types/toolSource';
import { ClampedDescription } from '../ClampedDescription';

export function ToolConfigRow({
  tool,
  meta,
  integration,
  locked,
  canDelete,
  onOpen,
  onApprove,
  approving,
  onDelete,
}: ToolRowProps) {
  const t = useTranslations('teams.tools');
  const scopes = meta?.scopes ?? [];
  // The id tells a tool on an unlabelled credential from the same tool added with none.
  const credential =
    tool.credentialLabel ??
    (tool.credentialId != null ? t('credentialFallback', { id: tool.credentialId }) : null);
  const on = credential ? `${integration.label} · ${credential}` : integration.label;
  let statusNotice = null;
  if (tool.definitionChanged) {
    statusNotice = (
      <span title={t('definitionChangedHint')} className="mt-1 text-xs font-medium text-warning">
        {t('definitionChanged')}
      </span>
    );
  } else if (!tool.supported) {
    statusNotice = locked ? (
      <NeedsProLink
        feature={tool.source ? 'http-tools' : 'agent-tools'}
        label={t('locked')}
        hint={t('lockedHint')}
        className="mt-1"
      />
    ) : (
      <span title={t('unavailableHint')} className="mt-1 text-xs font-medium text-warning">
        {t('unavailable')}
      </span>
    );
  }
  return (
    <TableRow className={cn('group/item', onOpen && 'cursor-pointer')} onClick={onOpen}>
      <TableCell className="px-3 py-3 align-top whitespace-normal">
        <div className="flex min-w-0 items-start gap-2.5">
          <IntegrationIcon integration={integration} />
          <div className="flex min-w-0 flex-col gap-0.5">
            {onOpen ? (
              <button
                type="button"
                className="truncate text-start text-sm font-medium text-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen();
                }}
              >
                {tool.label}
              </button>
            ) : (
              <span className="truncate text-sm font-medium text-foreground">{tool.label}</span>
            )}
            {tool.description && (
              <ClampedDescription text={tool.description} className="pe-2 text-xs" />
            )}
            <span className="truncate text-xs text-subtle-foreground">{on}</span>
            {statusNotice}
          </div>
        </div>
      </TableCell>
      <TableCell className="w-px px-3 py-3 align-top whitespace-normal">
        {scopes.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {scopes.map((s) => (
              <Badge key={s} variant="secondary" className="font-mono text-[10px] font-normal">
                {s}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-xs leading-5 text-muted-foreground">{t('noScopes')}</span>
        )}
      </TableCell>
      <TableCell className="w-px px-3 py-3 align-top text-sm whitespace-nowrap text-muted-foreground">
        {formatDate(tool.createdAt)}
      </TableCell>
      <TableCell className="w-px px-3 py-2 align-top whitespace-nowrap">
        <div className="flex items-center justify-end gap-1">
          {tool.definitionChanged && onApprove && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 shrink-0 gap-1 px-2.5 text-xs whitespace-nowrap"
              disabled={approving}
              onClick={(e) => {
                e.stopPropagation();
                onApprove();
              }}
            >
              <Eye className="size-3.5" />
              {t('reviewChange')}
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              aria-label={t('deleteLabel', { tool: tool.label })}
            >
              <Trash className="size-4" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
