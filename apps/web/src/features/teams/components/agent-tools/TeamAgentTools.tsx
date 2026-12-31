import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import type { IntegrationMeta } from '@/lib/api/endpoints/integrations';
import { useApproveConfiguredTool, useDeleteConfiguredTool } from '@/services/customTools.service';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { integrationOf } from '@/utils/integrationLabels';
import { emphasis } from '@/utils/emphasis';
import type { ToolSourceEntry } from '../../types/toolSource';
import { ToolConfigRow } from './ToolConfigRow';

// The team's configured tools as a table: a catalog tool bound to an integration
// credential, or a tool the team defines, callable by the agents of every project the
// team owns. Adding happens in a dialog opened from the section header, a tool the team
// defines opens in its source's panel; deleting confirms first. Enabling a configured
// tool on an agent is done in the agent editor.
export default function TeamAgentTools({
  teamId,
  catalog,
  tools,
  canEdit,
  canDelete,
  searchTerm,
  sources,
  onOpen,
}: {
  teamId: number;
  catalog: IntegrationMeta[];
  tools: ConfiguredTool[];
  canEdit: boolean;
  canDelete: boolean;
  searchTerm: string | undefined;
  sources: ToolSourceEntry[];
  onOpen: (tool: ConfiguredTool) => void;
}) {
  const t = useTranslations('teams.tools');
  const tCommon = useTranslations('common');
  const [deleting, setDeleting] = useState<ConfiguredTool | null>(null);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const approveTool = useApproveConfiguredTool(teamId);
  const deleteTool = useDeleteConfiguredTool(teamId);

  async function handleApprove(tool: ConfiguredTool) {
    setApprovingId(tool.id);
    try {
      await approveTool.mutateAsync(tool.id);
      toast.success(t('definitionApproved', { tool: tool.label }));
    } catch {
      // MutationCache shows the error toast.
    } finally {
      setApprovingId(null);
    }
  }

  const catalogTools = useMemo(() => catalog.flatMap((i) => i.tools), [catalog]);
  const catalogTool = (toolKey: string) => catalogTools.find((tool) => tool.key === toolKey);

  if (tools.length === 0) {
    if (searchTerm !== undefined)
      return (
        <p className="text-sm text-muted-foreground">{t('noMatches', { query: searchTerm })}</p>
      );
    return <p className="text-sm text-muted-foreground">{t('noGroupMatches')}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <Table className="min-w-[760px] table-fixed">
        <colgroup>
          <col className="w-[50%]" />
          <col className="w-[28%]" />
          <col className="w-[13%]" />
          <col className="w-[9%]" />
        </colgroup>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="text-xs font-medium text-muted-foreground">{t('tool')}</TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">
              {t('scopes')}
            </TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">
              {t('dateAdded')}
            </TableHead>
            <TableHead className="text-end text-xs font-medium text-muted-foreground">
              {tCommon('actions')}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tools.map((tool) => {
            const source = sources.find((one) => one.key === tool.source);
            const Row = (source?.kind === 'source' && source.Row) || ToolConfigRow;
            const integration = integrationOf(catalog, tool.integrationKey);
            return (
              <Row
                key={tool.id}
                tool={tool}
                meta={catalogTool(tool.toolKey)}
                integration={integration}
                locked={source?.kind === 'locked' || !!integration.locked}
                canDelete={canDelete}
                onOpen={source?.kind === 'source' ? () => onOpen(tool) : undefined}
                onApprove={
                  canEdit && tool.definitionChanged ? () => void handleApprove(tool) : undefined
                }
                approving={approvingId === tool.id}
                onDelete={() => setDeleting(tool)}
              />
            );
          })}
        </TableBody>
      </Table>

      {deleting && (
        <ConfirmDialog
          title={t('delete')}
          confirmLabel={t('delete')}
          onConfirm={async () => {
            await deleteTool.mutateAsync(deleting.id);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <div className="text-sm text-muted-foreground">
            {t.rich('deleteMessage', { name: deleting.label, ...emphasis })}
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
