import { useTranslations } from 'next-intl';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import Modal from '@/components/common/overlay/Modal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ToolServerAddress } from './ToolServerAddress';

function formatSchema(schema: Record<string, unknown>): string {
  return JSON.stringify(schema, null, 2);
}

export function ToolApproveDialog({
  tool,
  busy,
  onApprove,
  onClose,
}: {
  tool: ConfiguredTool;
  busy: boolean;
  onApprove: (definitionHash: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('teams.tools');
  const tCommon = useTranslations('common');
  const approved = tool.approvedDefinition ?? null;
  const pending = tool.pendingDefinition ?? null;
  const approvedSchema = approved ? formatSchema(approved.inputSchema) : '';
  const pendingSchema = pending ? formatSchema(pending.inputSchema) : '';
  const descriptionChanged =
    !!approved && !!pending && approved.description !== pending.description;
  const schemaChanged = !!approved && !!pending && approvedSchema !== pendingSchema;

  return (
    <Modal
      title={t('reviewTitle')}
      description={t('reviewDescription', { tool: tool.label })}
      wide="xl"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {tCommon('cancel')}
          </Button>
          <Button
            onClick={() => pending && onApprove(pending.definitionHash)}
            disabled={busy || !pending}
          >
            {t('approveDefinition')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!approved && <p className="text-xs text-muted-foreground">{t('previousNotStored')}</p>}

        <div className={cn('grid gap-4', approved && 'sm:grid-cols-2')}>
          {approved && (
            <section className="min-w-0 space-y-3 rounded-lg border bg-muted/20 p-4">
              <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {t('previousDefinition')}
              </h3>
              <ToolServerAddress origin={approved.serverOrigin} />
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('definitionDescriptionLabel')}
                </p>
                <p className="text-sm break-words text-foreground" dir="auto">
                  {approved.description || t('noDescription')}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('definitionSchemaLabel')}
                </p>
                <pre
                  dir="ltr"
                  className="max-h-72 overflow-auto rounded-md border bg-background p-3 font-mono text-xs leading-relaxed text-foreground"
                >
                  {approvedSchema}
                </pre>
              </div>
            </section>
          )}

          {pending && (
            <section className="min-w-0 space-y-3 rounded-lg border border-warning/40 bg-warning/5 p-4">
              <h3 className="text-xs font-semibold tracking-wide text-foreground uppercase">
                {t('updatedDefinition')}
              </h3>
              <ToolServerAddress
                origin={pending.serverOrigin}
                changed={pending.serverChanged}
                previousOrigin={approved?.serverOrigin}
              />
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('definitionDescriptionLabel')}
                  </p>
                  {descriptionChanged && (
                    <Badge variant="secondary" className="text-[10px] font-normal">
                      {t('changedBadge')}
                    </Badge>
                  )}
                </div>
                <p className="text-sm break-words text-foreground" dir="auto">
                  {pending.description || t('noDescription')}
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('definitionSchemaLabel')}
                  </p>
                  {schemaChanged && (
                    <Badge variant="secondary" className="text-[10px] font-normal">
                      {t('changedBadge')}
                    </Badge>
                  )}
                </div>
                <pre
                  dir="ltr"
                  className="max-h-72 overflow-auto rounded-md border bg-background p-3 font-mono text-xs leading-relaxed text-foreground"
                >
                  {pendingSchema}
                </pre>
              </div>
            </section>
          )}
        </div>
      </div>
    </Modal>
  );
}
