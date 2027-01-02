import { Pencil, RefreshCw, Trash } from 'lucide-react';
import type { IntegrationCredential, IntegrationMeta } from '@/lib/api/endpoints/integrations';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { IntegrationIcon } from '@/components/common/IntegrationIcon';
import NeedsProLink from '@/components/common/NeedsProLink';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

// One credential as a table row. A click on the row opens the editor. A credential of an
// integration that comes with another edition is marked so and cannot be edited here.
export function CredentialRow({
  credential,
  integration,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
  onRefresh,
  refreshing,
}: {
  credential: IntegrationCredential;
  integration: Pick<IntegrationMeta, 'label' | 'kind' | 'icon' | 'locked'> &
    Partial<Pick<IntegrationMeta, 'credentialSchema'>>;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const t = useTranslations('teams.integrations');
  const editable = canEdit && !integration.locked;
  const fields = Object.entries(credential.redacted).filter(
    ([key]) =>
      key !== 'waitForFirstToken' ||
      credential.integrationKey !== 'openai-compatible' ||
      integration.credentialSchema?.some((field) => field.key === key),
  );
  // The form's name for a field; a field the catalog no longer lists keeps its key.
  const fieldLabel = (key: string) =>
    integration.credentialSchema?.find((f) => f.key === key)?.label ?? key;
  return (
    <TableRow
      className={cn('group/item', editable && 'cursor-pointer')}
      onClick={editable ? onEdit : undefined}
    >
      <TableCell className="px-3 py-3 whitespace-normal">
        <div className="flex min-w-0 items-center gap-2.5">
          <IntegrationIcon integration={integration} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">
              {integration.label}
            </span>
            {credential.label && (
              <span className="truncate text-xs text-muted-foreground">{credential.label}</span>
            )}
            {integration.locked && (
              <NeedsProLink feature="agent-tools" label={t('locked')} hint={t('lockedHint')} />
            )}
          </div>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 whitespace-normal">
        {fields.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {fields.map(([k, v]) => (
              <Badge key={k} variant="outline" className="font-mono text-[10px] font-normal">
                {fieldLabel(k)}: {Array.isArray(v) ? v.join(', ') : String(v)}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">{t('noFields')}</span>
        )}
      </TableCell>
      <TableCell className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-1">
          {onRefresh && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              disabled={refreshing}
              onClick={onRefresh}
              aria-label={t('refreshTools')}
              title={t('refreshTools')}
            >
              <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />
            </Button>
          )}
          {editable && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-foreground"
              onClick={onEdit}
              aria-label={t('editLabel', { integration: integration.label })}
            >
              <Pencil className="size-4" />
            </Button>
          )}
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-muted-foreground hover:text-destructive"
              onClick={onDelete}
              aria-label={t('deleteLabel', { integration: integration.label })}
            >
              <Trash className="size-4" />
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}
